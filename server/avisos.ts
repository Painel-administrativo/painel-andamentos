import { createPrivateKey, generateKeyPairSync, sign, createHash } from "node:crypto";
import { z } from "zod";
import type { Express } from "express";
import type { Pool } from "pg";
import { currentActor } from "./tenant-context";
import { origemPainel, principal } from "./origem";
import { montarCalendario, type RegraCalendario } from "../shared/calendario";
import { calcularDatasPrazo, calcularFimPrazo, formatarBR } from "../shared/prazos";
import { fimEfetivo } from "../shared/prazo-manual";
import { inferirTribunal } from "../client/src/lib/cnj";
import { feriadosParaTribunal } from "../client/src/lib/calendario-forense";
import { janelaDjen } from "./djen-cliente";

const ativo = `u.ativo AND u.papel='usuario' AND EXISTS
 (SELECT 1 FROM stripe_live.painel_planos a WHERE a.cliente_id=u.id AND NOT a.encerrada
 AND a.assinatura IS NOT NULL AND a.proxima>now() AND a.estado IN ('active','trialing'))`;
const emailPronto = () => !!process.env.RESEND_API_KEY?.trim();
const producao = () => process.env.VERCEL_ENV==='production' && process.env.STRIPE_MODE==='live';
const preferencias = z.object({
 email:z.boolean(), publicacoes:z.boolean(), prazos:z.boolean(),
 endpoint:z.string().max(1800).refine(endpointValido).nullable().optional()
}).strict();

// Somente serviços de push conhecidos. Nunca seguir redirecionamentos.
export function endpointValido(valor:string) {
 try {
  const u = new URL(valor);
  return u.protocol==='https:' && !u.username && !u.password && !u.port && !u.hash &&
   u.pathname.length>1 && /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(u.hostname);
 } catch {return false}
}
async function chaves(db:Pool) {
 let row=(await db.query('SELECT privada FROM avisos.vapid')).rows[0];
 if(!row) {
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'});
  await db.query('INSERT INTO avisos.vapid(privada) VALUES ($1) ON CONFLICT DO NOTHING',[key]);
  row=(await db.query('SELECT privada FROM avisos.vapid')).rows[0];
 }
 const {x,y}=row.privada;
 return {privada:row.privada,publica:Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url')};
}
const b64=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url');
export async function enviarPush(db:Pool,endpoint:string) {
 if(!endpointValido(endpoint)) return 400;
 const {privada,publica}=await chaves(db);
 const dados=b64({typ:'JWT',alg:'ES256'})+'.'+b64({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:'mailto:cesarfaria.apostilas@gmail.com'});
 const assinatura=sign('sha256',Buffer.from(dados),{key:createPrivateKey({key:privada,format:'jwk'}),dsaEncoding:'ieee-p1363'}).toString('base64url');
 // Sem corpo. Nenhuma informação processual é exposta ao provedor ou à tela bloqueada.
 return (await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
  headers:{Authorization:`vapid t=${dados}.${assinatura}, k=${publica}`,TTL:'3600','Content-Length':'0'}})).status;
}

type Pub={id:string;numero:string;sigla:string|null;data:string;manual:string|null;dias:number|null;tipo:'uteis'|'corridos';nova:boolean};
type Cal={feriados:Set<string>;regras:RegraCalendario[]};
export function eventos(p:Pub,hoje:string,cal:Cal,prazos:boolean) {
 const avisos=new Map<string,string>();
 if(p.nova) avisos.set('pub/'+p.id,'Nova publicação do DJEN');
 if(!prazos || (!p.manual && !p.dias))return avisos;
 const {feriados,suspensoes}=montarCalendario(feriadosParaTribunal(cal.feriados,p.sigla||inferirTribunal(p.numero)),cal.regras,p.numero,p.sigla,p.data);
 const datas=calcularDatasPrazo(p.data,feriados,suspensoes);
 const fim=fimEfetivo(p.manual,datas && p.dias?calcularFimPrazo(datas.inicio,p.dias,p.tipo||'uteis',feriados,suspensoes):null);
 if(fim){
  const iso=fim.toISOString().slice(0,10);
  const d=(Date.parse(iso)-Date.parse(hoje))/86400000;
  if([0,1,2,5].includes(d)) avisos.set(`prazo/${p.id}/${iso}/${d}`,d===0?'Vencimento hoje':d===1?'Vencimento amanhã':'Vencimento em '+d+' dias ('+formatarBR(fim)+')');
 }
 return avisos;
}
async function email(to:string, chave:string, linhas:string[]) {
 const grupos=new Map<string,number>();
 for(const linha of linhas)grupos.set(linha,(grupos.get(linha)||0)+1);
 const text=['Olá! Confira os avisos da sua carteira no PRAZZO.','',
  ...Array.from(grupos,([item,n])=>item+' · '+n),'','Acesse seu painel em '+principal,
  'Confirme as datas nos autos e nos canais oficiais. Para alterar os avisos, abra Assinatura no painel.'].join('\n');
 return (await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
  headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':chave},
  body:JSON.stringify({from:process.env.AVISOS_FROM||'PRAZZO <avisos@prazzo.app.br>',to:[to],subject:'PRAZZO · Avisos da sua carteira',text})})).status;
}

