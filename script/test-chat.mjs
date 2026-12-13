import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { actorContext } from "../server/tenant-context.ts";
import { registrarChat, validarMensagem } from "../server/chat.ts";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role painel_cliente;create role painel_usuario;
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id text,papel text default 'usuario',ativo boolean default true);
insert into painel_usuarios(user_id) values ('a'),('b');`);
await db.exec(readFileSync("scripts/chat-privado.sql", "utf8"));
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
  console.log(
    "PASS: conversa privada, destinatário fixo, envio único, leitura e anexos",
  );
} finally {
  server.close();
  await db.close();
}
