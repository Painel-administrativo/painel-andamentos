import { whatsappPerfil } from "../shared/contatos";
import { z } from "zod";
import type { Express } from "express";
import type { Pool } from "pg";
import { currentActor } from "./tenant-context";
import { origemPainel } from "./origem";

export function cpfValido(s: string) {
  if (!/^\d{11}$/.test(s) || /^(\d)\1+$/.test(s)) return false;
  for (let i = 9; i <= 10; i++) {
    const soma = s
      .slice(0, i)
      .split("")
      .reduce((a, n, j) => a + Number(n) * (i + 1 - j), 0);
    if (((soma * 10) % 11) % 10 !== Number(s[i])) return false;
  }
  return true;
}
export const dadosPerfil = z.object({
  whatsapp: z.string().trim().max(50).transform((valor,ctx)=>{
    if (!valor) return "";
    const n = whatsappPerfil(valor);
    if (n) return n;
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"Informe o WhatsApp com DDD ou use + e o código do país."});
    return z.NEVER;
  }).optional(),
  nascimento: z
    .string()
    .trim()
    .refine((s) => {
      if (!s) return true;
      const d = new Date(s + "T00:00:00Z");
      return (
        /^\d{4}-\d\d-\d\d$/.test(s) &&
        s >= "1900-01-01" &&
        Number.isFinite(+d) &&
        d.toISOString().slice(0, 10) === s &&
        s <=
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: "America/Sao_Paulo",
          }).format(new Date())
      );
    }, "Informe uma data de nascimento válida.")
    .default(""),
  cpf: z
    .string()
    .trim()
    .transform((s) => s.replace(/[.\- ]/g, ""))
    .refine((s) => !s || cpfValido(s), "Confira os dígitos do CPF.")
    .default(""),
  oab: z
    .string()
    .trim()
    .max(32)
    .toUpperCase()
    .refine(
      (s) => !s || (/^[A-Z0-9./ -]+$/.test(s) && /\d/.test(s)),
      "Informe a OAB com número e seccional.",
    )
    .default(""),
});
const perfil = dadosPerfil
  .extend({
    nome: z.string().trim().min(2).max(120),
    revisao: z.number().int().nonnegative(),
  })
  .strict();
export function registrarPerfil(app: Express, db: Pool) {
  app.all("/api/portal/perfil", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const a = currentActor(),
      admin = a?.role === "admin";
    if (!a || a.system || (!admin && a.role !== "usuario"))
      return res.sendStatus(403);
    const alvo = admin
      ? z.string().uuid().safeParse(req.query.cliente).data
      : a.uid;
    if (!alvo || (!admin && Object.keys(req.query).length))
      return res.sendStatus(403);
    const filtro =
      "u.papel='usuario' AND " +
      (admin ? "u.id=$1" : "u.ativo AND u.user_id=$1");
    try {
      if (req.method === "GET") {
        const r = await db.query(
          `SELECT u.nome,coalesce(to_char(p.nascimento,'YYYY-MM-DD'),'') nascimento,coalesce(p.oab,'') oab,coalesce(p.cpf,'') cpf,coalesce(p.whatsapp,'') whatsapp,coalesce(p.revisao,0) revisao FROM public.painel_usuarios u LEFT JOIN public.painel_perfis p ON p.cliente_id=u.id WHERE ${filtro}`,
          [alvo],
        );
        return r.rows.length ? res.json(r.rows[0]) : res.sendStatus(404);
      }
      if (
        req.method !== "POST" ||
        !process.env.AUTH_ORIGIN ||
        req.get("origin") !== origemPainel()
      )
        return res.sendStatus(403);
      const v = perfil.safeParse(req.body);
      if (!v.success)
        return res.status(400).json({ error: v.error.issues[0].message });
      const { nome, nascimento, cpf, oab, whatsapp, revisao } = v.data;
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        const id = (
          await c.query(
            `SELECT u.id FROM public.painel_usuarios u WHERE ${filtro} FOR UPDATE`,
            [alvo],
          )
        ).rows[0]?.id;
        if (!id) {
          await c.query("ROLLBACK");
          return res.sendStatus(404);
        }
        const atual =
          (
            await c.query(
              "SELECT revisao FROM public.painel_perfis WHERE cliente_id=$1",
              [id],
            )
          ).rows[0]?.revisao ?? 0;
        if (atual !== revisao) {
          await c.query("ROLLBACK");
          return res.status(409).json({
            error: "O cadastro mudou. Feche e abra novamente para conferir.",
          });
        }
        await c.query("UPDATE public.painel_usuarios SET nome=$2 WHERE id=$1", [
          id,
          nome,
        ]);
        await c.query(
          `INSERT INTO public.painel_perfis(cliente_id,nascimento,cpf,oab,whatsapp) VALUES($1,$2,$3,$4,$5) ON CONFLICT(cliente_id) DO UPDATE SET nascimento=excluded.nascimento,cpf=excluded.cpf,oab=excluded.oab,whatsapp=CASE WHEN $6 THEN excluded.whatsapp ELSE painel_perfis.whatsapp END,revisao=painel_perfis.revisao+1`,
          [id, nascimento || null, cpf || null, oab || null, whatsapp || null, whatsapp !== undefined],
        );
        await c.query("COMMIT");
        return res.json({ ok: true });
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    } catch {
      return res
        .status(503)
        .json({ error: "Não foi possível acessar o cadastro." });
    }
  });
}
