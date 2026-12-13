import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { actorContext } from "../server/tenant-context.ts";
import { registrarPerfil } from "../server/perfil.ts";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role painel_cliente;create role painel_usuario;
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id text,nome text default 'Teste',papel text default 'usuario',ativo boolean default true);
insert into painel_usuarios(user_id) values ('a'),('b');`);
await db.exec(readFileSync("scripts/perfil-cliente.sql", "utf8"));
await db.exec(readFileSync("scripts/perfil-whatsapp.sql", "utf8"));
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
registrarPerfil(app, {
  query: db.query.bind(db),
  connect: async () => ({ query: db.query.bind(db), release() {} }),
});
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = (process.env.AUTH_ORIGIN =
  "http://127.0.0.1:" + server.address().port);
const call = (ator, path = "", body) =>
  fetch(origin + "/api/portal/perfil" + path, {
    headers: { ator, origin, "content-type": "application/json" },
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
  });
try {
  const body = {
    nome: "Teste Cliente",
    cpf: "529.982.247-25",
    oab: "RJ 123456",
    whatsapp: "(21) 99999-1234",
    nascimento: "2000-02-29",
    revisao: 0,
  };
  const url = "?cliente=" + a.id;
  assert.equal((await call("a", "?cliente=" + b.id)).status, 403);
  assert.equal((await call("b", url, body)).status, 403);
  assert.equal((await call("admin")).status, 403);
  for (const patch of [
    { nascimento: "2023-02-29" },
    { nascimento: "2150-10-30" },
    { whatsapp: "99999-1234" },
    { whatsapp: "abc" },
    { cpf: "00000000000" },
    { cpf: "52998224724" },
    { papel: "admin" },
  ])
    assert.equal((await call("a", "", { ...body, ...patch })).status, 400);
  assert.equal((await call("a", "", body)).status, 200);
  assert.equal((await call("a", "", body)).status, 409);
  assert.deepEqual(await (await call("admin", url)).json(), {
    ...body,
    cpf: "52998224725",
    whatsapp: "5521999991234",
    revisao: 1,
  });
  assert.equal((await (await call("b")).json()).cpf, "");
  assert.equal(
    (await call("admin", url, { nome: "Outro Teste", revisao: 1 })).status,
    200,
  );
  assert.equal((await (await call("a")).json()).cpf, "");
  assert.equal((await (await call("a")).json()).whatsapp, "5521999991234");
  assert.equal((await (await call("b")).json()).whatsapp, "");
  assert.equal((await call("a","",{...body,whatsapp:"+55 (21) 99999-1234",revisao:2})).status,200);
  assert.equal((await call("admin",url,{...body,whatsapp:"",revisao:3})).status,200);
  assert.equal((await (await call("a")).json()).whatsapp,"");
  console.log("Perfil OK");
} finally {
  server.close();
  await db.close();
}
