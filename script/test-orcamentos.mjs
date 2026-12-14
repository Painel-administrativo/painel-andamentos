import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { negociar, incluirOrcamentos } from "../server/orcamentos.ts";
import {
  pagarOrcamento,
  prepararPedido,
  consultarPagamento,
} from "../server/servicos.ts";
const pg = new PGlite();
const db = {
  query: pg.query.bind(pg),
  connect: async () => ({ query: pg.query.bind(pg), release() {} }),
};
const sql = (nome) => readFileSync("scripts/" + nome + ".sql", "utf8");
await pg.exec(`create role anon; create role authenticated; create role painel_cliente; create role painel_usuario;
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id text, ativo boolean default true);
create table processos(id bigint primary key,numero text,owner_uid text);
insert into painel_usuarios(user_id) values('a'),('b');
insert into processos values(1,'08034605720228190075','a'),(2,'2','b');
create schema stripe_live;`);
await pg.exec(sql("chat-privado"));
for (const s of ["public", "stripe_live"])
  await pg.exec(`
create table ${s}.painel_servicos(id uuid primary key default gen_random_uuid(),nome text,valor integer,removido_em timestamptz,observacao text default '');
insert into ${s}.painel_servicos(nome,valor) values('Curadoria por processo',null),('Minuta',9900);
create table ${s}.painel_pedidos(id uuid primary key,cliente_id uuid,processo_id bigint,servico uuid,valor integer,estado text default 'pendente',criado timestamptz default now(),entregue timestamptz,observacao text,instrucoes text,anexo_nome text,anexo bytea,pagamento text);
create unique index pedido_aberto on ${s}.painel_pedidos(cliente_id,processo_id,servico) where entregue is null and estado<>'cancelado';`);
await pg.exec(sql("orcamentos"));
const [a, b] = (
  await db.query("select id from painel_usuarios order by user_id")
).rows.map((u) => u.id);
for (const live of [false, true]) {
  const s = live ? "stripe_live" : "public";
  const [curadoria, minuta] = (
    await db.query("select * from " + s + ".painel_servicos order by nome")
  ).rows;
  assert.equal(curadoria.negociar, true);
  assert.equal(minuta.negociar, false);
  const n = (body, admin = false, uid = a) =>
    negociar(db, uid, admin, live, body);
  const solicitar = {
    acao: "orcamento",
    id: crypto.randomUUID(),
    processo: 1,
    servico: curadoria.id,
    instrucoes: "Teste",
    documento: {
      nome: "teste.pdf",
      base64: Buffer.from("%PDF-1.7\n%%EOF").toString("base64"),
    },
  };
  await assert.rejects(n({ ...solicitar, processo: 2 }));
  await assert.rejects(n({ ...solicitar, servico: minuta.id }));
  assert.ok((await n(solicitar)).ok);
  assert.ok((await n(solicitar)).existente);
  const ler = async () => {
    const msgs = (
      await db.query("select id::text from painel_chat order by criado")
    ).rows;
    await incluirOrcamentos(db, a, live, msgs);
    return msgs.filter((m) => m.orcamento).map((m) => m.orcamento);
  };
  const [{ id }] = await ler();
  const oferta = {
    acao: "propor",
    id,
    anterior: null,
    valor: 23000,
    prazo: "2 dias úteis",
    descricao: "Parecer",
  };
  await assert.rejects(n(oferta));
  await assert.rejects(n(oferta, true, b));
  await n(oferta, true);
  const [antiga] = await ler();
  await n({ ...oferta, anterior: antiga.proposta, valor: 24500 }, true);
  const [atual] = await ler();
  const aceite = {
    acao: "aceitar",
    id,
    valor: 24500,
    proposta: atual.proposta,
  };
  await assert.rejects(n({ ...aceite, proposta: antiga.proposta }));
  await assert.rejects(n({ ...aceite, valor: 100 }));
  await assert.rejects(n(aceite, false, b));
  assert.equal(
    (await db.query("select count(*)::int n from " + s + ".painel_pedidos"))
      .rows[0].n,
    0,
  );
  const { pedido } = await n(aceite);
  assert.equal((await n(aceite)).pedido, pedido);
  assert.equal(
    (await db.query("select anexo_nome from " + s + ".painel_pedidos")).rows[0]
      .anexo_nome,
    "teste.pdf",
  );
  let pi,
    criadas = 0;
  const stripe = {
    subscriptions: {
      retrieve: async () => ({
        customer: "cus",
        status: "trialing",
        livemode: live,
        default_payment_method: "pm",
      }),
    },
    paymentIntents: {
      create: async (args, opt) => {
        criadas++;
        assert.equal(opt.idempotencyKey, args.metadata.pedido);
        return (pi = {
          ...args,
          id: "pi_" + criadas,
          status: "requires_confirmation",
          livemode: live,
          client_secret: "teste",
        });
      },
      retrieve: async () => pi,
    },
  };
  const pagar = () => pagarOrcamento(db, stripe, a, "sub", pedido, live);
  await pagar();
  await pagar();
  assert.equal(criadas, 1);
  assert.equal(pi.amount, 24500);
  pi.status = "succeeded";
  pi.amount_received = 24500;
  assert.equal(
    (await consultarPagamento(db, stripe, a, pedido, live)).resultado,
    "pago",
  );
  assert.equal((await ler())[0].estado, "pago");
  await assert.rejects(pagar());
  const fixo = {
    id: crypto.randomUUID(),
    processo: 1,
    servico: minuta.id,
    valor: 9900,
  };
  await prepararPedido(db, stripe, a, "sub", fixo, live);
  assert.equal(pi.amount, 9900);
  await assert.rejects(
    prepararPedido(
      db,
      stripe,
      a,
      "sub",
      { ...fixo, id: crypto.randomUUID(), servico: curadoria.id },
      live,
    ),
  );
}
await pg.close();
console.log("Orçamentos OK");
