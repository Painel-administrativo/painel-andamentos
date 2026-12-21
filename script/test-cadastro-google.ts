import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {accessRepository} from '../server/usuarios';

const db=new PGlite();
try {
  await db.exec(`CREATE TABLE painel_usuarios(
    user_id uuid UNIQUE, email text UNIQUE, nome text, papel text, ativo boolean
  )`);
  const repo=accessRepository(db as any);
  function conta(email:string){
    return {id:randomUUID(),email,email_confirmed_at:'2026-12-01',
      user_metadata:{role:'admin'},identities:[{provider:'google',
      identity_data:{email,email_verified:true,full_name:'Teste'}}]} as any;
  }
  const novo=conta('Novo@example.org');
  assert.equal(await repo.authorize(novo),null);
  assert.equal(await repo.permittedEmail(novo.email),false);
  assert.equal(await repo.authorize({...novo,email_confirmed_at:null},"google"),null);
  assert.equal(await repo.authorize({...novo,identities:[]},"google"),null);
  assert.equal(await repo.authorize({...novo,email:'outro@example.org'},"google"),null);
  assert.equal(await repo.authorize({...novo,identities:[{provider:'google',identity_data:{email:novo.email,email_verified:false}}]},"google"),null);
  const resultados=await Promise.all([repo.authorize(novo,"google"),repo.authorize(novo,"google")]);
  for(const r of resultados)assert.deepEqual(r,{uid:novo.id,email:'novo@example.org',nome:'Teste',role:'usuario'});
  assert.equal((await db.query('select * from painel_usuarios')).rows.length,1);
  assert.equal(await repo.authorize(conta(novo.email),"google"),null);
  await db.exec('update painel_usuarios set ativo=false');
  assert.equal(await repo.authorize(novo,"google"),null);
  assert.equal(await repo.permittedEmail(novo.email),false);
  const admin=conta('admin@example.org');
  await db.query("insert into painel_usuarios values($1,$2,'Cesar','admin',true)",[admin.id,admin.email]);
  assert.equal((await repo.authorize(admin,"google"))?.role,'admin');
  assert.equal(await repo.authorize(conta(admin.email),"google"),null);
  await db.exec("insert into painel_usuarios values(null,'convite@example.org','Nome original','usuario',true),(null,'bloqueado@example.org','Bloqueado','usuario',false)");
  assert.equal((await repo.authorize(conta('convite@example.org'),"google"))?.nome,'Nome original');
  assert.equal(await repo.authorize(conta('bloqueado@example.org'),"google"),null);
  const senha=conta('senha@example.org');
  senha.identities=[{provider:'email',identity_data:{email:senha.email}}];
  assert.equal(await repo.authorize(senha,'email'),null);
  senha.confirmation_sent_at='2026-11-30';
  assert.equal(await repo.authorize({...senha,email_confirmed_at:null},'email'),null);
  assert.equal((await repo.authorize(senha,'email'))?.role,'usuario');
  assert.equal((await repo.authorize(senha))?.uid,senha.id);
  await db.query('UPDATE painel_usuarios SET ativo=false WHERE user_id=$1',[senha.id]);
  assert.equal(await repo.authorize(senha,'email'),null);
  console.log('PASS cadastro Google, isolamento de identidade, bloqueios, administrador e pré-cadastro');
}finally{await db.close();}

