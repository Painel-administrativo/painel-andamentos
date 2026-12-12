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
  assert.equal(await repo.authorize({...novo,email_confirmed_at:null},true),null);
  assert.equal(await repo.authorize({...novo,identities:[]},true),null);
  assert.equal(await repo.authorize({...novo,email:'outro@example.org'},true),null);
  assert.equal(await repo.authorize({...novo,identities:[{provider:'google',identity_data:{email:novo.email,email_verified:false}}]},true),null);
  const resultados=await Promise.all([repo.authorize(novo,true),repo.authorize(novo,true)]);
  for(const r of resultados)assert.deepEqual(r,{uid:novo.id,email:'novo@example.org',nome:'Teste',role:'usuario'});
  assert.equal((await db.query('select * from painel_usuarios')).rows.length,1);
  assert.equal(await repo.authorize(conta(novo.email),true),null);
  await db.exec('update painel_usuarios set ativo=false');
  assert.equal(await repo.authorize(novo,true),null);
  assert.equal(await repo.permittedEmail(novo.email),false);
  const admin=conta('admin@example.org');
  await db.query("insert into painel_usuarios values($1,$2,'Cesar','admin',true)",[admin.id,admin.email]);
  assert.equal((await repo.authorize(admin,true))?.role,'admin');
  assert.equal(await repo.authorize(conta(admin.email),true),null);
  await db.exec("insert into painel_usuarios values(null,'convite@example.org','Nome original','usuario',true),(null,'bloqueado@example.org','Bloqueado','usuario',false)");
  assert.equal((await repo.authorize(conta('convite@example.org'),true))?.nome,'Nome original');
  assert.equal(await repo.authorize(conta('bloqueado@example.org'),true),null);
  console.log('PASS cadastro Google, isolamento de identidade, bloqueios, administrador e pré-cadastro');
}finally{await db.close();}
