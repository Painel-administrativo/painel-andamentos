import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes,createHash} from 'node:crypto';
import {createProductionAuth,cookieCodec,allowedVercelUser} from '../server/auth';
import {currentActor} from '../server/tenant-context';
import {registrarUsuarios} from '../server/usuarios';
const config={url:'https://test.supabase.co',key:'test',secret:randomBytes(32).toString('hex'),origin:'https://painel.test',adminEmail:'cesar@example.com',adminId:'a'};
let blocked=false;const sessions=new Map<string,number>();
const repo={async create(h:string,e:number){sessions.set(h,e);},async active(h:string){return(sessions.get(h)||0)>Date.now();},async remove(h:string){sessions.delete(h);},async allowLogin(){return true;}};
const identities:any={a:{id:'a',email:'cesar@example.com',email_confirmed_at:'2026-12-03'},b:{id:'b',email:'member@example.com',email_confirmed_at:'2026-12-03'},c:{id:'c',email:'arilsonflorencio1@gmail.com',email_confirmed_at:'2026-12-03'}};
const auth=createProductionAuth(config,repo,async t=>identities[t[0]],undefined,{async permittedEmail(){return true;},async authorize(u){if(u.id==='a')return{uid:'a',email:u.email!,nome:'Cesar',role:'admin'};if(u.id==='b'&&!blocked)return{uid:'b',email:u.email!,nome:'Member',role:'usuario'};return null;}});
const app=express();app.use(auth);registrarUsuarios(app,{query:async()=>({rows:[]})} as any);app.get('/api/scope',(_req,res)=>res.json(currentActor()));
const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}`;
async function cookie(uid:string){const sid=randomBytes(32).toString('base64url'),expiresAt=Date.now()+60000;await repo.create(createHash('sha256').update(sid).digest('hex'),expiresAt);return'__Host-painel-session='+cookieCodec(config.secret).seal({uid,token:uid.repeat(32),sid,expiresAt},'__Host-painel-session');}
try{
 const a=await cookie('a'),b=await cookie('b'),c=await cookie('c');
 const get=(path:string,cookie:string)=>fetch(base+path,{headers:{cookie}});
 assert.equal((await get('/api/scope',a)).status,200);
 const member=await(await get('/api/auth/session',b)).json();assert.equal(member.role,'usuario');assert.equal(member.uid,'b');
 assert.equal((await get('/api/admin/usuarios',a)).status,200);
 assert.equal((await get('/api/admin/usuarios',b)).status,403);
 assert.equal((await get('/api/scope',c)).status,401,'No special exemption for the legacy test account');
 blocked=true;assert.equal((await get('/api/scope',b)).status,401,'Blocking applies to an already established session');
 const r=await Promise.all(Array.from({length:10},()=>get('/api/scope',a)));assert.ok(r.every(x=>x.status===200));
 assert.equal(allowedVercelUser(identities.c,config),false);
 console.log('PASS: owner admin, isolated member actor/session identity, blocked active session, admin route denial and removal of test account exemption.');
}finally{server.close();server.closeAllConnections();}
