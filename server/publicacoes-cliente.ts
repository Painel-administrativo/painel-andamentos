import {origemPainel} from "./origem";
import type { Express } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { currentActor } from "./tenant-context";
import { ajustarPrazo, ajustePrazoSchema } from "./prazo-manual-routes";
import { janelaDjen } from "./djen-cliente";

const id = z.coerce.number().int().safe().positive();
const filtro = z
  .object({
    processo: id.optional(),
    pagina: id.max(100000).default(1),
    busca: z.string().trim().max(120).default(""),
    naoLidas: z.enum(["0", "1"]).default("0"),
  })
  .strict();
const alteracao = z.discriminatedUnion("acao", [
  z
    .object({ acao: z.enum(["lido", "informado"]), id, marcar: z.boolean() })
    .strict(),
  z
    .object({
      acao: z.literal("prazo"),
      id,
      dias: z.number().int().min(1).max(365).nullable(),
      tipo: z.enum(["uteis", "corridos"]),
    })
    .strict(),
  z
    .object({ acao: z.literal("manual"), id, ajuste: ajustePrazoSchema })
    .strict(),
]);
export async function semana(db: Pool, uid: string, query: unknown) {
  const f = filtro.parse(query);
  const { inicio, fim } = janelaDjen(6);
  const linhas = await db.query(
    `SELECT p.id,p.processo_id,p.tipo_comunicacao,p.tipo_documento,p.nome_orgao,p.nome_classe,p.texto,
 p.raw_json->>'siglaTribunal' AS sigla,pr.numero,pr.apelido,p.lido_em,p.informado_em,p.prazo_dias,p.prazo_tipo,
 to_char(p.data_disponibilizacao,'YYYY-MM-DD') AS data,to_char(p.prazo_manual,'YYYY-MM-DD') AS prazo_manual,p.prazo_manual_versao
 FROM public.publicacoes p JOIN public.processos pr ON p.processo_id=pr.id
 WHERE pr.owner_uid=$1 AND (($2::bigint IS NULL AND p.data_disponibilizacao BETWEEN $3::date AND $4::date) OR pr.id=$2)
 AND (NOT $5 OR p.lido_em IS NULL)
 AND ($6='' OR strpos(lower(coalesce(pr.apelido,'')),lower($6))>0 OR ($7<>'' AND strpos(pr.numero,$7)>0))
 ORDER BY p.data_disponibilizacao DESC,p.id DESC LIMIT 11 OFFSET $8`,
    [
      uid,
      f.processo ?? null,
      inicio,
      fim,
      f.naoLidas === "1",
      f.busca,
      f.busca.replace(/\D/g, ""),
      (f.pagina - 1) * 10,
    ],
  );
  return {
    inicio,
    fim,
    itens: linhas.rows.slice(0, 10),
    mais: linhas.rows.length > 10,
  };
}
export async function alterarPublicacao(db: Pool, uid: string, body: unknown) {
  const v = alteracao.parse(body);
  if (v.acao === "manual") return ajustarPrazo(db, v.id, v.ajuste, uid, uid);
  const campo = v.acao === "lido" ? "lido_em" : "informado_em";
  const set =
    v.acao === "prazo"
      ? "prazo_dias=$3,prazo_tipo=$4"
      : `${campo}=CASE WHEN $3 THEN coalesce(p.${campo},now()) END`;
  const args: (string | number | boolean | null)[] =
    v.acao === "prazo"
      ? [uid, v.id, v.dias, v.dias === null ? null : v.tipo]
      : [uid, v.id, v.marcar];
  const r = await db.query(
    `UPDATE public.publicacoes p SET ${set} FROM public.processos pr WHERE p.processo_id=pr.id AND pr.owner_uid=$1 AND p.id=$2 RETURNING p.id`,
    args,
  );
  return r.rows[0];
}
export function registrarPublicacoesCliente(app: Express, db: Pool) {
  const caminho = "/api/portal/publicacoes";
  app.get(caminho, async (req, res) => {
    const a = currentActor();
    if (!a?.uid || a.role !== "usuario") return res.sendStatus(403);
    try {
      res.setHeader("Cache-Control", "private, no-store");
      if (req.query.calendario === "1") {
        const [datas, regras] = await Promise.all([
          db.query(
            "SELECT to_char(data,'YYYY-MM-DD') AS data FROM public.feriados",
          ),
          db.query(
            `SELECT p.regra-'motivo' AS regra,d.fonte FROM public.painel_cal_propostas p JOIN public.painel_cal_documentos d ON d.id=p.documento_id WHERE p.status='aprovada' ORDER BY p.revisado_em`,
          ),
        ]);
        return res.json({
          feriados: datas.rows.map((r) => r.data),
          regras: regras.rows.map((r) => ({ ...r.regra, fonte: r.fonte })),
        });
      }
      return res.json(await semana(db, a.uid, req.query));
    } catch (e) {
      res.sendStatus(e instanceof z.ZodError ? 400 : 503);
    }
  });
  app.post(caminho, async (req, res) => {
    const a = currentActor();
    if (
      !a?.uid ||
      a.role !== "usuario" ||
      !process.env.AUTH_ORIGIN ||
      req.get("origin") !== origemPainel()
    )
      return res.sendStatus(403);
    try {
      const r = await alterarPublicacao(db, a.uid, req.body);
      return r ? res.json(r) : res.sendStatus(404);
    } catch (e: any) {
      if ([400, 404, 409].includes(e.status))
        return res.status(e.status).json({ error: e.message });
      res.status(e instanceof z.ZodError ? 400 : 503).json({
        error: "Não foi possível salvar. Confira os dados e tente novamente.",
      });
    }
  });
}
