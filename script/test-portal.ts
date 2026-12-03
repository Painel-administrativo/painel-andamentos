import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {actorContext,type Actor} from '../server/tenant-context';
import {permitirOperacaoPortal} from '../server/portal-policy';
import {registrarPortal} from '../server/portal-routes';
import {numeroPortal,solicitarProcesso,tribunalPortal} from '../shared/portal';
const n='08019854020248190061',id='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
assert.equal(numeroPortal('0801985-40.2024.8.19.0061'),n);assert.equal(numeroPortal('0801985-41.2024.8.19.0061'),null);assert.equal(tribunalPortal(n),'TJRJ');
assert.ok(!solicitarProcesso.safeParse({numero:n,cliente_id:'other',estado:'aprovada'}).success);
const membro:Actor={uid:'b',email:'b@example.com',nome:'B',role:'usuario'},admin:Actor={...membro,uid:'a',role:'admin'};
for(const [method,path]of [['GET','/api/processos'],['POST','/api/processos'],['GET','/api/contatos'],['GET','/api/publicacoes'],['PATCH','/api/publicacoes/1/anotacao'],['POST','/api/admin/portal/publicar'],['POST','/api/admin/portal/solicitacoes/1/revisar']])assert.equal(permitirOperacaoPortal(membro,method,path),false);
assert.ok(permitirOperacaoPortal(membro,'GET','/api/portal'));assert.ok(permitirOperacaoPortal(membro,'POST','/api/portal/solicitacoes'));assert.equal(permitirOperacaoPortal(undefined,'GET','/api/portal'),false);
let approved=false;const published:any[]=[];
const writes:any[]=[];let perfilAtual:Actor=membro;
const db={async query(sql:string,values:any[]=[]){
 if(sql.startsWith('SELECT id FROM public.painel_usuarios'))return{rows:[{id}],rowCount:1};
 if(sql.startsWith('SELECT id FROM public.processos'))return{rows:perfilAtual.role==='admin'?[{id:12}]:[],rowCount:perfilAtual.role==='admin'?1:0};
 if(sql.startsWith('INSERT INTO public.painel_portal_solicitacoes')){writes.push({sql,values});return{rows:[{id}],rowCount:1};}
 if(sql.startsWith('SELECT id,nome,email'))return{rows:[{id,nome:'Cliente',email:'cliente@example.com'}],rowCount:1};
 if(sql.startsWith('SELECT 1 FROM public.painel_portal_processos'))return{rows:approved?[{ok:true}]:[],rowCount:approved?1:0};
 if(sql.startsWith('SELECT * FROM public.painel_portal_solicitacoes'))return{rows:approved?[]:[{id,cliente_id:id,numero:n,identificacao:'Parte',observacao:'Pedido',estado:'pendente'}],rowCount:approved?0:1};
 if(sql.startsWith('UPDATE public.painel_portal_solicitacoes')){approved=values[1]==='aprovada';assert.equal(values[3],12);return{rows:[],rowCount:1};}
 if(sql.startsWith('INSERT INTO public.painel_portal_atualizacoes')){published.push(values);return{rows:[{id}],rowCount:1};}
 return{rows:[],rowCount:0};
},async connect(){return{query:this.query,release(){}};}} as any;
const app=express();app.use(express.json());app.use((req,res,next)=>actorContext.run(perfilAtual,()=>{if(!permitirOperacaoPortal(perfilAtual,req.method,req.path)){res.status(403).json({error:'Proibido'});return;}next();}));registrarPortal(app,db);
const server=app.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${(server.address() as any).port}`;
try{
 const post=(path:string,body:any)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await post('/api/portal/solicitacoes',{numero:n,identificacao:'Parte de interesse',observacao:'Pedido do cliente'})).status,201);
 assert.equal(writes.length,1);assert.equal(writes[0].values[0],id);assert.ok(!writes[0].sql.includes('public.processos'),'A client request must not register a case');
 assert.equal((await post('/api/portal/solicitacoes',{numero:n,cliente_id:'other'})).status,400);
 assert.equal((await post('/api/admin/portal/publicar',{})).status,403);
 perfilAtual=admin;
 assert.equal((await post('/api/admin/portal/publicar',{cliente_id:id,processo_id:1,titulo:'Atualização',texto:'Texto revisado para o cliente',conferido:false})).status,400);
 assert.equal((await post('/api/admin/portal/publicar',{cliente_id:id,processo_id:1,titulo:'Atualização',texto:'Texto revisado para o cliente',conferido:true})).status,400,'Unlinked publication must be rejected');
 assert.equal((await post(`/api/admin/portal/solicitacoes/${id}/revisar`,{acao:'aprovar',decisao:'Incluído no acompanhamento'})).status,200);
 assert.ok(approved);
 assert.equal((await post('/api/admin/portal/publicar',{cliente_id:id,processo_id:12,titulo:'Atualização',texto:'Texto revisado para o cliente',conferido:true})).status,200);
 assert.equal(published.length,1);assert.equal(published[0][0],id);assert.equal(published[0][4],'Texto revisado para o cliente');
 console.log('PASS: CNJ validation, customer-only API allowlist, forged fields denied, requests do not create processes, and publication requires review plus an assigned process.');
}finally{server.close();server.closeAllConnections();}
