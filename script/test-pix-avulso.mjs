import assert from "node:assert/strict";
import { prepararPedido, pagarOrcamento, consultarPagamento } from "../server/servicos.ts";
import { params } from "../server/stripe.ts";

const checkout = params("abc", "example@example.org", "https://example.org");
assert.deepEqual(checkout.payment_method_types, ["card"]);
assert.equal(checkout.payment_method_collection, "always");

const id = "12345678-1234-4123-8123-123456789012";
const order = { id, valor: 500, estado: "pendente", criado: new Date() };
const db = { async query(sql, args) {
  if (sql.includes("SET pagamento=")) order.pagamento = args[1];
  if (sql.includes("SET estado=")) order.estado = args[3];
  return { rows: [order], rowCount: 1 };
}};
let pi;
let card = null;
const stripe = {
  subscriptions: { retrieve: async () => ({
    customer: "cus", default_payment_method: card, status: "trialing", livemode: false
  }) },
  customers: { retrieve: async () => ({ invoice_settings: {} }) },
  paymentIntents: {
    create: async (data, options) => {
      assert.equal(options.idempotencyKey, id);
      assert.equal(data.payment_method, undefined);
      assert.deepEqual(data.payment_method_types, ["pix"]);
      return pi = { ...data, id:"pi", client_secret:"secret", status:"requires_payment_method", livemode:false };
    },
    retrieve: async () => pi
  }
};
const pay = pix => pagarOrcamento(db, stripe, "user", "sub", id, false, pix);
const check = () => consultarPagamento(db, stripe, "user", id, false);
await assert.rejects(pay(true), /cartao/);
card = "pm_card";
assert.equal((await pay(true)).pix, true);
await assert.rejects(pay(false), /pagamento/);
pi.status = "requires_action";
const url = "https://payments.stripe.com/example";
pi.next_action = { pix_display_qr_code: { hosted_instructions_url: url } };
assert.equal((await check()).pixUrl, url);
assert.equal(order.estado, "pendente");
pi.status = "succeeded";
pi.amount_received = 499;
await assert.rejects(check(), /pagamento/);
assert.equal(order.estado, "pendente");
pi.amount_received = 500;
assert.equal((await check()).resultado, "pago");
assert.equal(order.estado, "pago");
console.log("Pix avulso OK");

const catalog = {id, valor:500, servico:id, processo:1, observacao:"", instrucoes:""};
Object.assign(order, catalog, {estado:"pendente", pagamento:null});
assert.equal((await prepararPedido(db, stripe, "user", "sub", {...catalog,pix:true})).pix, true);
assert.equal(order.estado, "pendente");
order.pagamento = null;
stripe.paymentIntents.create = async data => {
  assert.equal(data.payment_method, card);
  assert.deepEqual(data.payment_method_types, ["card"]);
  return {...data, id:"pi_card", client_secret:"secret", status:"requires_confirmation", livemode:false};
};
assert.equal((await prepararPedido(db, stripe, "user", "sub", catalog)).metodo, card);
console.log("Catálogo Pix e cartão OK");