// Exercita as rotas reais com transporte do provedor simulado.
import {createProductionAuth} from '../server/auth';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
const origin='https://painel.test';
let liberado=true;
const app=createProductionAuth({origin,url:'https://provider.test',key:'fixture',adminEmail:'admin@example.org',adminId:'admin',secret:randomBytes(32).toString('hex')},
 {async allowLogin(){return liberado},async active(){return false},async create(){},async remove(){}},
 undefined,undefined,{async permittedEmail(){return false},async authorize(){return null}});
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+(server.address() as any).port+'/api/auth/';
const original=globalThis.fetch;
let envios=0;
let limitado=false;
globalThis.fetch=async(url,init)=>{
 const alvo=new URL(String(url));
 assert.equal(alvo.hostname,'provider.test');
 if(alvo.pathname==='/auth/v1/token'){
   return Response.json({msg:"Email not confirmed",error_code:"email_not_confirmed"},{status:400});
 }
 if(alvo.pathname==='/auth/v1/resend'){
   const body=JSON.parse(String(init?.body));
   assert.equal(body.type,'signup');
   assert.equal(body.email,'conta@example.org');
   assert.equal(alvo.searchParams.get('redirect_to'),origin+'/api/auth/confirmar-email');
   if(limitado)return Response.json({msg:"rate limit",error_code:"over_email_send_rate_limit"},{status:429});
   return Response.json({});
 }
 assert.equal(alvo.pathname,'/auth/v1/signup');
 assert.equal(alvo.searchParams.get('redirect_to'),origin+'/api/auth/confirmar-email');
 envios++;
 if(limitado)return Response.json({msg:"email rate limit exceeded",error_code:"over_email_send_rate_limit"},{status:429});
 return Response.json({id:randomUUID(),email:'conta@example.org',identities:[]});
};
try{
 const enviar=(extra={},origem=origin)=>original(root+'signup',{method:'POST',headers:{origin:origem,'content-type':'application/json'},body:JSON.stringify({email:'conta@example.org',password:'teste-local-1234',...extra})});
 assert.equal((await enviar({papel:'admin'})).status,400);
 assert.equal((await enviar({password:'curta'})).status,400);
 assert.equal((await enviar({},'https://outra.test')).status,403);
 liberado=false;assert.equal((await enviar()).status,429);liberado=true;
 const r=await enviar();
 assert.equal(r.status,202);assert.deepEqual(await r.json(),{ok:true});
 assert.equal(r.headers.get('set-cookie'),null);
 assert.equal(envios,1);
 limitado=true;
 const limite=await enviar();
 assert.equal(limite.status,429);
 assert.match((await limite.json()).error,/limitou os envios/);
 assert.equal(limite.headers.get("set-cookie"),null);
 assert.equal(envios,2);
 const repetir=(extra={},site=origin)=>original(root+'reenviar-confirmacao',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify({email:'Conta@example.org',...extra})});
 assert.equal((await repetir()).status,429);
 limitado=false;
 assert.equal((await repetir({type:'recovery'})).status,400);
 assert.equal((await repetir({email:'invalido'})).status,400);
 assert.equal((await repetir({},'https://outra.test')).status,403);
 liberado=false;assert.equal((await repetir()).status,429);liberado=true;
 const novo=await repetir();
 assert.equal(novo.status,202);
 assert.equal(novo.headers.get('set-cookie'),null);
 const semConfirmar=await original(root+'password',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({email:'conta@example.org',password:'teste-local-1234'})});
 assert.equal(semConfirmar.status,409);
 assert.match((await semConfirmar.json()).error,/Confirme seu e-mail/);
 assert.equal(semConfirmar.headers.get('set-cookie'),null);
 assert.equal((await original(root+"confirmar-email",{redirect:"manual"})).headers.get("location"),origin+"/?login=email-check#/entrar");
 const redirect=await original(root+'confirmar-email?code=simulado',{redirect:'manual'});
 assert.equal(redirect.headers.get('location'),origin+'/?login=email');
 assert.equal(redirect.headers.get('set-cookie'),null);
 let alterou=false;
 globalThis.fetch=async(url,init)=>{
   const alvo=new URL(String(url));
   assert.equal(alvo.hostname,'provider.test');
   if(alvo.pathname==='/auth/v1/recover'){
     assert.equal(alvo.searchParams.get("redirect_to"),origin+"/api/auth/callback");
     assert.ok(JSON.parse(String(init?.body)).code_challenge);
     return Response.json({});
   }
   if(alvo.pathname==='/auth/v1/token'){
     const body=JSON.parse(String(init?.body));
     assert.equal(body.auth_code,"simulado");assert.ok(body.code_verifier);
     return Response.json({access_token:"fixture",refresh_token:"fixture",expires_in:3600,token_type:"bearer",user:{id:"teste"}});
   }
   if(alvo.pathname==='/auth/v1/user'){
     assert.equal(JSON.parse(String(init?.body)).password,"teste-local-1234");alterou=true;
     return Response.json({id:"teste"});
   }
   if(alvo.pathname==='/auth/v1/logout')return new Response(null,{status:204});
   throw Error("rota inesperada");
 };
 const post=(rota:string,body:object,cookie="")=>original(root+rota,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)});
 const nova={password:"teste-local-1234"};
 assert.equal((await post("redefinir",nova)).status,400);
 const rec=await post("recuperar",{email:"conta@example.org"});
 assert.equal(rec.status,202);
 const cookie=rec.headers.get("set-cookie")!.split(";")[0];
 const cb=await original(root+"callback?code=simulado",{headers:{cookie},redirect:"manual"});
 assert.equal(cb.headers.get("location"),origin+"/?login=reset");
 const ticket=cb.headers.getSetCookie().find(h=>h.startsWith("__Host-painel-redefinir="))!.split(";")[0];
 assert.equal((await post("redefinir",{password:"curta"},ticket)).status,400);
 assert.equal((await post("redefinir",nova,ticket)).status,200);
 assert.ok(alterou);
 console.log('PASS cadastro por e-mail, confirmação, limites e origem');
}finally{globalThis.fetch=original;server.close();server.closeAllConnections();}
