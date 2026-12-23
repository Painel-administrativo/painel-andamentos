import { baixarParte, receberPdf } from "./chat-pdf";
import { billingSchema } from "./servicos";
import { incluirOrcamentos } from "./orcamentos";
import { origemPainel } from "./origem";
import type { Express } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { currentActor } from "./tenant-context";
import { validarEntrega } from "./documento";

const numero = z.coerce.number().int().safe().positive();
const consulta = z
  .object({
    cliente: z.string().uuid().optional(),
    antes: numero.optional(),
    arquivo: numero.optional(),
    parte: z.coerce.number().int().min(0).max(49).optional(),
    urgencias: z.literal("1").optional(),
    resumo: z.literal("1").optional(),
  })
  .strict();
const enviar = z
  .object({
    envio: z.string().uuid(),
    texto: z.string().trim().max(5000),
    anexo: z
      .object({
        nome: z
          .string()
          .min(3)
          .max(180)
          .regex(/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+$/),
        base64: z.string().min(4).max(4194304),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((v) => !!v.texto || !!v.anexo);
const leitura = z.object({ lido: numero }).strict();

function formato(nome: string, b: Buffer) {
  const ext = nome.toLowerCase().split(".").pop();
  const comeca = (s: string, offset = 0) =>
    b.subarray(offset, offset + s.length).equals(Buffer.from(s, "latin1"));
  if (ext === "txt" && !b.includes(0)) return "text/plain";
  if (ext === "png" && comeca("\x89PNG\r\n\x1a\n")) return "image/png";
  if ((ext === "jpg" || ext === "jpeg") && comeca("\xff\xd8\xff"))
    return "image/jpeg";
  if (ext === "webp" && comeca("RIFF") && comeca("WEBP", 8))
    return "image/webp";
  if (ext === "gif" && (comeca("GIF89a") || comeca("GIF87a")))
    return "image/gif";
  if (
    ext === "mp3" &&
    (comeca("ID3") || (b[0] === 255 && (b[1] & 224) === 224))
  )
    return "audio/mpeg";
  if (ext === "wav" && comeca("RIFF") && comeca("WAVE", 8)) return "audio/wav";
  if ((ext === "ogg" || ext === "oga" || ext === "opus") && comeca("OggS"))
    return "audio/ogg";
  if (ext === "webm" && comeca("\x1a\x45\xdf\xa3")) return "audio/webm";
  if ((ext === "m4a" || ext === "mp4") && comeca("ftyp", 4)) return "audio/mp4";
}
export function validarMensagem(body: unknown) {
  const v = enviar.parse(body);
  const a = v.anexo;
  if (!a) return { ...v, nome: null, tipo: null, arquivo: null };
  const arquivo = Buffer.from(a.base64, "base64");
  if (
    !arquivo.length ||
    arquivo.length > 3145728 ||
    arquivo.toString("base64") !== a.base64
  )
    return null;
  let tipo = formato(a.nome, arquivo);
  if (
    /\.(pdf|docx)$/i.test(a.nome) &&
    validarEntrega({ id: v.envio, documento: a })
  )
    tipo = /\.pdf$/i.test(a.nome)
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return tipo
    ? { envio: v.envio, texto: v.texto, nome: a.nome, tipo, arquivo }
    : null;
}
export function registrarChat(app: Express, db: Pool, ambiente?: boolean) {
  app.all("/api/portal/chat", async (req, res) => {
    const ator = currentActor();
    if (!ator || ator.system || !["usuario", "admin"].includes(ator.role))
      return res.sendStatus(403);
    const admin = ator.role === "admin";
    // Só pedidos registrados pelo sistema recebem o destaque.
    const curadorias = `LEFT JOIN ${billingSchema(ambiente === true)}.painel_curadorias_gratis g
      ON g.mensagem=m.id AND g.cliente_id=m.cliente_id AND NOT m.administrador`;
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    try {
      const q = consulta.parse(req.query);
      if (!admin && q.cliente) return res.sendStatus(403);
      // Bloqueia também acesso direto a anexos, resumos e alertas de urgência.
      if (!admin) {
        const acesso = await db.query(
          `SELECT 1 FROM public.painel_usuarios u
           JOIN ${billingSchema(ambiente === true)}.painel_planos p ON p.cliente_id=u.id
           WHERE u.user_id=$1 AND u.papel='usuario' AND u.ativo
             AND NOT p.encerrada AND p.assinatura IS NOT NULL
             AND p.estado IN ('active','trialing') AND p.proxima>now() LIMIT 1`,
          [ator.uid],
        );
        if (!acesso.rows.length)
          return res.status(403).json({ message: "O atendimento exige uma assinatura vigente." });
      }
      if (q.urgencias) {
        if (Object.keys(q).length !== 1) return res.sendStatus(400);
        if (req.method === "GET" && admin) {
          const alertas = await db.query(
            `SELECT m.id::text AS alerta, m.texto, m.criado, u.id, u.nome, u.email, u.ativo
             FROM public.painel_chat m JOIN public.painel_usuarios u ON u.id=m.cliente_id
             WHERE m.urgente AND m.confirmado_em IS NULL ORDER BY m.criado`,
          );
          return res.json(alertas.rows);
        }
        if (
          req.method !== "POST" ||
          !process.env.AUTH_ORIGIN ||
          req.get("origin") !== origemPainel()
        )
          return res.sendStatus(403);
        if (admin) {
          const { confirmar } = z
            .object({ confirmar: numero })
            .strict()
            .parse(req.body);
          await db.query(
            "UPDATE public.painel_chat SET confirmado_em=now() WHERE id=$1 AND urgente AND confirmado_em IS NULL",
            [confirmar],
          );
          return res.json({ ok: true });
        }
        const v = z
          .object({
            envio: z.string().uuid(),
            motivo: z.enum(["Perdi um prazo", "Outra urgência"]),
            detalhes: z.string().trim().max(1500),
          })
          .strict()
          .parse(req.body);
        const texto =
          "URGENTE · " +
          v.motivo +
          "\nSolicito contato urgente do Cesar." +
          (v.detalhes ? "\n\n" + v.detalhes : "");
        // O próprio registro do chat é o alerta, inclusive após recarregar o painel.
        const r = await db.query(
          `INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto,urgente)
           SELECT id,false,$2,$3,true FROM public.painel_usuarios
           WHERE user_id=$1 AND papel='usuario' AND ativo
           ON CONFLICT DO NOTHING RETURNING id`,
          [ator.uid, v.envio, texto],
        );
        if (r.rows.length) return res.json({ ok: true });
        const anterior = await db.query(
          `SELECT m.envio FROM public.painel_chat m JOIN public.painel_usuarios u ON u.id=m.cliente_id
           WHERE u.user_id=$1 AND u.ativo AND u.papel='usuario' AND m.urgente
           AND (m.envio=$2 OR m.confirmado_em IS NULL) ORDER BY (m.envio=$2) DESC LIMIT 1`,
          [ator.uid, v.envio],
        );
        if (!anterior.rows.length) return res.sendStatus(403);
        return res.json({
          ok: true,
          existente: anterior.rows[0].envio !== v.envio,
        });
      }
      if (admin && req.method === "GET" && q.resumo) {
        const r = await db.query(
          `SELECT m.cliente_id,max(m.criado) AS ultima,
             count(*) FILTER (WHERE NOT m.administrador AND m.lido IS NULL)::int AS novas,
             count(g.mensagem) FILTER (WHERE m.lido IS NULL)::int AS curadorias
           FROM public.painel_chat m ${curadorias} GROUP BY m.cliente_id`,
        );
        return res.json(r.rows);
      }
      if (admin && !q.cliente) return res.sendStatus(400);
      // Somente o administrador escolhe a conversa. O cliente é identificado pela sessão.
      const cliente = (
        await db.query(
          `SELECT id FROM public.painel_usuarios WHERE papel='usuario' AND ${admin ? "id=$1" : "user_id=$1 AND ativo"}`,
          [admin ? q.cliente : ator.uid],
        )
      ).rows[0]?.id;
      if (!cliente) return res.sendStatus(403);
      if (req.method === "GET") {
        if (q.resumo) {
          const r = await db.query(
            "SELECT count(*)::int AS novas FROM public.painel_chat WHERE cliente_id=$1 AND administrador AND lido IS NULL",
            [cliente],
          );
          return res.json(r.rows);
        }
        if (q.arquivo) {
          if(q.parte!==undefined)return await baixarParte(db,res,cliente,q.arquivo,q.parte);
          const f = (
            await db.query(
              "SELECT nome,tipo,arquivo FROM public.painel_chat WHERE cliente_id=$1 AND id=$2 AND arquivo IS NOT NULL",
              [cliente, q.arquivo],
            )
          ).rows[0];
          if (!f) return res.sendStatus(404);
          res.attachment(f.nome);
          res.set("Content-Type", f.tipo);
          return res.send(f.arquivo);
        }
        const r = await db.query(
          `SELECT m.id::text AS id,administrador,urgente,confirmado_em,texto,
           g.vaga AS vaga_curadoria,g.numero AS processo_curadoria,coalesce(d.nome,m.nome) AS nome,
           CASE WHEN d.id IS NOT NULL THEN 'application/pdf' ELSE m.tipo END AS tipo,
           coalesce(d.tamanho,octet_length(m.arquivo)) AS bytes,m.criado,lido
           FROM public.painel_chat m ${curadorias} LEFT JOIN chat_pdf.documentos d ON d.mensagem=m.id AND d.cliente=m.cliente_id
           WHERE m.cliente_id=$1 AND ($2::bigint IS NULL OR m.id<$2) ORDER BY m.id DESC LIMIT 41`,
          [cliente, q.antes ?? null],
        );
        if (ambiente !== undefined)
          await incluirOrcamentos(db, cliente, ambiente, r.rows);
        return res.json({
          mensagens: r.rows.slice(0, 40).reverse(),
          mais: r.rows.length > 40,
        });
      }
      if (
        req.method !== "POST" ||
        !process.env.AUTH_ORIGIN ||
        req.get("origin") !== origemPainel()
      )
        return res.sendStatus(403);
      if (req.body?.lido !== undefined) {
        const { lido } = leitura.parse(req.body);
        await db.query(
          "UPDATE public.painel_chat SET lido=now() WHERE cliente_id=$1 AND administrador<>$2 AND id<=$3 AND lido IS NULL",
          [cliente, admin, lido],
        );
        return res.json({ ok: true });
      }
      if(req.body?.parte!==undefined)return await receberPdf(db,res,cliente,admin,req.body);
      const v = validarMensagem(req.body);
      if (!v)
        return res
          .status(400)
          .json({ error: "Arquivo inválido. Confira o formato e o tamanho." });
      await db.query(
        `INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto,nome,tipo,arquivo) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(cliente_id,administrador,envio) DO NOTHING`,
        [cliente, admin, v.envio, v.texto, v.nome, v.tipo, v.arquivo],
      );
      return res.json({ ok: true });
    } catch (e) {
      return res.status(e instanceof z.ZodError ? 400 : 503).json({
        error:
          e instanceof z.ZodError
            ? "Confira a mensagem e o anexo."
            : "Chat indisponível. Tente novamente.",
      });
    }
  });
}
