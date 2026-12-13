import {dadosPerfil} from "./perfil";
import type {Express} from 'express';
import type {Pool} from 'pg';
import type {AccessRepository} from './auth';
import {currentActor} from './tenant-context';
import {z} from 'zod';
export function accessRepository(db:Pool):AccessRepository{return{
 async permittedEmail(email){return !!(await db.query("SELECT 1 FROM public.painel_usuarios WHERE email=lower($1) AND ativo",[email.trim()])).rowCount;},
 async authorize(user,cadastro){
  if(!user.id || !user.email_confirmed_at || !user.email)return null;
  const existing=await db.query('SELECT user_id AS uid,email,nome,papel AS role FROM public.painel_usuarios WHERE user_id=$1 AND email=lower($2) AND ativo',[user.id,user.email]);
  if(existing.rows[0])return existing.rows[0];
  const email=user.email.trim().toLowerCase();
  const google=user.identities?.find(i=>i.provider==='google' &&
    i.identity_data?.email_verified===true &&
    String(i.identity_data.email).trim().toLowerCase()===email);
  const emailConfirmado=!!user.confirmation_sent_at && user.identities?.some(i=>
    i.provider==='email' && String(i.identity_data?.email).trim().toLowerCase()===email);
  if(cadastro==='email' && !emailConfirmado)return null;
  if(cadastro==='google' && !google)return null;
  const r=await db.query(`UPDATE public.painel_usuarios SET user_id=$1 WHERE email=lower($2) AND ativo AND user_id IS NULL RETURNING user_id AS uid,email,nome,papel AS role`,[user.id,user.email]);
  if(r.rows[0] || !cadastro)return r.rows[0]??null;

  // Somente o primeiro login confirmado cria um perfil, sempre de assinante.
  if(!z.string().email().max(254).safeParse(email).success)return null;
  const nome=String(google?.identity_data?.full_name||google?.identity_data?.name||'').trim().slice(0,120)||email.split('@')[0];
  const created=await db.query(`INSERT INTO public.painel_usuarios(user_id,email,nome,papel,ativo)
    VALUES($1,$2,$3,'usuario',true) ON CONFLICT DO NOTHING
    RETURNING user_id AS uid,email,nome,papel AS role`,[user.id,email,nome]);
  if(created.rows[0])return created.rows[0];
  // Um segundo login simultâneo pode encontrar a conta recém-criada.
  return (await db.query(`SELECT user_id AS uid,email,nome,papel AS role
    FROM public.painel_usuarios WHERE user_id=$1 AND email=$2 AND ativo AND papel='usuario'`,
    [user.id,email])).rows[0]??null;
 }
};}
export function registrarUsuarios(app:Express,db:Pool){
 app.use('/api/admin',(_req,res,next)=>{if(currentActor()?.role!=='admin'){res.status(403).json({error:'Área exclusiva da administração.'});return;}next();});
 app.get('/api/admin/usuarios',async(_req,res)=>{try{
  const r=await db.query(`SELECT u.id,u.email,u.nome,(SELECT to_char(nascimento,'DD/MM') FROM public.painel_perfis WHERE cliente_id=u.id) aniversario,u.papel,u.ativo,u.user_id IS NOT NULL AS acessou,u.versao,u.criado_em,
   (SELECT count(*)::int FROM public.processos p WHERE p.owner_uid=u.user_id) AS processos,(SELECT count(*)::int FROM public.painel_portal_solicitacoes s WHERE s.cliente_id=u.id AND s.estado='pendente') AS solicitacoes,
   (SELECT count(*)::int FROM public.painel_contatos c WHERE c.owner_uid=u.user_id) AS contatos FROM public.painel_usuarios u ORDER BY u.papel,u.nome,u.id`);
  res.json(r.rows);
 }catch{res.status(503).json({error:'Não foi possível carregar os usuários.'});}});
 app.post('/api/admin/usuarios',async(req,res)=>{
  const v=dadosPerfil.extend({email:z.string().trim().email().max(254).transform(s=>s.toLowerCase()),nome:z.string().trim().min(2).max(120)}).strict().safeParse(req.body);
  if(!v.success){res.status(400).json({error:v.error.issues[0].message});return;}
  const client=await db.connect();try{
   await client.query('BEGIN');
   const r=await client.query("INSERT INTO public.painel_usuarios(email,nome,papel,ativo) VALUES($1,$2,'usuario',true) RETURNING id",[v.data.email,v.data.nome]);
   const {nascimento,cpf,oab,whatsapp}=v.data;
   if(nascimento||cpf||oab||whatsapp)await client.query("INSERT INTO public.painel_perfis(cliente_id,nascimento,cpf,oab,whatsapp) VALUES($1,$2,$3,$4,$5)",[r.rows[0].id,nascimento||null,cpf||null,oab||null,whatsapp||null]);
   await client.query("INSERT INTO public.painel_usuario_auditoria(ator,email,acao) VALUES($1,$2,'autorizar')",[currentActor()!.uid,v.data.email]);
   await client.query('COMMIT');res.status(201).json(r.rows[0]);
  }catch(e:any){await client.query('ROLLBACK');res.status(e?.code==='23505'?409:503).json({error:e?.code==='23505'?'Este e-mail já está cadastrado. Use a lista para liberar ou bloquear.':'Não foi possível autorizar o usuário.'});}finally{client.release();}
 });
 app.patch('/api/admin/usuarios/:id',async(req,res)=>{
  const v=z.object({ativo:z.boolean(),versao:z.number().int().nonnegative()}).strict().safeParse(req.body),id=z.string().uuid().safeParse(req.params.id);
  if(!v.success||!id.success){res.status(400).json({error:'Confira o usuário e o estado de acesso.'});return;}
  const client=await db.connect();try{
   await client.query('BEGIN');
   const r=await client.query("UPDATE public.painel_usuarios SET ativo=$2,versao=versao+1,atualizado_em=now() WHERE id=$1 AND versao=$3 AND papel='usuario' RETURNING email",[id.data,v.data.ativo,v.data.versao]);
   if(!r.rowCount){await client.query('ROLLBACK');res.status(409).json({error:'Usuário alterado ou conta administradora protegida. Atualize a lista.'});return;}
   await client.query("INSERT INTO public.painel_usuario_auditoria(ator,email,acao) VALUES($1,$2,$3)",[currentActor()!.uid,r.rows[0].email,v.data.ativo?'liberar':'bloquear']);
   await client.query('COMMIT');res.json({ok:true});
  }catch{await client.query('ROLLBACK');res.status(503).json({error:'Não foi possível alterar o acesso.'});}finally{client.release();}
 });
}
