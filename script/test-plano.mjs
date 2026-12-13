import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const {
  consultarPagamento,
  gerenciar,
  prepararPedido,
  registrarPagamento,
  painel,
} = await import(process.cwd() + "/server/servicos.ts");
const db = new PGlite();
await db.exec(`create role anon;create role authenticated;create role painel_cliente;create role painel_usuario;
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id uuid default gen_random_uuid(),ativo boolean default true,papel text default 'usuario');
insert into painel_usuarios default values; insert into painel_usuarios default values;
create table processos(id bigserial primary key,owner_uid uuid,numero text,tribunal text,apelido text,observacoes text,unique(owner_uid,numero));`);
await db.exec(fs.readFileSync("scripts/plano-mensal.sql", "utf8"));
const [a, b] = (await db.query("select * from painel_usuarios")).rows;
const add = async (u) =>
  (
    await gerenciar(db, u.user_id, {
      acao: "cadastrar",
      numero: "08019854020248190061",
      apelido: "Exemplo",
    })
  ).rows[0]?.id;
const id = await add(a),
  other = await add(b);
assert.ok(id && other && id !== other);
assert.equal(await add(a), undefined);
assert.equal(
  (
    await gerenciar(db, b.user_id, {
      acao: "pausar",
      processo: id,
      pausa: true,
    })
  ).rows.length,
  0,
);
await db.query(
  "insert into painel_planos(cliente_id,estado) values($1,'active')",
  [a.id],
);
await assert.rejects(
  db.query("insert into painel_planos(cliente_id) values($1)", [a.id]),
  { code: "23505" },
);
assert.deepEqual(
  (await db.query("select id from painel_djen_ativos")).rows.map((p) => p.id),
  [id],
);
await gerenciar(db, a.user_id, { acao: "pausar", processo: id, pausa: true });
assert.equal(
  (await db.query("select id from painel_djen_ativos")).rows.length,
  0,
);
const info = await painel(db, a.id, false);
assert.equal(info.processos.length, 1);
assert.equal(info.servicos.length, 4);
let created = 0,
  pi;
const stripe = {
  subscriptions: {
    retrieve: async () => ({
      status: "active",
      livemode: false,
      customer: "cus",
      default_payment_method: "pm",
    }),
  },
  paymentIntents: {
    create: async (data) => {
      created++;
      pi = {
        ...data,
        livemode: false,
        id: "pi",
        client_secret: "secret",
        status: "requires_confirmation",
      };
      return pi;
    },
    retrieve: async () => pi,
  },
};
const args = {
  id: crypto.randomUUID(),
  servico: info.servicos[0].id,
  processo: id,
  valor: 5000,
};
const buy = (body) => prepararPedido(db, stripe, a.id, "sub", body);
await assert.rejects(buy(args), /pedido/);
await db.query("update painel_servicos set valor=5000");
await assert.rejects(buy({ ...args, valor: 4999 }), /pedido/);
await assert.rejects(buy({ ...args, processo: other }), /pedido/);
assert.equal(created, 0);
assert.equal((await buy(args)).pedido, args.id);
await buy({ ...args, id: crypto.randomUUID() });
assert.equal(created, 1);
const status = () => consultarPagamento(db, stripe, a.id, args.id, false);
assert.equal(
  await consultarPagamento(db, stripe, b.id, args.id, false),
  undefined,
);
assert.equal((await status()).resultado, "aguardando");
pi.status = "requires_payment_method";
pi.last_payment_error = { code: "card_declined" };
assert.equal((await status()).resultado, "recusado");
pi.last_payment_error = { code: "expired_card" };
assert.equal((await status()).resultado, "falhou");
pi.status = "processing";
assert.equal((await status()).resultado, "processando");
pi.status = "requires_action";
assert.equal((await status()).resultado, "autenticacao");
pi.status = "succeeded";
pi.amount_received = 1;
await assert.rejects(status(), /pagamento/);
assert.equal(created, 1);

await registrarPagamento(db, {
  ...pi,
  status: "succeeded",
  amount_received: 42,
});
assert.equal((await painel(db, a.id, false)).pedidos[0].estado, "pendente");
await registrarPagamento(db, {
  ...pi,
  status: "succeeded",
  amount_received: 5000,
});
assert.equal((await painel(db, a.id, false)).pedidos[0].estado, "pago");
await assert.rejects(buy({ ...args, id: crypto.randomUUID() }), /pedido/);
assert.equal((await painel(db, b.id, false)).pedidos.length, 0);
console.log(
  "PASS: SQL migration, CNJ isolation, paused access, prices, repeated orders, settlement and separation",
);
await db.exec(fs.readFileSync("scripts/stripe-live.sql", "utf8"));
const live = await painel(db, a.id, false, true);
assert.equal(live.pedidos.length, 0);
assert.equal(live.plano, undefined);
assert.ok(live.servicos.every((s) => s.valor === null));
assert.equal(live.processos.length, 1);
await db.exec(fs.readFileSync("scripts/stripe-live-ativar.sql", "utf8"));
assert.equal(
  (await db.query("select * from painel_djen_ativos")).rows.length,
  0,
);
await db.query(
  "insert into stripe_live.painel_planos(cliente_id,estado) values($1,'trialing')",
  [a.id],
);
await db.query("update processos set djen_pausado=false where id=$1", [id]);
assert.equal(
  (await db.query("select * from painel_djen_ativos")).rows.length,
  1,
);
await assert.rejects(
  prepararPedido(db, stripe, a.id, "sub", args, true),
  /cartao/,
);
await db.query("update stripe_live.painel_servicos set valor=5000");
stripe.subscriptions.retrieve = async () => ({
  livemode: true,
  status: "trialing",
  default_payment_method: "pm",
  customer: "cus",
});
stripe.paymentIntents.create = async (data) =>
  (pi = {
    ...data,
    id: "pi_live",
    livemode: true,
    status: "requires_confirmation",
    client_secret: "dummy",
  });
await prepararPedido(
  db,
  stripe,
  a.id,
  "sub",
  { ...args, servico: live.servicos[0].id },
  true,
);
const paid = { ...pi, status: "succeeded", amount_received: 5000 };
await registrarPagamento(db, { ...paid, livemode: false }, true);
assert.equal(
  (await painel(db, a.id, false, true)).pedidos[0].estado,
  "pendente",
);
stripe.paymentIntents.retrieve = async () => paid;
assert.equal(
  (await consultarPagamento(db, stripe, a.id, args.id, true)).resultado,
  "pago",
);
await registrarPagamento(db, paid, true);
assert.equal((await painel(db, a.id, false, true)).pedidos[0].estado, "pago");
await db.close();
