import {AsyncLocalStorage} from 'node:async_hooks';
import type {Pool} from 'pg';
export type Actor={uid:string;email:string;nome:string;role:'admin'|'usuario';system?:boolean};
export const actorContext=new AsyncLocalStorage<Actor>();
export const currentActor=()=>actorContext.getStore();
export function tenantPool(base:Pool):Pool {
 async function connect(){
  const actor=currentActor();
  if(!actor)throw Error('Contexto autenticado obrigatório.');
  if(actor.system)return base.connect();
  const raw=await base.connect();let closed=false,destroy=false;
  try{
   await raw.query('BEGIN');
   await raw.query(actor.role==='admin'?'SET LOCAL ROLE painel_usuario':'SET LOCAL ROLE painel_cliente');
   await raw.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_admin',$2,true)",[actor.uid,String(actor.role==='admin')]);
  }catch(e){await raw.query('ROLLBACK').catch(()=>{});raw.release(true);throw e;}
  return new Proxy(raw,{get(target,key){
   if(key==='query')return async(...args:any[])=>{
    const sql=typeof args[0]==='string'?args[0]:args[0]?.text;
    if(closed)throw Error('Transação encerrada.');
    if(/^\s*BEGIN\s*;?\s*$/i.test(sql))return{rows:[],rowCount:null};
    const end=/^\s*(COMMIT|ROLLBACK)\s*;?\s*$/i.test(sql);
    try{return await (target.query as any)(...args);}catch(e){if(end)destroy=true;throw e;}finally{if(end)closed=true;}
   };
   if(key==='release')return()=>{
    if(closed)target.release(destroy);
    else{closed=true;void target.query('ROLLBACK').then(()=>target.release(),()=>target.release(true));}
   };
   const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
  }});
 }
 return new Proxy(base,{get(target,key){
  if(key==='connect')return connect;
  if(key==='query')return async(...args:any[])=>{
   if(currentActor()?.system)return (target.query as any)(...args);
   const client=await connect();
   try{const result=await (client.query as any)(...args);await client.query('COMMIT');return result;}
   catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
   finally{client.release();}
  };
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }}) as Pool;
}
