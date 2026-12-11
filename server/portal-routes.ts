import {prepararAviso} from './whatsapp-previa';
import type {Express,Response} from 'express';
import type {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {currentActor} from './tenant-context';
import {solicitarProcesso,publicarPortal,tribunalPortal} from '../shared/portal';
const uuid=z.string().uuid();
const fail=(res:Response,e:any)=>res.status(e?.code==='P3001'?409:e instanceof z.ZodError?400:e?.code==='23505'?409:e?.code?503:400).json({error:e?.code==='P3001'?'Encerre a assinatura ou o checkout antes de desvincular.':e instanceof z.ZodError?'Confira os campos e a confirmação da publicação.':e?.code==='23505'?'Já existe um pedido pendente para este processo.':e?.code?'Não foi possível concluir a operação. Tente novamente.':e instanceof Error?e.message:'Operação indisponível.'});
async function cliente(db:Pick<Pool,'query'>,id:string){const r=await db.query("SELECT id,nome,email,ativo FROM public.painel_usuarios WHERE id=$1 AND papel='usuario'",[uuid.parse(id)]);if(!r.rows[0])throw Error('Cliente não encontrado.');return r.rows[0];}
export function registrarPortal(app:Express,db:Pool,buscarPublicacao?:(id:number)=>Promise<any>){
 app.get('/api/portal',async(req,res)=>{try{
  const pagina=z.coerce.number().int().min(1).max(100000).parse(req.query.pagina??1),pedidos=z.coerce.number().int().min(1).max(100000).parse(req.query.pedidos??1);
  const processos=(await db.query('SELECT id,numero,tribunal,apelido FROM public.processos ORDER BY lower(apelido) NULLS LAST,numero')).rows.map(p=>({...p,id:Number(p.id)}));
  const atualizacoes=(await db.query('SELECT id,processo_id,titulo,texto,publicado_em FROM public.painel_portal_atualizacoes WHERE retirado_em IS NULL ORDER BY publicado_em DESC,id DESC LIMIT 51 OFFSET $1',[(pagina-1)*50])).rows;
  const solicitacoes=(await db.query('SELECT id,numero,identificacao,observacao,estado,decisao,criado_em,revisado_em FROM public.painel_portal_solicitacoes ORDER BY criado_em DESC LIMIT 51 OFFSET $1',[(pedidos-1)*50])).rows;
  res.json({processos,atualizacoes:atualizacoes.slice(0,50),solicitacoes:solicitacoes.slice(0,50),maisAtualizacoes:atualizacoes.length>50,maisSolicitacoes:solicitacoes.length>50});
 }catch(e){fail(res,e);}});
 app.post('/api/portal/solicitacoes',async(req,res)=>{try{
  const v=solicitarProcesso.parse(req.body);
  const u=(await db.query('SELECT id FROM public.painel_usuarios WHERE user_id=$1',[currentActor()!.uid])).rows[0];if(!u)throw Error('Conta não localizada.');
  if((await db.query('SELECT id FROM public.processos WHERE numero=$1',[v.numero])).rowCount){res.status(409).json({error:'Este processo já está disponível na sua área.'});return;}
  const r=await db.query('INSERT INTO public.painel_portal_solicitacoes(cliente_id,numero,identificacao,observacao) VALUES($1,$2,$3,$4) RETURNING id',[u.id,v.numero,v.identificacao,v.observacao]);res.status(201).json(r.rows[0]);
 }catch(e){fail(res,e);}});
 app.get('/api/admin/portal/clientes/:id',async(req,res)=>{try{
  const u=await cliente(db,req.params.id);
  const processos=(await db.query(`SELECT p.id,p.numero,p.tribunal,p.apelido,EXISTS(SELECT 1 FROM public.painel_portal_processos v WHERE v.processo_id=p.id AND v.cliente_id=$1) AS vinculado FROM public.processos p ORDER BY lower(p.apelido) NULLS LAST,p.numero LIMIT 5001`,[u.id])).rows.map(p=>({...p,id:Number(p.id)}));
  if(processos.length>5000)throw Error('A carteira excede 5.000 processos. Solicite paginação antes de continuar.');
  const solicitacoes=(await db.query('SELECT * FROM public.painel_portal_solicitacoes WHERE cliente_id=$1 ORDER BY criado_em DESC LIMIT 100',[u.id])).rows;
  const atualizacoes=(await db.query('SELECT id,processo_id,titulo,texto,publicado_em,retirado_em FROM public.painel_portal_atualizacoes WHERE cliente_id=$1 ORDER BY publicado_em DESC LIMIT 100',[u.id])).rows;
  const publicacoes=(await db.query(`SELECT p.id,p.processo_id,to_char(p.data_disponibilizacao,'YYYY-MM-DD') AS data FROM public.publicacoes p JOIN public.painel_portal_processos v ON v.processo_id=p.processo_id WHERE v.cliente_id=$1 AND length(trim(COALESCE(p.anotacao,'')))>0 ORDER BY p.data_disponibilizacao DESC,p.id DESC LIMIT 100`,[u.id])).rows.map(p=>({...p,id:Number(p.id),processo_id:Number(p.processo_id)}));
  res.json({cliente:u,processos,solicitacoes,atualizacoes,publicacoes});
 }catch(e){fail(res,e);}});
 app.put('/api/admin/portal/clientes/:id/processos',async(req,res)=>{
  const client=await db.connect();try{
   const u=await cliente(client,req.params.id),v=z.object({ids:z.array(z.number().int().positive().safe()).min(1).max(500)}).strict().parse(req.body),ids=Array.from(new Set(v.ids));
   await client.query('BEGIN');
   const encontrados=await client.query('SELECT id FROM public.processos WHERE id=ANY($1::bigint[])',[ids]);if(encontrados.rowCount!==ids.length)throw Error('Um dos processos não pertence à sua carteira.');
   await client.query('INSERT INTO public.painel_portal_processos(cliente_id,processo_id) SELECT $1,id FROM unnest($2::bigint[]) AS t(id) ON CONFLICT DO NOTHING',[u.id,ids]);
   await client.query('COMMIT');res.json({ok:true,total:ids.length});
  }catch(e){await client.query('ROLLBACK');fail(res,e);}finally{client.release();}
 });
 app.delete('/api/admin/portal/clientes/:id/processos/:processo',async(req,res)=>{try{
  const u=await cliente(db,req.params.id),id=z.coerce.number().int().positive().safe().parse(req.params.processo);
  await db.query('DELETE FROM public.painel_portal_processos WHERE cliente_id=$1 AND processo_id=$2',[u.id,id]);res.json({ok:true});
 }catch(e){fail(res,e);}});
 app.get('/api/admin/portal/publicacoes/:id/previa',async(req,res)=>{try{
  const id=z.coerce.number().int().positive().safe().parse(req.params.id),pub=await buscarPublicacao?.(id);if(!pub)throw Error('Publicação não encontrada na sua carteira.');
  const {campos:c}=await prepararAviso(db,pub);
  const texto=[`${c.identificacao} · Processo ${c.numero}`,`${c.tipo} · disponibilizada ${c.disponibilizacao} · publicada ${c.publicacao}`,`Prazo começa: ${c.prazo}`,'',c.texto,'',pub.anotacao||''].join('\n');
  res.json({processo_id:pub.processoId,publicacao_id:id,titulo:`Atualização · ${c.publicacao}`,texto});
 }catch(e){fail(res,e);}});
 app.post('/api/admin/portal/publicar',async(req,res)=>{try{
  const v=publicarPortal.parse(req.body);await cliente(db,v.cliente_id);
  if(!(await db.query('SELECT 1 FROM public.painel_portal_processos WHERE cliente_id=$1 AND processo_id=$2',[v.cliente_id,v.processo_id])).rowCount)throw Error('Vincule o processo ao cliente antes de publicar.');
  if(v.publicacao_id&&!(await db.query('SELECT id FROM public.publicacoes WHERE id=$1 AND processo_id=$2',[v.publicacao_id,v.processo_id])).rowCount)throw Error('A publicação não corresponde ao processo selecionado.');
  const dia=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const hash=createHash('sha256').update(JSON.stringify([v.cliente_id,v.processo_id,v.titulo,v.texto,v.publicacao_id??null,dia])).digest('hex');
  const r=await db.query(`INSERT INTO public.painel_portal_atualizacoes(cliente_id,processo_id,publicacao_id,titulo,texto,hash,autor_uid) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(cliente_id,processo_id,hash) WHERE retirado_em IS NULL DO NOTHING RETURNING id`,[v.cliente_id,v.processo_id,v.publicacao_id??null,v.titulo,v.texto,hash,currentActor()!.uid]);res.json({ok:true,repetido:!r.rowCount});
 }catch(e){fail(res,e);}});
 app.delete('/api/admin/portal/atualizacoes/:id',async(req,res)=>{try{
  const r=await db.query('UPDATE public.painel_portal_atualizacoes SET retirado_em=now() WHERE id=$1 AND retirado_em IS NULL RETURNING id',[uuid.parse(req.params.id)]);if(!r.rowCount)throw Error('Atualização não encontrada ou já retirada.');res.json({ok:true});
 }catch(e){fail(res,e);}});
 app.post('/api/admin/portal/solicitacoes/:id/revisar',async(req,res)=>{
  const client=await db.connect();try{
   const id=uuid.parse(req.params.id),v=z.object({acao:z.enum(['aprovar','recusar']),decisao:z.string().trim().max(2000).default('')}).strict().parse(req.body);
   await client.query('BEGIN');
   const s=(await client.query("SELECT * FROM public.painel_portal_solicitacoes WHERE id=$1 AND estado='pendente' FOR UPDATE",[id])).rows[0];if(!s)throw Error('Pedido já analisado ou não encontrado.');
   let processoId:number|null=null;
   if(v.acao==='aprovar'){
    const u=await cliente(client,s.cliente_id),tribunal=tribunalPortal(s.numero);
    processoId=Number((await client.query('SELECT id FROM public.processos WHERE numero=$1',[s.numero])).rows[0]?.id)||null;
    if(!processoId){if(!tribunal)throw Error('Tribunal ainda não suportado pelo aplicativo. Responda ao pedido até habilitar este tribunal.');const p=await client.query('INSERT INTO public.processos(numero,tribunal,apelido,observacoes) VALUES($1,$2,$3,$4) ON CONFLICT(owner_uid,numero) DO UPDATE SET numero=EXCLUDED.numero RETURNING id',[s.numero,tribunal,`${u.nome} - ${s.identificacao||s.numero}`,`Solicitado pelo cliente no portal.\n${s.observacao}`]);processoId=Number(p.rows[0].id);}
    await client.query('INSERT INTO public.painel_portal_processos(cliente_id,processo_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[s.cliente_id,processoId]);
   }
   await client.query('UPDATE public.painel_portal_solicitacoes SET estado=$2,decisao=$3,processo_id=$4,revisado_em=now() WHERE id=$1',[id,v.acao==='aprovar'?'aprovada':'recusada',v.decisao,processoId]);
   await client.query('COMMIT');res.json({ok:true,processo_id:processoId});
  }catch(e){await client.query('ROLLBACK');fail(res,e);}finally{client.release();}
 });
}
