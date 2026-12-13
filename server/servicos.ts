import type { Pool } from "pg";
import type Stripe from "stripe";
import { z } from "zod";
import { numeroPortal, tribunalPortal } from "../shared/portal";

export const billingSchema = (live: boolean) =>
  live ? "stripe_live" : "public";
export async function registrarPagamento(
  db: Pool,
  pi: Stripe.PaymentIntent,
  live = false,
) {
  const schema = billingSchema(live);
  if (pi.livemode !== live || pi.currency !== "brl" || !pi.metadata.pedido)
    return;
  const status =
    pi.status === "succeeded" && pi.amount_received === pi.amount
      ? "pago"
      : pi.status === "canceled"
        ? "cancelado"
        : null;
  if (status)
    await db.query(
      `UPDATE ${schema}.painel_pedidos SET estado=$4 WHERE id::text=$1 AND pagamento=$2 AND valor=$3 AND estado='pendente'`,
      [pi.metadata.pedido, pi.id, pi.amount, status],
    );
}
// Consulta somente o pagamento já vinculado ao pedido. Nunca cria nem confirma cobranças.
export async function consultarPagamento(
  db: Pool,
  stripe: Stripe,
  cliente: string,
  id: string,
  live: boolean,
) {
  const schema = billingSchema(live);
  const pedido = (
    await db.query(
      `SELECT estado,pagamento,valor FROM ${schema}.painel_pedidos WHERE cliente_id=$1 AND id=$2`,
      [cliente, z.string().uuid().parse(id)],
    )
  ).rows[0];
  if (!pedido) return;
  if (pedido.estado !== "pendente") return { resultado: pedido.estado };
  if (!pedido.pagamento) return { resultado: "aguardando" };
  const pi = await stripe.paymentIntents.retrieve(pedido.pagamento);
  if (
    pi.id !== pedido.pagamento ||
    pi.livemode !== live ||
    pi.currency !== "brl" ||
    pi.amount !== pedido.valor ||
    pi.metadata.pedido !== id
  )
    throw Error("pagamento");
  if (pi.status === "succeeded" || pi.status === "canceled") {
    if (pi.status === "succeeded" && pi.amount_received !== pedido.valor)
      throw Error("pagamento");
    await registrarPagamento(db, pi, live);
    return { resultado: pi.status === "succeeded" ? "pago" : "cancelado" };
  }
  if (pi.status === "requires_payment_method" && pi.last_payment_error) {
    return {
      resultado:
        pi.last_payment_error.code === "card_declined" ? "recusado" : "falhou",
    };
  }
  return {
    resultado:
      pi.status === "processing"
        ? "processando"
        : pi.status === "requires_action"
          ? "autenticacao"
          : "aguardando",
  };
}
export async function painel(
  db: Pool,
  u: string,
  admin: boolean,
  live = false,
) {
  const schema = billingSchema(live);
  const servicos = (
    await db.query(`SELECT * FROM ${schema}.painel_servicos ORDER BY nome`)
  ).rows;
  const pedidos = (
    await db.query(
      `SELECT o.id,o.estado,(o.pagamento IS NOT NULL) AS vinculado,o.criado,o.valor,o.resposta,o.instrucoes,o.servico,p.numero,p.apelido,s.nome
 FROM ${schema}.painel_pedidos o JOIN public.processos p ON p.id=o.processo_id JOIN ${schema}.painel_servicos s ON s.id=o.servico
 WHERE o.cliente_id=$1 ORDER BY o.criado DESC`,
      [u],
    )
  ).rows;
  const plano = (
    await db.query(
      `SELECT id,estado,proxima FROM ${schema}.painel_planos WHERE cliente_id=$1 AND NOT encerrada`,
      [u],
    )
  ).rows[0];
  const processos = admin
    ? []
    : (
        await db.query(
          `SELECT p.id,p.numero,p.apelido,p.djen_pausado FROM public.processos p
 JOIN public.painel_usuarios u ON u.user_id=p.owner_uid WHERE u.id=$1 ORDER BY p.id DESC`,
          [u],
        )
      ).rows;
  return { servicos, pedidos, plano, processos };
}
export async function gerenciar(db: Pool, uid: string, body: any) {
  if (body.acao === "editar")
    return db.query(
      "UPDATE public.processos SET apelido=$3 WHERE owner_uid=$1 AND id=$2 RETURNING id",
      [
        uid,
        z.coerce.number().int().positive().parse(body.processo),
        z.string().trim().max(200).parse(body.apelido) || null,
      ],
    );
  if (body.acao === "cadastrar") {
    const n = numeroPortal(z.string().max(80).parse(body.numero)),
      t = n && tribunalPortal(n);
    if (!t) throw Error("cnj");
    return db.query(
      `INSERT INTO public.processos(owner_uid,numero,tribunal,apelido,observacoes) VALUES($1,$2,$3,$4,'')
   ON CONFLICT(owner_uid,numero) DO NOTHING RETURNING id`,
      [uid, n, t, z.string().trim().max(200).parse(body.apelido) || null],
    );
  }
  return db.query(
    "UPDATE public.processos SET djen_pausado=$3 WHERE owner_uid=$1 AND id=$2 RETURNING id",
    [
      uid,
      z.coerce.number().int().positive().parse(body.processo),
      z.boolean().parse(body.pausa),
    ],
  );
}
export async function prepararPedido(
  db: Pool,
  stripe: Stripe,
  cliente: string,
  assinatura: string,
  body: any,
  live = false,
) {
  const schema = billingSchema(live);
  const b = z
    .object({
      id: z.string().uuid(),
      instrucoes: z.string().trim().max(2000).default(""),
      processo: z.coerce.number().int().positive(),
      servico: z.string().uuid(),
      valor: z.number().int().positive(),
    })
    .parse(body);
  const sub = await stripe.subscriptions.retrieve(assinatura);
  let metodo = sub.default_payment_method;
  if (!metodo && typeof sub.customer === "string") {
    const customer = await stripe.customers.retrieve(sub.customer);
    if (!customer.deleted)
      metodo = customer.invoice_settings.default_payment_method;
  }
  if (
    sub.livemode !== live ||
    !["active", "trialing"].includes(sub.status) ||
    typeof metodo !== "string" ||
    typeof sub.customer !== "string"
  )
    throw Error("cartao");
  const order = (
    await db.query(
      `INSERT INTO ${schema}.painel_pedidos(id,cliente_id,processo_id,servico,valor,instrucoes)
 SELECT $1,u.id,p.id,s.id,s.valor,$6 FROM public.painel_usuarios u JOIN public.processos p ON p.owner_uid=u.user_id
 JOIN ${schema}.painel_servicos s ON s.id=$4 AND s.valor=$5
 WHERE u.id=$2 AND u.ativo AND p.id=$3
 ON CONFLICT(cliente_id,processo_id,servico) WHERE entregue IS NULL AND estado<>'cancelado'
 DO UPDATE SET cliente_id=excluded.cliente_id RETURNING *`,
      [b.id, cliente, b.processo, b.servico, b.valor, b.instrucoes],
    )
  ).rows[0];
  if (
    !order ||
    order.instrucoes !== b.instrucoes ||
    order.valor !== b.valor ||
    order.estado !== "pendente"
  )
    throw Error("pedido");
  if (
    !order.pagamento &&
    Date.now() - new Date(order.criado).getTime() > 23 * 3600000
  )
    throw Error("revisar");
  const pi = order.pagamento
    ? await stripe.paymentIntents.retrieve(order.pagamento)
    : await stripe.paymentIntents.create(
        {
          amount: order.valor,
          currency: "brl",
          customer: sub.customer,
          payment_method: metodo,
          payment_method_types: ["card"],
          metadata: { pedido: order.id },
          description: "PRAZZO • Serviço avulso",
        },
        { idempotencyKey: order.id },
      );
  if (
    pi.livemode !== live ||
    pi.currency !== "brl" ||
    pi.amount !== order.valor ||
    pi.metadata.pedido !== order.id ||
    pi.customer !== sub.customer
  )
    throw Error("pagamento");
  await db.query(
    `UPDATE ${schema}.painel_pedidos SET pagamento=$2 WHERE id=$1 AND (pagamento IS NULL OR pagamento=$2)`,
    [order.id, pi.id],
  );
  await registrarPagamento(db, pi, live);
  if (pi.status === "succeeded" || pi.status === "processing")
    return { aguarde: true, pedido: order.id };
  if (!pi.client_secret || pi.status === "canceled") throw Error("pagamento");
  return { secret: pi.client_secret, metodo, pedido: order.id };
}