const destinatarios=`SELECT u.id,u.user_id,u.email,f.email_desde,f.push_desde,f.endpoint,f.publicacoes,f.prazos,f.novas_desde
 FROM avisos.preferencias f JOIN public.painel_usuarios u ON u.id=f.cliente WHERE ${ativo}`;
export async function rodada(db:Pool,apos:string,agora=new Date()){
 const hora=Number(new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',hourCycle:'h23',timeZone:'America/Sao_Paulo'}).format(agora));
 if(hora<7||hora>=21)return {proximo:null,aceitos:0,falhas:0};
 const {fim:hoje,inicio}=janelaDjen(6,agora);
 const inicioMs=Date.now();
 let aceitos=0,falhas=0,proximo=apos;
 if(!apos)await db.query("DELETE FROM avisos.envios WHERE instante < now()-interval '35 days'");
 const clientes=(await db.query(destinatarios+` AND (f.email_desde IS NOT NULL OR f.endpoint IS NOT NULL)
 AND u.id>coalesce($1::uuid,'00000000-0000-0000-0000-000000000000') ORDER BY u.id LIMIT 21`,[apos||null])).rows;
 const cal={feriados:new Set<string>((await db.query("SELECT to_char(data,'YYYY-MM-DD') d FROM public.feriados")).rows.map(x=>x.d)),
 regras:(await db.query("SELECT regra-'motivo' AS regra FROM public.painel_cal_propostas WHERE status='aprovada' ORDER BY revisado_em")).rows.map(x=>x.regra)};
 for(const u of clientes.slice(0,20)){
  if(Date.now()-inicioMs>30000)return {proximo,aceitos,falhas};
  proximo=u.id;
  try {
   const pubs=(await db.query(`SELECT p.id,pr.numero,p.raw_json->>'siglaTribunal' sigla,to_char(p.data_disponibilizacao,'YYYY-MM-DD') data,
    to_char(p.prazo_manual,'YYYY-MM-DD') manual,p.prazo_dias dias,p.prazo_tipo tipo,p.criado_em,
    (p.data_disponibilizacao BETWEEN $2 AND $3 AND p.criado_em >= $4) recente
    FROM public.processos pr JOIN public.publicacoes p ON p.processo_id=pr.id
    WHERE pr.owner_uid=$1 AND NOT pr.djen_pausado AND
    ((p.data_disponibilizacao BETWEEN $2 AND $3 AND p.criado_em >= $4) OR p.prazo_manual >= $3 OR
    (p.prazo_manual IS NULL AND p.prazo_dias>0)) ORDER BY p.id`,[u.user_id,inicio,hoje,u.novas_desde])).rows;
   for(const canal of ['email','push']){
    const desde=u[canal+'_desde'];
    if(!desde|| (canal==='email'&&!emailPronto()))continue;
    const itens=new Map<string,string>();
    for(const p of pubs)for(const [k,v] of Array.from(eventos({...p,nova:u.publicacoes&&p.recente&&p.criado_em>=desde},hoje,cal,u.prazos)))itens.set(k,v);
    if(!itens.size)continue;
    const atual=(await db.query(destinatarios+' AND u.id=$1',[u.id])).rows[0];
    if(!atual||JSON.stringify(atual)!==JSON.stringify(u))break;
    const lote=(await db.query(`INSERT INTO avisos.envios AS e(cliente,canal,evento)
     SELECT $1,$2,unnest($3::text[]) ON CONFLICT(cliente,canal,evento) DO UPDATE
     SET estado='reservado',instante=now(),tentativas=e.tentativas+1
     WHERE e.tentativas<4 AND ((e.estado='falha' AND e.instante<now()-interval '5 minutes')
      OR (e.estado='reservado' AND e.instante<now()-interval '10 minutes')) RETURNING evento`,[u.id,canal,Array.from(itens.keys())])).rows.map(x=>x.evento as string).sort();
    if(!lote.length)continue;
    let codigo=0;
    try{
     const key=createHash('sha256').update(JSON.stringify([u.id,lote])).digest('hex');
     codigo=canal==='push'?await enviarPush(db,u.endpoint):await email(u.email,key,lote.map(k=>itens.get(k)!));
    }catch{/* Não registrar destino, token ou corpo de respostas. */}
    const ok=codigo>=200&&codigo<300;
    if(ok)aceitos++;else falhas++;
    await db.query('UPDATE avisos.envios SET estado=$4,codigo=$5,instante=now() WHERE cliente=$1 AND canal=$2 AND evento=ANY($3::text[])',[u.id,canal,lote,ok?'aceito':'falha',codigo]);
    if(canal==='push'&&[404,410].includes(codigo))await db.query('UPDATE avisos.preferencias SET endpoint=null,push_desde=null WHERE cliente=$1 AND endpoint=$2',[u.id,u.endpoint]);
   }
  }catch{falhas++}
 }
 return {proximo:clientes.length>20?proximo:null,aceitos,falhas};
}

export async function salvar(db:Pool,id:string,v:z.infer<typeof preferencias>){
 await db.query(`INSERT INTO avisos.preferencias AS f(cliente,email_desde,publicacoes,prazos,endpoint,push_desde)
  VALUES ($1,CASE WHEN $2 THEN now() END,$3,$4,$5,CASE WHEN $5::text IS NOT NULL THEN now() END)
  ON CONFLICT(cliente) DO UPDATE SET
  email_desde=CASE WHEN $2 THEN coalesce(f.email_desde,now()) END,
  novas_desde=CASE WHEN $3 AND NOT f.publicacoes THEN now() ELSE f.novas_desde END,
  publicacoes=$3,prazos=$4,
  endpoint=CASE WHEN $6 THEN $5 ELSE f.endpoint END,
  push_desde=CASE WHEN NOT $6 OR f.endpoint=$5 THEN f.push_desde WHEN $5 IS NOT NULL THEN now() END`,
  [id,v.email,v.publicacoes,v.prazos,v.endpoint??null,v.endpoint!==undefined]);
}

export function registrarAvisos(app:Express,db:Pool){
 app.post('/api/avisos/rodada',async(req,res)=>{
  if(!res.locals.automation||!producao())return res.sendStatus(403);
  const cursor=z.union([z.literal(''),z.string().uuid()]).safeParse(req.body?.apos??'');
  if(!cursor.success)return res.sendStatus(400);
  try{return res.json(await rodada(db,cursor.data))}
  catch{return res.sendStatus(503)}
 });
 app.all('/api/portal/avisos',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const a=currentActor();
  if(!producao()||a?.role!=='usuario'||!['GET','POST'].includes(req.method))return res.sendStatus(403);
  try{
   const u=(await db.query(`SELECT u.id FROM public.painel_usuarios u WHERE u.user_id=$1 AND ${ativo}`,[a.uid])).rows[0];
   if(!u)return res.sendStatus(403);
   if(req.method==='POST'){
    if(req.get('origin')!==origemPainel())return res.sendStatus(403);
    const v=preferencias.safeParse(req.body);
    if(!v.success|| (v.data.email&&!emailPronto()))return res.sendStatus(400);
    await salvar(db,u.id,v.data);
   }
   const f=(await db.query('SELECT * FROM avisos.preferencias WHERE cliente=$1',[u.id])).rows[0];
   return res.json({email:!!f?.email_desde,push:!!f?.endpoint,publicacoes:f?.publicacoes??true,prazos:f?.prazos??true,
    disponivel:emailPronto(),chave:(await chaves(db)).publica});
  }catch(e){return res.sendStatus((e as any)?.code==='23505'?409:503)}
 });
}
