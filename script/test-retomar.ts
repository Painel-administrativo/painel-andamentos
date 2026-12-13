import assert from "node:assert/strict";
import { retomarPagamento, consultarPagamento } from "../server/servicos";
import type Stripe from "stripe";
import type { Pool } from "pg";
const id = "550e8400-e29b-41d4-a716-446655440000";
const body = { id, valor: 500, outro: false };
const db = {
  query: async (_: string, args: unknown[]) => ({
    rows:
      args[0] === "cliente"
        ? [{ pagamento: "pi_1", estado: "pendente", valor: 500 }]
        : [],
  }),
} as unknown as Pool;
const original = {
  id: "pi_1",
  metadata: { pedido: id },
  currency: "brl",
  amount: 500,
  customer: "cus_1",
  livemode: false,
  status: "requires_payment_method",
  client_secret: "fixture",
  last_payment_error: { code: "card_declined", decline_code: "do_not_honor" },
};
let pi: unknown = original;
const stripe = {
  subscriptions: {
    retrieve: async () => ({
      status: "trialing",
      customer: "cus_1",
      default_payment_method: "pm_1",
      livemode: false,
    }),
  },
  paymentIntents: { retrieve: async () => pi },
} as unknown as Stripe;
const repetir = (outro = false, cliente = "cliente") =>
  retomarPagamento(db, stripe, cliente, "sub_1", { ...body, outro }, false);
assert.deepEqual(await consultarPagamento(db, stripe, "cliente", id, false), {
  resultado: "recusado",
  repetir: true,
});
assert.equal((await repetir()).metodo, "pm_1");
assert.equal((await repetir(true)).metodo, undefined);
await assert.rejects(repetir(false, "estranho"));
for (const patch of [
  { amount: 501 },
  { currency: "usd" },
  { customer: "cus_2" },
  { livemode: true },
  { metadata: { pedido: "outro" } },
  { last_payment_error: null },
  ...[
    "canceled",
    "succeeded",
    "processing",
    "requires_action",
    "requires_confirmation",
  ].map((status) => ({ status })),
]) {
  pi = { ...original, ...patch };
  await assert.rejects(repetir());
  await assert.rejects(repetir(true));
}
pi = { ...original, last_payment_error: { advice_code: "do_not_try_again" } };
await assert.rejects(repetir());
assert.equal((await repetir(true)).pedido, id);
console.log("Retomada OK");
