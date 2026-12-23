import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { actorContext } from "../server/tenant-context.ts";
import { registrarChat, validarMensagem } from "../server/chat.ts";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role painel_cliente;create role painel_usuario;
create table painel_planos(cliente_id uuid, assinatura text, estado text, proxima timestamptz, encerrada boolean default false);
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id text,nome text,email text,papel text default 'usuario',ativo boolean default true);
insert into painel_usuarios(user_id) values ('a'),('b');`);
await db.exec(readFileSync("scripts/chat-privado.sql", "utf8"));
await db.exec(readFileSync("scripts/chat-pdf.sql", "utf8"));
await db.exec(readFileSync("scripts/chat-urgencias.sql", "utf8"));
await db.exec("create schema stripe_live");
await db.exec(readFileSync("scripts/curadoria-gratuita.sql","utf8"));
const [a, b] = (
  await db.query("select * from painel_usuarios order by user_id")
).rows;
const app = express();
app.use(express.json({ limit: "5mb" }));
app.use((req, res, next) =>
  actorContext.run(
    {
      uid: req.get("ator"),
      role: req.get("ator") === "admin" ? "admin" : "usuario",
    },
    next,
  ),
);
registrarChat(app, db);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = (process.env.AUTH_ORIGIN =
  "http://127.0.0.1:" + server.address().port);
const call = (ator, path = "", body) =>
  fetch(origin + "/api/portal/chat" + path, {
    headers: { ator, origin, "content-type": "application/json" },
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
  });
const msg = {
  envio: crypto.randomUUID(),
  texto: "Consulta",
  anexo: { nome: "teste.txt", base64: Buffer.from("teste").toString("base64") },
};
try {
  const alerta = { envio: crypto.randomUUID(), motivo: "Outra urgência", detalhes: "" };
  assert.equal((await call("a")).status, 403);
  assert.equal((await call("a", "", msg)).status, 403);
  assert.equal((await call("a", "?urgencias=1", alerta)).status, 403);
  await db.exec(`insert into painel_planos(cliente_id,assinatura,estado,proxima)
    select id,'sub_'||user_id,'active',now()+interval '1 day' from painel_usuarios`);
  for (const alteracao of ["estado='past_due'", "estado='unpaid'", "estado='pendente'",
    "encerrada=true", "assinatura=null", "proxima=now()-interval '1 hour'"]) {
    await db.query("update painel_planos set " + alteracao + " where cliente_id=$1", [a.id]);
    assert.equal((await call("a", "?arquivo=1")).status, 403);
    assert.equal((await call("a", "?urgencias=1", alerta)).status, 403);
    assert.equal((await call("admin", "?urgencias=1")).status, 200);
    await db.query("update painel_planos set estado='trialing', assinatura='sub_a', encerrada=false, proxima=now()+interval '1 day' where cliente_id=$1", [a.id]);
  }
  assert.equal((await db.query("select * from painel_chat")).rows.length, 0);
  assert.equal((await call("a", "?cliente=" + b.id, msg)).status, 403);
  assert.equal(
    (await call("a", "", { ...msg, administrador: true })).status,
    400,
  );
  assert.equal((await call("a", "", msg)).status, 200);
  assert.equal((await call("a", "", msg)).status, 200);
  const url = "?cliente=" + a.id;
  const lista = await (await call("admin", url)).json();
  assert.equal(lista.mensagens.length, 1);
  const id = lista.mensagens[0].id;
  assert.equal((await call("admin", url + "&arquivo=" + id)).status, 200);
  assert.equal(
    await (await call("admin", url + "&arquivo=" + id)).text(),
    "teste",
  );
  assert.equal((await call("b", "?arquivo=" + id)).status, 404);
  assert.equal((await call("b", "?cliente=" + a.id)).status, 403);
  assert.equal((await (await call("b")).json()).mensagens.length, 0);
  assert.equal((await call("admin", url, { lido: id })).status, 200);
  assert.equal((await (await call("admin", "?resumo=1")).json())[0].novas, 0);
  assert.equal(
    (
      await call("admin", url, {
        texto: "Resposta",
        envio: crypto.randomUUID(),
      })
    ).status,
    200,
  );
  assert.equal((await (await call("a", "?resumo=1")).json())[0].novas, 1);
  assert.equal((await (await call("b", "?resumo=1")).json())[0].novas, 0);
  assert.equal(
    validarMensagem({ ...msg, anexo: { ...msg.anexo, nome: "fake.docx" } }),
    null,
  );
  assert.equal(
    validarMensagem({ ...msg, anexo: { ...msg.anexo, nome: "fake.png" } }),
    null,
  );
  assert.equal(
    validarMensagem({ ...msg, anexo: { ...msg.anexo, nome: "fake.exe" } }),
    null,
  );
  const urg = "?urgencias=1";
  const pedido = {
    envio: crypto.randomUUID(),
    motivo: "Perdi um prazo",
    detalhes: "Teste privado",
  };
  assert.equal((await call("a", urg)).status, 403);
  assert.equal((await call("admin", urg, pedido)).status, 400);
  assert.equal(
    (await call("a", urg, { ...pedido, cliente: b.id })).status,
    400,
  );
  await Promise.all([call("a", urg, pedido), call("a", urg, pedido)]);
  assert.equal(
    (
      await (
        await call("a", urg, { ...pedido, envio: crypto.randomUUID() })
      ).json()
    ).existente,
    true,
  );
  const alertas = await (await call("admin", urg)).json();
  assert.equal(alertas.length, 1);
  assert.equal(alertas[0].id, a.id);
  const confirmar = alertas[0].alerta;
  const mensagens = async (usuario) =>
    (await (await call(usuario)).json()).mensagens.filter((m) => m.urgente);
  assert.equal((await mensagens("a")).length, 1);
  assert.equal((await mensagens("b")).length, 0);
  await call("admin", url, { lido: confirmar });
  assert.equal((await (await call("admin", urg)).json()).length, 1);
  assert.equal((await call("a", urg, { confirmar })).status, 400);
  assert.equal((await call("admin", urg, { confirmar })).status, 200);
  assert.ok((await mensagens("a"))[0].confirmado_em);
  await call("a", urg, pedido);
  assert.equal((await (await call("admin", urg)).json()).length, 0);
  assert.equal(
    (
      await call("a", urg, {
        ...pedido,
        envio: crypto.randomUUID(),
        motivo: "Outra urgência",
      })
    ).status,
    200,
  );
  assert.equal((await mensagens("a")).length, 2);
  console.log("Urgências OK");
  const textoGratis="Curadoria gratuita (1/2) · Sem cobrança · Curadoria por processo\nProcesso 0803460-57.2022.8.19.0075\n\nRevisar prazo";
  await call("a","",{texto:textoGratis,envio:crypto.randomUUID()});
  const resumoGratis=async()=> (await (await call("admin","?resumo=1")).json()).find(r=>r.cliente_id===a.id);
  assert.equal((await resumoGratis()).curadorias,0);
  const solicitacaoGratis=(await db.query("select id from painel_chat where texto=$1",[textoGratis])).rows[0];
  await db.query("insert into painel_curadorias_gratis(cliente_id,numero,vaga,mensagem) values($1,'08034605720228190075',1,$2)",[a.id,solicitacaoGratis.id]);
  assert.equal((await resumoGratis()).curadorias,1);
  for(const [ator,path] of [["admin",url],["a",""]]){
    const item=(await (await call(ator,path)).json()).mensagens.at(-1);
    assert.equal(item.vaga_curadoria,1);
    assert.equal(item.processo_curadoria,"08034605720228190075");
    assert.equal(item.texto,textoGratis);
  }
  assert.equal((await (await call("b")).json()).mensagens.some(m=>m.vaga_curadoria),false);
  await call("admin",url,{lido:solicitacaoGratis.id});
  assert.equal((await resumoGratis()).curadorias,0);
  assert.equal((await (await call("admin",url)).json()).mensagens.at(-1).vaga_curadoria,1);
  console.log("PASS: destaque autenticado, isolamento, leitura e histórico");
  const parte=2097152;
  const todas=async()=> (await (await call("a")).json()).mensagens;
  const tamanho=100*1024*1024;
  const envio=crypto.randomUUID();
  const pdf={envio,texto:"",nome:"Autos completos.PDF",tamanho};
  function bloco(i){
    const buf=Buffer.alloc(parte,i+1);
    if(!i)buf.write("%PDF-1.7\n");
    if(i===49)buf.write("%%EOF",parte-5);
    return buf;
  }
  const enviarParte=(i,extra={})=>call("admin",url,{...pdf,parte:i,base64:bloco(i).toString("base64"),...extra});
  assert.equal((await enviarParte(0,{tamanho:tamanho+1})).status,400);
  assert.equal((await enviarParte(0,{base64:bloco(1).toString("base64")})).status,400);
  const antes=(await todas()).length;
  for(let i=0;i<50;i++){
    const r=await enviarParte(i);
    assert.equal(r.status,200,"parte "+i);
    assert.equal((await r.json()).completo,i===49);
    if(i===0){
      assert.equal((await todas()).length,antes);
      assert.equal((await enviarParte(49)).status,409);
      assert.equal((await enviarParte(0)).status,200);
    }
  }
  assert.equal((await enviarParte(49)).status,200);
  const depois=await todas();
  assert.equal(depois.length,antes+1);
  const autos=depois.find(m=>m.nome===pdf.nome);
  assert.equal(autos.bytes,tamanho);
  const path="?arquivo="+autos.id+"&parte=";
  assert.equal((await call("b",path+0)).status,404);
  for(let i=0;i<50;i++){
    const r=await call("a",path+i);
    assert.equal(r.status,200);
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(bloco(i)));
  }
  const outro={...pdf,envio:crypto.randomUUID(),tamanho:parte*2};
  assert.equal((await call("a","",{...outro,parte:0,base64:bloco(0).toString("base64")})).status,200);
  assert.equal((await call("a","",{...outro,parte:1,base64:bloco(49).toString("base64")})).status,200);
  const recebido=(await todas()).find(m=>m.bytes===parte*2);
  assert.equal((await call("admin",url+"&arquivo="+recebido.id+"&parte=1")).status,200);
  console.log("PASS: PDF 100 MB, partes idênticas, isolamento, reenvio e retorno do cliente");
  console.log(
    "PASS: conversa privada, destinatário fixo, envio único, leitura e anexos",
  );
} finally {
  server.close();
  await db.close();
}
