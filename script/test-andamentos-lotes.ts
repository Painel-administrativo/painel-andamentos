import {registrarPausaDatajud,verificarPausaDatajud} from '../client/src/lib/datajud-pausa';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import express from 'express';
import {novoPlanoAndamentos,aplicarLoteAndamentos,planoAndamentosSchema} from '../shared/andamentos-lotes';
import {executarLotesAndamentos} from '../client/src/lib/andamentos-lotes';
import {consultarFonteAndamentos,processarLoteAndamentos,registrarLotesAndamentos} from '../server/andamentos-lotes';
const browserStorage=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{value:{getItem:(k:string)=>browserStorage.get(k)??null,setItem:(k:string,v:string)=>browserStorage.set(k,v)},configurable:true});
registrarPausaDatajud(120);assert.throws(verificarPausaDatajud,/Aguarde/);
browserStorage.clear();verificarPausaDatajud();
const uuid='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const initial=novoPlanoAndamentos([1,2,3,4,5,6,7],'pendentes',uuid);
let saved=initial,paused=false;const batches:number[][]=[];
const consultar=async(ids:number[])=>{batches.push(ids);return{resultados:ids.map(id=>({id,status:id===2?'erro':id===7?'removido':'ok'}))};};
await executarLotesAndamentos(initial,{consultar,salvar:p=>{saved=p;},progresso:p=>{if(p.cursor===3)paused=true;},parar:()=>paused});
assert.equal(saved.cursor,3);assert.deepEqual(saved.falhas,[2]);
const recovered=planoAndamentosSchema.parse(JSON.parse(JSON.stringify(saved)));
await executarLotesAndamentos(recovered,{consultar,salvar:p=>{saved=p;},progresso:()=>{},parar:()=>false});
assert.deepEqual(batches,[[1,2,3],[4,5,6],[7]]);assert.equal(saved.cursor,7);assert.equal(saved.ok,5);assert.equal(saved.erro,1);assert.equal(saved.removidos,1);
assert.deepEqual(novoPlanoAndamentos(saved.falhas,'falhas',uuid).ids,[2]);
let cp=initial;
await assert.rejects(()=>executarLotesAndamentos(initial,{consultar:async()=>{throw Error('524');},salvar:p=>{cp=p;},progresso:()=>{},parar:()=>false}));assert.equal(cp.cursor,0);
for(const resultados of [[{id:1,status:'ok'}],[{id:1,status:'ok'},{id:1,status:'ok'},{id:3,status:'ok'}],[{id:1,status:'ok'},{id:2,status:'ok'},{id:8,status:'ok'}]])assert.throws(()=>aplicarLoteAndamentos(initial,{resultados}));
await assert.rejects(()=>executarLotesAndamentos(initial,{consultar,salvar:p=>{if(p.cursor)throw Error('quota');cp=p;},progresso:()=>{},parar:()=>false}));assert.equal(cp.cursor,0);
const num='08019854020248190061';let aborted=false;
const good=await consultarFonteAndamentos(num,'TJRJ','PUBLIC-TEST',async()=>Response.json({hits:{total:{value:1},hits:[{_source:{numeroProcesso:num,movimentos:[]}}]}}));assert.equal(good.status,'ok');
assert.equal((await consultarFonteAndamentos(num,'TJRJ','test',async()=>Response.json({hits:{total:{value:0},hits:[]}}))).status,'nao_encontrado');
for(const payload of [{},{hits:{total:{value:1},hits:[]}},{hits:{total:{value:1},hits:[{_source:{numeroProcesso:'outro'}}]}}])assert.equal((await consultarFonteAndamentos(num,'TJRJ','test',async()=>Response.json(payload))).status,'erro');
assert.equal((await consultarFonteAndamentos(num,'TJRJ','test',async()=>new Response('',{status:524}))).status,'erro');
assert.equal((await consultarFonteAndamentos(num,'TJRJ','test',async(_u,init)=>new Promise((_resolve,reject)=>{const timer=setTimeout(()=>reject(Error('fallback')),100);init!.signal!.addEventListener('abort',()=>{aborted=true;clearTimeout(timer);reject(Error('timeout'));});}),1)).status,'erro');assert.ok(aborted);
// Rate limiting must stop before consulting the rest; resume starts at the blocked ID.
let rateCalls=0;
const limited=await consultarFonteAndamentos(num,'TJRJ','test',async()=>{rateCalls++;return new Response(null,{status:429,headers:{'retry-after':'120'}});});
assert.equal(limited.esperaSegundos,120);assert.equal(rateCalls,1);
const partial=aplicarLoteAndamentos(initial,{pausado:true,resultados:[{id:1,status:'ok'}]});
assert.equal(partial.cursor,1);assert.equal(partial.erro,0);
let pausedPlan=initial;
await assert.rejects(()=>executarLotesAndamentos(initial,{consultar:async()=>({pausado:true,mensagem:'Aguarde a fonte',resultados:[]}),salvar:p=>{pausedPlan=p;},progresso:()=>{},parar:()=>false}),/Aguarde/);
assert.equal(pausedPlan.cursor,0,'An unconfirmed ID must remain available for resume');
let queries=0;const requested:number[]=[];const persisted:number[]=[];
const db={async query(sql:string,values:any[]=[]){queries++;assert.ok(!sql.includes('dados_json'),'Batch selection must not load every snapshot');if(sql.includes('WHERE id=ANY')){requested.push(...values[0]);return{rows:[{id:'1',numero:num,tribunal:'TJRJ'},{id:'2',numero:'00131997920268190000',tribunal:'TJRJ'}].filter(p=>values[0].includes(Number(p.id)))};}return{rows:[]};}};
const consult=async(_numero:string,_tribunal:string)=>({status:'nao_encontrado' as const});
const save=async(id:number)=>{persisted.push(id);};
const batch=await processarLoteAndamentos([1,2,3],db,consult,save);assert.deepEqual(requested,[1,2,3]);assert.deepEqual(batch.resultados.map(r=>r.status),['nao_encontrado','2o_grau','removido']);assert.deepEqual(persisted,[1,2]);
let sourceCalls=0;
const stopped=await processarLoteAndamentos([1,2,3],db,async()=>{sourceCalls++;return limited;},save);
assert.ok(stopped.pausado);assert.equal(sourceCalls,1);assert.equal(stopped.resultados.length,0);
const failed=await processarLoteAndamentos([1],db,consult,async()=>{throw Error('db');});assert.equal(failed.erro,1);
await assert.rejects(()=>processarLoteAndamentos([1,2,3,4],db,consult,save));
const app=express();app.use(express.json());registrarLotesAndamentos(app,db,consult,save);const server=app.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${(server.address() as any).port}`;
try{
 const post=(path:string,body:any)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const n=queries;assert.equal((await post('/api/processos/atualizar',{})).status,400);assert.equal((await post('/api/processos/atualizar',{ids:[1,2,3,4]})).status,400);assert.equal(queries,n);
 assert.equal((await post('/api/processos/atualizar',{ids:[1,2]})).status,200);
 assert.equal((await post('/api/processos/atualizar-pendentes',{})).status,400);
 assert.equal((await post('/api/processos/atualizar-2ograu',{})).status,400);
 console.log('PASS: batches of three, persistent pause/resume, fixed selection, errors-only plan, interrupted/unacknowledged/malformed responses do not advance, bounded source timeout, invalid responses stay inconclusive, deleted IDs, save failures, legacy bulk rejection and no full snapshot loading.');
}finally{server.close();server.closeAllConnections();}

import { autorizacaoDatajud } from "../server/datajud-acesso";
assert.equal(autorizacaoDatajud(" APIKey exemplo "), "APIKey exemplo");
assert.equal(autorizacaoDatajud("exemplo"), "APIKey exemplo");
assert.match(autorizacaoDatajud(""), /^APIKey [A-Za-z0-9+/]+={0,2}$/);

import {PGlite} from "@electric-sql/pglite";
import {readFileSync as lerArquivo} from "node:fs";
import {diagnostico,verificarAndamentos} from "../shared/verificacao-andamentos";
const testeHistorico = new PGlite();
try {
  await testeHistorico.exec(`CREATE TABLE snapshots(
    id serial primary key, processo_id bigint unique, consultado_em timestamptz,
    status text, erro text, dados_json jsonb);
    INSERT INTO snapshots(processo_id,consultado_em,status,dados_json)
      VALUES(1,'2026-12-01T11:00:00Z','ok','{"numeroProcesso":"123"}');`);
  const migracao=lerArquivo("scripts/historico-andamentos.sql","utf8");
  await testeHistorico.exec(migracao);
  await testeHistorico.exec(migracao);
  const gravar=lerArquivo("server/storage.ts","utf8").split("`INSERT INTO snapshots ")[1].split("`")[0];
  for(let i=0;i<18;i++){
    const r=await testeHistorico.query<any>("INSERT INTO snapshots "+gravar,[1,i===1?"nao_encontrado":"erro","HTTP 401",null]);
    const linha=r.rows[0];
    assert.equal(linha.dados_json.numeroProcesso,"123");
    assert.equal(linha.ultimo_sucesso_em.toISOString(),"2026-12-01T11:00:00.000Z");
    assert.equal(linha.consultas_anteriores.length,Math.min(14,i+1));
  }
  const recuperada=await testeHistorico.query<any>("INSERT INTO snapshots "+gravar,[1,"ok",null,'{"numeroProcesso":"123","grau":"G2"}']);
  assert.equal(recuperada.rows[0].dados_json.grau,"G2");
  assert.equal(recuperada.rows[0].consultas_anteriores[0].status,"erro");
  const ver=verificarAndamentos(["ok","erro","nao_encontrado","2o_grau",null].map((status,i)=>({
    id:i+1,snapshot:status?{status,consultasAnteriores:i===0?recuperada.rows[0].consultas_anteriores:[]}:null
  })) as any);
  assert.deepEqual(ver.totais,{ok:1,erro:1,nao_encontrado:1,"2o_grau":1,pendente:1});
  assert.equal(ver.itens[0].historico.length,15);
  assert.equal(ver.itens[0].recuperado,true);
  assert.match(diagnostico("HTTP 401"),/recusado/);
  assert.match(diagnostico("HTTP 503"),/indisponível/);
  console.log("PASS: classificação, retenção, histórico limitado e recuperação de andamentos");
} finally {await testeHistorico.close();}

import {intervaloRetomada,aguardarDatajud} from '../client/src/lib/datajud-pausa';
assert.equal(intervaloRetomada(1,10,'HTTP 429'),60);
assert.equal(intervaloRetomada(2,60,'HTTP 503'),120);
assert.equal(intervaloRetomada(2,240,'HTTP 429'),240);
assert.equal(intervaloRetomada(1,300,'HTTP 401'),null);
assert.equal(intervaloRetomada(1,300,'HTTP 403'),null);
assert.equal(intervaloRetomada(3,60,'HTTP 429'),null);
assert.equal(await aguardarDatajud(60,()=>true,()=>{}),false);
const tentativas:number[][]=[],esperas:number[]=[];
const recuperacao=await executarLotesAndamentos(initial,{
 consultar:async ids=>{
  tentativas.push(ids);
  if(tentativas.length===1)return {pausado:true,esperaSegundos:90,mensagem:"HTTP 429",resultados:[{id:1,status:"ok"}]};
  if(tentativas.length===2)return {pausado:true,esperaSegundos:60,mensagem:"HTTP 503",resultados:[]};
  return {resultados:ids.map(id=>({id,status:"ok"}))};
 },
 salvar:()=>{},progresso:()=>{},parar:()=>false,
 retomar:async segundos=>{esperas.push(segundos);return true;}
});
assert.equal(recuperacao.ok,7);
assert.deepEqual(tentativas,[[1,2,3],[2,3,4],[2,3,4],[5,6,7]]);
assert.deepEqual(esperas,[90,120]);
let chamadasRetry=0;
await assert.rejects(()=>executarLotesAndamentos(initial,{
 consultar:async()=>{chamadasRetry++;return {pausado:true,esperaSegundos:60,mensagem:"HTTP 429",resultados:[]};},
 salvar:()=>{},progresso:()=>{},parar:()=>false,retomar:async()=>true
}),/429/);
assert.equal(chamadasRetry,3);
console.log("PASS: limite de retomadas, pausa da fonte, cancelamento e retomada parcial");
