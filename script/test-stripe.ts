import assert from "node:assert/strict";
import express from "express";
import { config, params, webhookStripe, estadoAssinatura } from "../server/stripe";
import { once } from "node:events";
import { AddressInfo } from "node:net";
process.env.STRIPE_PUBLIC_KEY = "pk_test_fixture";
process.env.STRIPE_ORIGIN = "https://example.org";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture";
process.env.STRIPE_SECRET_KEY = "sk_live_fixture";
assert.equal(config(), undefined);
process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
const c = config()!;
const checkout = params("abc", "example@example.org", c.origin);
assert.equal(checkout.subscription_data?.trial_period_days, 30);
assert.equal(
  params("abc", "example@example.org", c.origin, false).subscription_data
    ?.trial_period_days,
  undefined,
);
assert.equal(checkout.line_items![0].price_data?.unit_amount, 4999);
assert.deepEqual(checkout.line_items![0].price_data?.recurring, {
  interval: "month",
});
const app = express();
app.use(
  express.json({
    verify(req, res, b) {
      (req as any).rawBody = b;
    },
  }),
);
let calls = 0;
webhookStripe(app, {
  query: async () => {
    calls++;
  },
} as any);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const url =
    "http://127.0.0.1:" +
    (server.address() as AddressInfo).port +
    "/api/stripe/webhook";
  const payload = JSON.stringify({
    type: "checkout.session.expired",
    livemode: false,
    data: { object: { id: "cs_test", metadata: { adesao: "abc" } } },
  });
  const sig = c.stripe.webhooks.generateTestHeaderString({
    payload,
    secret: c.secret,
  });
  const send = async (body: string) =>
    (
      await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": sig,
        },
        body,
      })
    ).status;
  assert.equal(await send(payload + " "), 400);
  assert.equal(calls, 0);
  assert.equal(await send(payload), 200);
  assert.equal(calls, 1);
  process.env.STRIPE_MODE = "live";
  process.env.VERCEL_ENV = "production";
  process.env.AUTH_ORIGIN = c.origin;
  assert.equal(config(), undefined);
  process.env.STRIPE_PUBLIC_KEY = "pk_live_fixture";
  process.env.STRIPE_SECRET_KEY = "sk_live_fixture";
  process.env.VERCEL_ENV = "preview";
  assert.equal(config(), undefined);
  process.env.VERCEL_ENV = "production";
  assert.equal(config()?.live, true);
  process.env.STRIPE_SECRET_KEY = "rk_test_fixture";
  assert.equal(config(), undefined);
  process.env.STRIPE_SECRET_KEY = "rk_live_fixture";
  assert.equal(config()?.live, true);
  assert.equal(await send(payload), 400);
  assert.equal(calls, 1);
  console.log("Stripe OK");
} finally {
  server.close();
}
const situacao = (status:string,latest_invoice?:unknown) =>
  estadoAssinatura({status,latest_invoice} as import("stripe").default.Subscription);
assert.equal(situacao("active",{status:"open",attempted:true}),"past_due");
assert.equal(situacao("active",{status:"draft"}),"confirmando");
assert.equal(situacao("active",{status:"paid"}),"active");
assert.equal(situacao("trialing"),"trialing");
assert.equal(situacao("unpaid"),"unpaid");
assert.equal(situacao("past_due"),"past_due");

const {origemPainel,principal,anterior}=await import("../server/origem");
assert.equal(origemPainel(anterior,"production"),"https://prazzo.app.br");
assert.equal(origemPainel("https://www.prazzo.app.br/","production"),principal);
assert.equal(origemPainel(anterior,"preview"),anterior);
assert.equal(origemPainel("https://test.example","production"),"https://test.example");
process.env.AUTH_ORIGIN=anterior;
process.env.STRIPE_ORIGIN=anterior;
assert.equal(config()?.origin,principal);
assert.equal(new URL(params("id","teste@example.org",config()!.origin).success_url!).origin,principal);
