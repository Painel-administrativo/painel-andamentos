import { validarAnexo } from "./documento";
import type { Pool } from "pg";
import type Stripe from "stripe";
import { z } from "zod";
import {
  LIMITE_CARTEIRA,
  numeroPortal,
  tribunalPortal,
} from "../shared/portal";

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
      `UPDATE ${schema}.painel_pedidos SET estado=$4,anexo=CASE WHEN $4='cancelado' THEN NULL ELSE anexo END,anexo_nome=CASE WHEN $4='cancelado' THEN NULL ELSE anexo_nome END WHERE id::text=$1 AND pagamento=$2 AND valor=$3 AND estado='pendente'`,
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
  if (pi.payment_method_types?.includes("pix") && pi.status !== "processing") {
    const qr = pi.next_action?.pix_display_qr_code;
    const url = qr?.hosted_instructions_url;
    if (pi.status === "requires_action" && url && (!qr?.expires_at || qr.expires_at > Date.now()/1000))
      return { resultado: "pix", pixUrl: url };
    return { resultado: "pixIncompleto" };
  }
  if (pi.status === "requires_payment_method" && pi.last_payment_error) {
    return {
      repetir: podeRepetir(pi),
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
    await db.query(
      `SELECT * FROM ${schema}.painel_servicos WHERE removido_em IS NULL ORDER BY nome`,
    )
  ).rows;
  const pedidos = (
    await db.query(
      `SELECT o.id,o.estado,o.entregue,
 CASE WHEN o.estado IN ('pago','entregue') THEN o.anexo_nome END AS anexo_nome,
 CASE WHEN o.estado IN ('pago','entregue') THEN octet_length(o.anexo) END AS anexo_bytes,o.arquivo_nome,octet_length(o.arquivo) AS arquivo_bytes,(o.pagamento IS NOT NULL) AS vinculado,o.criado,o.valor,o.resposta,o.observacao,o.instrucoes,o.servico,p.numero,p.apelido,s.nome
 FROM ${schema}.painel_pedidos o JOIN public.processos p ON p.id=o.processo_id JOIN ${schema}.painel_servicos s ON s.id=o.servico
 WHERE o.cliente_id=$1 ORDER BY o.criado DESC`,
      [u],
    )
  ).rows;
  const plano = (
    await db.query(
      `SELECT id,estado,proxima,encerrada, (assinatura LIKE 'play:%') AS play,
 (assinatura IS NOT NULL AND proxima IS NOT NULL AND proxima>now() AND NOT encerrada AND estado IN ('active','trialing')) AS vigente
 FROM ${schema}.painel_planos WHERE cliente_id=$1 ORDER BY encerrada,criado DESC LIMIT 1`,
      [u],
    )
  ).rows[0];
  const processos = admin
    ? []
    : (
        await db.query(
          `SELECT p.id,p.numero,p.apelido,p.djen_pausado,e.tentativa,e.falhou,e.sucesso,
 (SELECT to_char(max(pub.data_disponibilizacao),'DD/MM/YYYY') FROM public.publicacoes pub WHERE pub.processo_id=p.id) AS ultima_publicacao FROM public.processos p LEFT JOIN public.painel_djen_estado e ON e.processo_id=p.id
 JOIN public.painel_usuarios u ON u.user_id=p.owner_uid WHERE u.id=$1 ORDER BY p.id DESC`,
          [u],
        )
      ).rows;
  return {
    servicos,
    pedidos,
    plano: plano?.encerrada ? undefined : plano,
    falhaFinal: plano?.estado === "cancelada_por_falha",
    processos,
  };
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
  if (body.acao === "cadastrar" || body.acao === "importar") {
    const itens = z
      .array(
        z.object({
          numero: z.string().max(80),
          apelido: z.string().trim().max(200).optional(),
        }),
      )
      .min(1)
      .max(LIMITE_CARTEIRA)
      .parse(body.acao === "importar" ? body.itens : [body]);
    const novos = new Map<
      string,
      { numero: string; tribunal: string; apelido: string | null }
    >();
    for (const item of itens) {
      const numero = numeroPortal(item.numero);
      const tribunal = numero && tribunalPortal(numero);
      if (!numero || !tribunal) throw Error("cnj");
      if (!novos.has(numero))
        novos.set(numero, { numero, tribunal, apelido: item.apelido || null });
    }
    // Serializa os dois tipos de cadastro para o mesmo titular, inclusive em abas simultâneas.
    const conn = await db.connect();
    try {
      await conn.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      const usuario = await conn.query(
        "SELECT id FROM public.painel_usuarios WHERE user_id=$1 AND ativo AND papel='usuario' FOR UPDATE",
        [uid],
      );
      if (!usuario.rows.length) throw Error("usuario");
      const existentes = await conn.query(
        "SELECT numero FROM public.processos WHERE owner_uid=$1",
        [uid],
      );
      for (const row of existentes.rows)
        novos.delete(row.numero.replace(/\D/g, ""));
      if (existentes.rows.length + novos.size > LIMITE_CARTEIRA)
        throw Error("limite");
      const r = await conn.query(
        `INSERT INTO public.processos(owner_uid,numero,tribunal,apelido,observacoes)
 SELECT $1,numero,tribunal,apelido,'' FROM jsonb_to_recordset($2::jsonb) AS dados(numero text,tribunal text,apelido text)
 ON CONFLICT(owner_uid,numero) DO NOTHING RETURNING id`,
        [uid, JSON.stringify(Array.from(novos.values()))],
      );
      await conn.query("COMMIT");
      return r;
    } catch (e) {
      await conn.query("ROLLBACK");
      throw e;
    } finally {
      conn.release();
    }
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
async function cartaoAssinatura(
  stripe: Stripe,
  assinatura: string,
  live: boolean,
) {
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
  return { metodo, customer: sub.customer };
}

function podeRepetir(pi: Stripe.PaymentIntent) {
  const erro = pi.last_payment_error;
  return (
    !!erro &&
    !["do_not_try_again", "confirm_card_data", "try_again_later"].includes(
      erro.advice_code ?? "",
    ) &&
    ![
      "lost_card",
      "stolen_card",
      "fraudulent",
      "pickup_card",
      "restricted_card",
      "revocation_of_authorization",
      "revocation_of_all_authorizations",
      "highest_risk_level",
    ].includes(erro.decline_code ?? "")
  );
}

export async function retomarPagamento(
  db: Pool,
  stripe: Stripe,
  cliente: string,
  assinatura: string,
  body: unknown,
  live: boolean,
) {
  const { id, valor, outro } = z
    .object({
      id: z.string().uuid(),
      valor: z.number().int().positive(),
      outro: z.boolean(),
    })
    .parse(body);
  const pedido = (
    await db.query(
      `SELECT o.pagamento FROM ${billingSchema(live)}.painel_pedidos o JOIN public.painel_usuarios u ON u.id=o.cliente_id JOIN public.processos p ON p.id=o.processo_id AND p.owner_uid=u.user_id
 WHERE o.cliente_id=$1 AND o.id=$2 AND o.valor=$3 AND o.estado='pendente' AND u.ativo`,
      [cliente, id, valor],
    )
  ).rows[0];
  if (!pedido?.pagamento) throw Error("pedido");
  const { customer, metodo } = await cartaoAssinatura(stripe, assinatura, live);
  const pi = await stripe.paymentIntents.retrieve(pedido.pagamento);
  if (
    pi.id !== pedido.pagamento ||
    pi.customer !== customer ||
    pi.metadata.pedido !== id ||
    pi.amount !== valor ||
    pi.currency !== "brl" ||
    pi.livemode !== live ||
    pi.payment_method_types?.includes("pix") ||
    pi.status !== "requires_payment_method" ||
    !pi.last_payment_error ||
    !pi.client_secret ||
    (!outro && !podeRepetir(pi))
  )
    throw Error("pagamento");
  return {
    secret: pi.client_secret,
    metodo: outro ? undefined : metodo,
    pedido: id,
  };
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
      observacao: z.string().max(1500).default(""),
      parcelas: z.literal(1).default(1),
      instrucoes: z.string().trim().max(2000).default(""),
      processo: z.coerce.number().int().positive(),
      servico: z.string().uuid(),
      valor: z.number().int().positive(),
    })
    .parse(body);
  const anexo =
    body.documento === undefined ? null : validarAnexo(b.id, body.documento);
  const { customer, metodo } = await cartaoAssinatura(stripe, assinatura, live);
  const order = (
    await db.query(
      `INSERT INTO ${schema}.painel_pedidos(id,cliente_id,processo_id,servico,valor,instrucoes,observacao,anexo_nome,anexo)
 SELECT $1,u.id,p.id,s.id,s.valor,$6,s.observacao,$8,$9 FROM public.painel_usuarios u JOIN public.processos p ON p.owner_uid=u.user_id
 JOIN ${schema}.painel_servicos s ON s.id=$4 AND s.valor=$5 AND s.removido_em IS NULL AND s.observacao=$7
 WHERE u.id=$2 AND u.ativo AND p.id=$3
 ON CONFLICT(cliente_id,processo_id,servico) WHERE entregue IS NULL AND estado<>'cancelado'
 DO UPDATE SET cliente_id=excluded.cliente_id
 WHERE NOT EXISTS(SELECT 1 FROM ${schema}.painel_orcamentos q WHERE q.pedido=painel_pedidos.id) AND painel_pedidos.anexo_nome IS NOT DISTINCT FROM excluded.anexo_nome
 AND painel_pedidos.anexo IS NOT DISTINCT FROM excluded.anexo
 RETURNING id,observacao,instrucoes,valor,estado,pagamento,criado`,
      [
        b.id,
        cliente,
        b.processo,
        b.servico,
        b.valor,
        b.instrucoes,
        b.observacao,
        anexo?.nome ?? null,
        anexo?.arquivo ?? null,
      ],
    )
  ).rows[0];
  if (
    !order ||
    order.observacao !== b.observacao ||
    order.instrucoes !== b.instrucoes ||
    order.valor !== b.valor ||
    order.estado !== "pendente"
  )
    throw Error("pedido");
  return iniciarPagamento(db, stripe, live, order, customer, metodo, body.pix === true);
}

