import { createHash } from "node:crypto";
import type { Pool } from "pg";
const product = "prazzo_mensal";
const api = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/br.app.prazzo.twa/purchases/";
const scope = "https://www.googleapis.com/auth/androidpublisher";
export const configured = () => !!(process.env.PLAY_WIF_AUDIENCE && process.env.PLAY_SERVICE_ACCOUNT);
async function call(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error("Play indisponível");
  return response;
}
// Credenciais temporárias via federação Vercel → Google Cloud. Nunca registrar tokens.
async function auth(oidc?: string) {
  const audience = process.env.PLAY_WIF_AUDIENCE;
  const email = process.env.PLAY_SERVICE_ACCOUNT;
  if (!oidc || !audience || !email) throw Error("Configuração incompleta");
  const sts = await call("https://sts.googleapis.com/v1/token", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      audience, grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
      subjectTokenType: "urn:ietf:params:oauth:token-type:jwt", subjectToken: oidc, scope: "https://www.googleapis.com/auth/cloud-platform"
    })
  });
  const identity = await sts.json();
  if (!identity.access_token) throw Error("Federação indisponível");
  const grant = await call("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + encodeURIComponent(email) + ":generateAccessToken", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + identity.access_token }, body: JSON.stringify({ scope: [scope], lifetime: "600s" }) });
  const { accessToken } = await grant.json();
  if (!accessToken) throw Error("Acesso indisponível");
  return { Authorization: "Bearer " + accessToken };
}
type Receipt = { subscriptionState: string; acknowledgementState: string; testPurchase?: unknown; linkedPurchaseToken?: string; lineItems?: { productId: string; expiryTime: string; offerDetails?: { basePlanId: string } }[] };
export function entitlement(r: Receipt, testAllowed: boolean) {
  const item = r.lineItems?.find(i => i.productId === product && i.offerDetails?.basePlanId === "mensal");
  if (!item || (r.testPurchase !== undefined && !testAllowed)) throw Error("Compra inválida");
  const until = Date.parse(item.expiryTime);
  const state = r.subscriptionState;
  const active = until > Date.now() && ["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_CANCELED", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"].includes(state);
  return { until, active, closed: state === "SUBSCRIPTION_STATE_EXPIRED" || state === "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED" };
}
const ref = (s: string) => "play:" + createHash("sha256").update(s).digest("hex");
export async function verifyPlay(db: Pool, client: string, raw: unknown, oidc?: string, existing = false) {
  if (typeof raw !== "string" || !/^[A-Za-z0-9._~:+/=-]{10,2048}$/.test(raw)) throw Error("Compra inválida");
  const token = encodeURIComponent(raw);
  const headers = await auth(oidc);
  const receipt: Receipt = await (await call(api + "subscriptionsv2/tokens/" + token, { headers })).json();
  const access = entitlement(receipt, process.env.PLAY_TEST_CUSTOMER_ID === client);
  const id = ref(raw);
  const conn = await db.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
    const { rows } = await conn.query("SELECT cliente_id,assinatura,encerrada FROM stripe_live.painel_planos WHERE assinatura=$1 OR (cliente_id=$2 AND NOT encerrada) FOR UPDATE", [id, client]);
    if (rows.some(r => r.cliente_id !== client || r.assinatura !== id || r.encerrada)) throw Error("Conflito de assinatura");
    if (!rows.length) {
      if (existing || !access.active) throw Error("Sem assinatura ativa");
      if (receipt.linkedPurchaseToken) {
        const prior = await conn.query("SELECT cliente_id FROM stripe_live.painel_planos WHERE assinatura=$1", [ref(receipt.linkedPurchaseToken)]);
        if (prior.rows[0]?.cliente_id !== client) throw Error("Compra vinculada");
      }
      await conn.query("INSERT INTO stripe_live.painel_planos(cliente_id,assinatura,sessao,estado) VALUES($1,$2,$3,'pendente')", [client, id, "play:" + raw]);
    }
    // Reserva o vínculo exclusivo antes de confirmar a compra na loja.
    if (access.active && receipt.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") {
      await call(api + "subscriptions/" + product + "/tokens/" + token + ":acknowledge", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}" });
    } else if (access.active && receipt.acknowledgementState !== "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED") throw Error("Compra sem confirmação");
    await conn.query("UPDATE stripe_live.painel_planos SET estado=$3,proxima=$4,encerrada=$5 WHERE cliente_id=$1 AND assinatura=$2 AND NOT encerrada", [client, id, access.active ? "active" : access.closed ? "expirada" : "past_due", Number.isFinite(access.until) ? new Date(access.until) : null, access.closed]);
    await conn.query("COMMIT");
    return access.active;
  } catch {
    await conn.query("ROLLBACK");
    throw Error("Não foi possível validar a assinatura");
  } finally { conn.release(); }
}
