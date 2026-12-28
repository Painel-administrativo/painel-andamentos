import { configured,verifyPlay } from "./play-billing";
import { negociar, Conflito } from "./orcamentos";
import { origemPainel } from "./origem";
import { anexarPedido, documentoPedido, entregar } from "./entrega";
import { atualizarCliente, type GravarDjen } from "./djen-cliente";
import {
  painel,
  billingSchema,
  gerenciar,
  prepararPedido,
  pagarOrcamento,
  retomarPagamento,
  registrarPagamento,
  consultarPagamento,
} from "./servicos";
import { z } from "zod";
import Stripe from "stripe";
import type { Express, Request, Response } from "express";
import type { Pool } from "pg";
import { currentActor } from "./tenant-context";

export function config() {
  const mode = process.env.STRIPE_MODE ?? "test";
  if (mode !== "live" && mode !== "test") return;
  const live = mode === "live";
  const {
    STRIPE_PUBLIC_KEY: publishable,
    STRIPE_SECRET_KEY: key,
    STRIPE_WEBHOOK_SECRET: secret,
    STRIPE_ORIGIN: stripeOrigin,
  } = process.env;
  const origin = stripeOrigin && origemPainel(stripeOrigin);
  if (
    (live &&
      (process.env.VERCEL_ENV !== "production" || origin !== origemPainel())) ||
    !publishable?.startsWith(`pk_${mode}_`) ||
    (!key?.startsWith(`sk_${mode}_`) && !key?.startsWith(`rk_${mode}_`)) ||
    !secret?.startsWith("whsec_") ||
    !origin?.startsWith("https://")
  )
    return;
  try {
    if (new URL(origin).origin === origin)
      return {
        publishable,
        live,
        stripe: new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 }),
        secret,
        origin,
      };
  } catch {}
}
export function params(
  id: string,
  email: string,
  origin: string,
  primeira = true,
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "subscription",
    customer_email: email,
    payment_method_types: ["card"],
    payment_method_collection: "always",
    success_url: origin + "/?stripe=sucesso",
    cancel_url: origin + "/?stripe=voltar",
    metadata: { adesao: id },
    subscription_data: {
      trial_period_days: primeira ? 30 : undefined,
      metadata: { adesao: id },
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: 4999,
          recurring: { interval: "month" },
          product_data: {
            name: "PRAZZO • Plano mensal • Até 500 processos",
          },
        },
      },
    ],
  };
}
export function estadoAssinatura(s: Stripe.Subscription) {
  if (
    s.status === "incomplete_expired" ||
    (s.status === "canceled" &&
      s.cancellation_details?.reason === "payment_failed")
  )
    return "cancelada_por_falha";
  if (s.status !== "active") return s.status;
  const f = s.latest_invoice;
  if (!f || typeof f === "string") return "confirmando";
  if (f.status === "paid") return "active";
  return f.attempted || f.status === "uncollectible"
    ? "past_due"
    : "confirmando";
}
async function conferir(
  db: Pool,
  c: NonNullable<ReturnType<typeof config>>,
  id: string,
) {
  const sub = await c.stripe.subscriptions.retrieve(id, {
    expand: ["latest_invoice"],
  });
  await sync(db, sub, c.live);
  return sub;
}
// Reconciliar em lotes antes da coleta, inclusive se um webhook atrasar.
export async function verificarRenovacoes(db: Pool, apos: string, oidc?:string) {
  const c = config();
  if (!c) throw Error("Stripe indisponível");
  const planos = (
    await db.query(
      `SELECT id,cliente_id,assinatura,sessao FROM ${billingSchema(c.live)}.painel_planos
 WHERE NOT encerrada AND assinatura IS NOT NULL AND id>$1
 AND (assinatura LIKE 'play:%' OR proxima IS NULL OR proxima<=now() OR estado NOT IN ('active','trialing'))
 ORDER BY id LIMIT 5`,
      [apos],
    )
  ).rows;
  const resultados = await Promise.allSettled(
    planos.map(async (p) => {
      if(c.live && p.assinatura.startsWith("play:"))return verifyPlay(db,p.cliente_id,p.sessao.slice(5),oidc,true);
      return conferir(db,c,p.assinatura);
    }),
  );
  return {
    cursor: planos.length === 5 ? planos.at(-1).id : null,
    falhas: resultados.filter((r) => r.status === "rejected").length,
  };
}
async function sync(db: Pool, s: Stripe.Subscription, live: boolean) {
  const schema = billingSchema(live);
  if (s.livemode !== live || !s.metadata.adesao) return;
  const ended = ["canceled", "incomplete_expired"].includes(s.status);
  await db.query(
    `UPDATE ${schema}.painel_planos SET assinatura=$2,estado=$3,proxima=to_timestamp($4),encerrada=$5
 WHERE id::text=$1 AND NOT encerrada AND (assinatura IS NULL OR assinatura=$2)`,
    [
      s.metadata.adesao,
      s.id,
      estadoAssinatura(s),
      ended ? null : s.items.data[0].current_period_end,
      ended,
    ],
  );
}
export function webhookStripe(app: Express, db: Pool) {
  app.post("/api/stripe/webhook", async (req, res) => {
    const c = config();
    if (!c) return res.sendStatus(503);
    let event: Stripe.Event;
    try {
      event = c.stripe.webhooks.constructEvent(
        (req as any).rawBody,
        req.get("stripe-signature") || "",
        c.secret,
      );
    } catch {
      return res.sendStatus(400);
    }
    const schema = billingSchema(c.live);
    if (event.livemode !== c.live) return res.sendStatus(400);
    try {
      if (
        event.type === "payment_intent.succeeded" ||
        event.type === "payment_intent.canceled"
      ) {
        await registrarPagamento(db, event.data.object, c.live);
      } else if (event.type === "checkout.session.expired") {
        const s = event.data.object;
        await db.query(
          `UPDATE ${schema}.painel_planos SET estado='expirada',encerrada=true WHERE id::text=$1 AND sessao=$2 AND assinatura IS NULL`,
          [s.metadata?.adesao, s.id],
        );
      } else if (
        [
          "customer.subscription.created",
          "customer.subscription.updated",
          "customer.subscription.deleted",
        ].includes(event.type)
      ) {
        const obj = event.data.object as Stripe.Subscription;
        if (obj.metadata?.adesao) await conferir(db, c, obj.id);
      } else if (
        event.type === "invoice.payment_failed" ||
        event.type === "invoice.paid" ||
        event.type === "invoice.payment_action_required"
      ) {
        const f = event.data.object;
        const sub =
          f.parent?.subscription_details?.subscription ??
          (f as { subscription?: string }).subscription;
        if (sub) await conferir(db, c, typeof sub === "string" ? sub : sub.id);
      }
      res.sendStatus(200);
    } catch {
      res.sendStatus(503);
    }
  });
}
export function registrarStripe(app: Express, db: Pool, gravar: GravarDjen) {
  async function handle(req: Request, res: Response) {
    const a = currentActor(),
      c = config();
    if (!a || a.system) return res.sendStatus(403);

    if (!c && process.env.STRIPE_MODE && process.env.STRIPE_MODE !== "test")
      return res.sendStatus(503);
    const schema = billingSchema(c?.live === true);
    if (
      req.method === "POST" &&
      (req.body?.live ?? false) !== (c?.live === true)
    )
      return res.status(409).json({
        error: "O ambiente mudou. Recarregue a página antes de continuar.",
      });
    const admin = a.role === "admin";
    try {
      if (
        c?.live &&
        !(
          await db.query(
            "SELECT to_regclass('stripe_live.ativado') IS NOT NULL AS pronto",
          )
        ).rows[0].pronto
      )
        return res.sendStatus(503);
      if (admin && !req.query.cliente && req.method === "GET") {
        if (
          !(
            await db.query(
              `SELECT to_regclass('${schema}.painel_servicos') IS NOT NULL AS pronta`,
            )
          ).rows[0].pronta
        )
          return res.json({ ativo: false });
        const servicos = (
          await db.query(
            `SELECT * FROM ${schema}.painel_servicos WHERE removido_em IS NULL ORDER BY nome`,
          )
        ).rows;
        const fila = (
          await db.query(
            `SELECT cliente_id,count(*)::int total FROM ${schema}.painel_pedidos WHERE estado='pago' GROUP BY cliente_id`,
          )
        ).rows;
        return res.json({
          ativo: true,
          live: c?.live === true,
          servicos,
          fila,
        });
      }
      if (
        admin &&
        req.method === "POST" &&
        ["catalogo", "remover-servico"].includes(req.body?.acao) &&
        req.get("origin") === origemPainel()
      ) {
        if (req.body.acao === "remover-servico") {
          const id = z.string().uuid().parse(req.body.id);
          const r = await db.query(
            `UPDATE ${schema}.painel_servicos SET removido_em=now(),valor=NULL,negociar=false
             WHERE id=$1 AND removido_em IS NULL`,
            [id],
          );
          return res.status(r.rowCount ? 200 : 409).json({ ok: !!r.rowCount });
        }
        const nome = z.string().trim().min(2).max(100).parse(req.body.nome);
        const valor = z
          .number()
          .int()
          .min(100)
          .max(99999999)
          .nullable()
          .parse(req.body.valor);
        const regras = z
          .object({
            observacao: z.string().trim().max(1500),
            id: z.string().uuid().optional(),
          })
          .parse(req.body);
        const combinar = z.boolean().default(false).parse(req.body.negociar);
        if (combinar && valor !== null) return res.sendStatus(400);
        const args = [nome, valor, regras.observacao, combinar];
        const saved = regras.id
          ? await db.query(
              `UPDATE ${schema}.painel_servicos SET valor=$2,observacao=$3,negociar=$4 WHERE nome=$1 AND id=$5 AND removido_em IS NULL RETURNING id`,
              [...args, regras.id],
            )
          : await db.query(
              `INSERT INTO ${schema}.painel_servicos(nome,valor,observacao,negociar) VALUES($1,$2,$3,$4) ON CONFLICT(nome) DO UPDATE
               SET removido_em=NULL,negociar=excluded.negociar,valor=excluded.valor,observacao=excluded.observacao
               WHERE painel_servicos.removido_em IS NOT NULL RETURNING id`,
              args,
            );
        if (!saved.rows.length)
          return res
            .status(409)
            .json({ message: "Confira o nome ou atualize o catálogo." });
        return res.json({ ok: true });
      }
      if (!c)
        return req.method === "GET"
          ? res.json({ ativo: false })
          : res.sendStatus(503);
      const u = (
        await db.query(
          `SELECT id,email FROM public.painel_usuarios WHERE papel='usuario' AND ${admin ? "id=$1" : "user_id=$1 AND ativo"}`,
          [admin ? req.query.cliente : a.uid],
        )
      ).rows[0];
      if (!u) return res.sendStatus(403);
      if (req.method === "GET") {
        if (req.query.documento !== undefined) {
          const doc = await documentoPedido(
            db,
            c.live,
            u.id,
            req.query.documento,
            req.query.origem === "cliente",
          );
          if (!doc) return res.sendStatus(404);
          res.set("Cache-Control", "private, no-store");
          res.set("X-Content-Type-Options", "nosniff");
          res.attachment(doc.arquivo_nome);
          return res.send(doc.arquivo);
        }
        if ((req.query.processo && !admin) || (admin && req.query.pedido)) {
          const page = z.coerce
            .number()
            .int()
            .min(1)
            .max(1000000)
            .parse(req.query.pagina || 1);
          const items = (
            await db.query(
              `SELECT pub.id,pub.texto,pub.nome_orgao,to_char(pub.data_disponibilizacao,'DD/MM/YYYY') AS data
      FROM public.publicacoes pub JOIN public.processos p ON p.id=pub.processo_id
      WHERE ${admin ? `EXISTS(SELECT 1 FROM ${schema}.painel_pedidos o WHERE o.id=$1 AND o.cliente_id=$2 AND o.processo_id=p.id AND o.estado='pago')` : "p.id=$1 AND p.owner_uid=$2"} ORDER BY pub.data_disponibilizacao DESC,pub.id DESC LIMIT 11 OFFSET $3`,
              [
                admin ? req.query.pedido : req.query.processo,
                admin ? u.id : a.uid,
                10 * (page - 1),
              ],
            )
          ).rows;
          return res.json({
            itens: items.slice(0, 10),
            mais: items.length > 10,
          });
        }
        const primeira = !(
          await db.query(
            `SELECT 1 FROM ${schema}.painel_planos WHERE cliente_id=$1 AND assinatura IS NOT NULL LIMIT 1`,
            [u.id],
          )
        ).rowCount;
        return res.json({
          ativo: true,
          live: c.live,
          primeira,
          playDisponivel: !admin && c.live && configured() && !!req.get("x-vercel-oidc-token"),
          ...(await painel(db, u.id, admin, c.live)),
          curadoriasUsadas: (await db.query(
            `SELECT numero FROM ${schema}.painel_curadorias_gratis WHERE cliente_id=$1 ORDER BY vaga`,[u.id]
          )).rows.map(r=>r.numero),
        });
      }
      if (req.get("origin") !== c.origin) return res.sendStatus(403);
      const { acao, id } = req.body;
      if(acao==="play-verificar"){
        if(admin||!c.live||!configured())return res.sendStatus(403);
        try {
          const ativo=await verifyPlay(db,u.id,req.body.token,req.get("x-vercel-oidc-token"));
          return res.json({ativo});
        }catch{
          return res.status(409).json({error:"Não foi possível vincular a compra. Verifique a conta e restaure a assinatura."});
        }
      }
      if (["comprar","aceitar"].includes(acao) && req.body.pix !== undefined &&
          (typeof req.body.pix !== "boolean" || (req.body.pix && process.env.VITE_PIX_AVULSO === "false")))
        return res.status(400).json({error:"Forma de pagamento indisponível. Atualize a página."});
      if (admin && acao === "propor")
        return res.json(await negociar(db, u.id, true, c.live, req.body));
      if (!admin && acao === "atualizar-djen") {
        const ok = await db.query(
          `SELECT 1 FROM ${schema}.painel_planos WHERE cliente_id=$1 AND NOT encerrada AND assinatura IS NOT NULL AND proxima>now() AND estado IN ('active','trialing')`,
          [u.id],
        );
        if (!ok.rowCount) return res.json({ estado: "bloqueado" });
        return res.json(
          await atualizarCliente(
            db,
            a.uid,
            z.coerce.number().int().safe().positive().parse(req.body.processo),
            gravar,
            undefined,
            req.body.historico === true,
          ),
        );
      }
      if (acao === "consultar-pagamento") {
        const resultado = await consultarPagamento(
          db,
          c.stripe,
          u.id,
          id,
          c.live,
        );
        if (!resultado) return res.sendStatus(404);
        return res.json(resultado);
      }
      if (!admin && acao === "cancelar-pedido") {
        const o = (
          await db.query(
            `SELECT pagamento FROM ${schema}.painel_pedidos WHERE cliente_id=$1 AND id=$2 AND estado='pendente'`,
            [u.id, id],
          )
        ).rows[0];
        if (!o?.pagamento) return res.sendStatus(409);
        const pi = await c.stripe.paymentIntents.retrieve(o.pagamento);
        if (pi.status === "succeeded" || pi.status === "canceled")
          await registrarPagamento(db, pi, c.live);
        else
          await registrarPagamento(
            db,
            await c.stripe.paymentIntents.cancel(pi.id),
            c.live,
          );
        return res.json({ ok: true });
      }
      if (!admin && acao === "anexar-pedido") {
        const salvo = await anexarPedido(
          db,
          c.live,
          u.id,
          id,
          req.body.documento,
        );
        if (!salvo)
          return res.status(409).json({
            error:
              "O pedido já tem um anexo ou não está aguardando entrega. Atualize a lista.",
          });
        return res.json({ ok: true });
      }
      if (admin && acao === "entregar") {
        const status = await entregar(db, c.live, u.id, req.body);
        if (status === 400)
          return res.status(400).json({
            error:
              "Informe uma mensagem ou selecione um arquivo Word (.docx) ou PDF válido de até 3 MB.",
          });
        if (status === 409)
          return res.status(409).json({
            error:
              "Pedido indisponível para entrega. Atualize a lista e confira se já foi entregue.",
          });
        return res.json({ ok: true });
      }
      if (
        !admin &&
        [
          "cadastrar",
          "importar",
          "editar",
          "pausar",
          "comprar",
          "retomar-pagamento",
          "orcamento",
          "aceitar",
        ].includes(acao)
      ) {
        const ativo = (
          await db.query(
            `SELECT assinatura FROM ${schema}.painel_planos WHERE cliente_id=$1 AND NOT encerrada AND proxima>now() AND estado IN ('active','trialing')`,
            [u.id],
          )
        ).rows[0];
        if (!ativo)
          return res
            .status(403)
            .json({ error: "Ative a assinatura para continuar." });
        if (ativo.assinatura?.startsWith("play:") && ["comprar","aceitar","retomar-pagamento"].includes(acao))
          return res.status(409).json({error:"Este plano não possui cartão da Stripe vinculado."});
        if (acao === "orcamento")
          return res.json(await negociar(db, u.id, false, c.live, req.body));
        if (acao === "aceitar") {
          const { pedido } = await negociar(db, u.id, false, c.live, req.body);
          return res.json({
            ...(await pagarOrcamento(
              db,
              c.stripe,
              u.id,
              ativo.assinatura,
              pedido,
              c.live,
              req.body.pix === true,
            )),
            publica: c.publishable,
          });
        }
        if (acao === "retomar-pagamento") {
          const pedido = await retomarPagamento(
            db,
            c.stripe,
            u.id,
            ativo.assinatura,
            req.body,
            c.live,
          );
          return res.json({ ...pedido, publica: c.publishable });
        }
        if (acao === "comprar") {
          const pedido = await prepararPedido(
            db,
            c.stripe,
            u.id,
            ativo.assinatura,
            req.body,
            c.live,
          );
          return res.json({ ...pedido, publica: c.publishable });
        }
        const r = await gerenciar(db, a.uid, req.body);
        if (acao === "importar")
          return res.json({ ok: true, inseridos: r.rows.length });
        if (!r.rowCount)
          return res
            .status(409)
            .json({ error: "Processo já cadastrado ou indisponível." });
        return res.json({ ok: true });
      }
      if (acao === "assinar" && !admin) {
        const row = (
          await db.query(
            `INSERT INTO ${schema}.painel_planos(cliente_id) VALUES($1)
      ON CONFLICT(cliente_id) WHERE NOT encerrada DO UPDATE SET cliente_id=excluded.cliente_id RETURNING *`,
            [u.id],
          )
        ).rows[0];
        const primeira = !(
          await db.query(
            `SELECT 1 FROM ${schema}.painel_planos WHERE cliente_id=$1 AND assinatura IS NOT NULL LIMIT 1`,
            [u.id],
          )
        ).rowCount;
        if (primeira !== req.body.primeira) return res.sendStatus(409);
        if (!row || row.assinatura) return res.sendStatus(409);
        const session = row.sessao
          ? await c.stripe.checkout.sessions.retrieve(row.sessao)
          : await c.stripe.checkout.sessions.create(
              params(row.id, u.email, c.origin, primeira),
              { idempotencyKey: row.id },
            );
        if (session.livemode !== c.live) return res.sendStatus(409);
        await db.query(
          `UPDATE ${schema}.painel_planos SET sessao=$2 WHERE id=$1`,
          [row.id, session.id],
        );
        if (session.status === "expired")
          await db.query(
            `UPDATE ${schema}.painel_planos SET encerrada=true,estado='expirada' WHERE id=$1 AND assinatura IS NULL`,
            [row.id],
          );
        if (!session.url)
          return res
            .status(409)
            .json({ error: "Atualize o painel para conferir a adesão." });
        return res.json({ url: session.url });
      }
      const row = (
        await db.query(
          `SELECT * FROM ${schema}.painel_planos WHERE cliente_id=$1 AND id=$2 AND NOT encerrada`,
          [u.id, id],
        )
      ).rows[0];
      if (!row) return res.sendStatus(404);
      if (row.assinatura?.startsWith("play:")) return res.status(409).json({error:"Gerencie a assinatura pelo Google Play."});
      if (
        !admin &&
        row.assinatura &&
        (acao === "verificar-plano" || acao === "regularizar")
      ) {
        const sub = await conferir(db, c, row.assinatura);
        if (sub.metadata.adesao !== row.id || sub.livemode !== c.live)
          return res.sendStatus(409);
        const f = sub.latest_invoice;
        if (
          acao === "regularizar" &&
          f &&
          typeof f !== "string" &&
          f.status === "open" &&
          f.hosted_invoice_url &&
          estadoAssinatura(sub) !== "trialing"
        )
          return res.json({ url: f.hosted_invoice_url });
        return res.json({
          aviso:
            estadoAssinatura(sub) === "active"
              ? "Pagamento confirmado."
              : acao === "verificar-plano"
                ? "Pagamento ainda não confirmado."
                : "Não há fatura aberta para pagamento neste momento. Se a pendência continuar, entre em contato com o atendimento.",
        });
      }
      if (acao === "cancelar") {
        if (row.assinatura)
          await sync(
            db,
            await c.stripe.subscriptions.cancel(row.assinatura),
            c.live,
          );
        else if (row.sessao) {
          await c.stripe.checkout.sessions.expire(row.sessao);
          await db.query(
            `UPDATE ${schema}.painel_planos SET encerrada=true,estado='expirada' WHERE id=$1 AND assinatura IS NULL`,
            [id],
          );
        } else return res.sendStatus(409);
        return res.json({ ok: true });
      }
      if (acao === "faturas" && row.assinatura) {
        const invoices = await c.stripe.invoices.list({
          subscription: row.assinatura,
          limit: 12,
        });
        return res.json({
          faturas: invoices.data.map((i) => ({
            data: i.created,
            valor: i.total,
            status: i.status,
          })),
        });
      }
      res.sendStatus(400);
    } catch (e) {
      if (e instanceof Conflito)
        return res.status(409).json({ error: e.message });
      if (
        e instanceof z.ZodError &&
        ["propor", "aceitar", "orcamento"].includes(req.body?.acao)
      )
        return res
          .status(400)
          .json({ error: "Confira os dados do orçamento." });
      if (e instanceof Error && e.message === "anexo")
        return res.status(400).json({
          error:
            "Documento inválido. Escolha um arquivo Word (.docx) ou PDF de até 3 MB.",
        });
      if (e instanceof Error && e.message === "limite")
        return res.status(409).json({
          error:
            "Limite de 500 processos por advogado, incluindo pausados. Nenhum processo foi incluído. Revise a seleção.",
        });
      if (e instanceof Error && e.message === "usuario")
        return res.sendStatus(403);
      if (e instanceof z.ZodError && req.body?.acao === "importar")
        return res.status(400).json({
          error:
            "Envie de 1 a 500 processos com números CNJ válidos e apelidos de até 200 caracteres.",
        });
      if (
        e instanceof z.ZodError ||
        (e instanceof Error && e.message === "cnj")
      )
        return res
          .status(400)
          .json({ error: "Verifique os dados e o tribunal do número CNJ." });
      if (
        e instanceof Error &&
        ["cartao", "pedido", "revisar", "pagamento"].includes(e.message)
      )
        return res.status(409).json({
          error:
            "Confira o cartão, o preço e os pedidos em andamento antes de prosseguir.",
        });
      res.status(503).json({
        error:
          "Stripe indisponível. Atualize o painel e confira a configuração da Stripe.",
      });
    }
  }
  app.get("/api/portal/stripe", handle);
  app.post("/api/portal/stripe", handle);
}