export async function pagarOrcamento(
  db: Pool,
  stripe: Stripe,
  cliente: string,
  assinatura: string,
  id: string,
  live: boolean,
  pix = false,
) {
  const schema = billingSchema(live);
  const order = (
    await db.query(
      `SELECT p.id,p.valor,p.estado,p.pagamento,p.criado FROM ${schema}.painel_pedidos p JOIN ${schema}.painel_orcamentos q ON q.pedido=p.id AND q.cliente_id=p.cliente_id AND q.valor=p.valor WHERE p.id=$1 AND p.cliente_id=$2`,
      [id, cliente],
    )
  ).rows[0];
  if (!order || order.estado !== "pendente") throw Error("pedido");
  const { customer, metodo } = await cartaoAssinatura(stripe, assinatura, live);
  return iniciarPagamento(db, stripe, live, order, customer, metodo, pix);
}
async function iniciarPagamento(
  db: Pool,
  stripe: Stripe,
  live: boolean,
  order: { id: string; valor: number; pagamento: string | null; criado: Date },
  customer: string,
  metodo: string,
  pix: boolean,
) {
  const schema = billingSchema(live);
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
          customer,
          ...(pix ? {payment_method_types: ["pix"]} : {
            payment_method: metodo,
            payment_method_types: ["card"],
            statement_descriptor_suffix: "PRAZZO",
          }),
          metadata: { pedido: order.id },
          description: "PRAZZO • Serviço avulso",
        },
        { idempotencyKey: order.id },
      );
  if (
    pi.livemode !== live ||
    pi.currency !== "brl" ||
    !pi.payment_method_types.includes(pix ? "pix" : "card") ||
    pi.amount !== order.valor ||
    pi.metadata.pedido !== order.id ||
    pi.customer !== customer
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
  if (pix) return {pix:true, pedido:order.id, secret:pi.status === "requires_payment_method" ? pi.client_secret : undefined};
  return { secret: pi.client_secret, metodo, pedido: order.id };
}
