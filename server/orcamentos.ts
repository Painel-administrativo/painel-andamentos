import type { Pool } from "pg";
import { z } from "zod";
import { billingSchema } from "./servicos";
import { cnjRelatorio } from "../shared/relatorios";
import { validarAnexo } from "./documento";

const uuid = z.string().uuid();
const dinheiro = z.number().int().min(100).max(99999999);
const pedido = z.object({
  acao: z.literal("orcamento"),
  gratuita: z.boolean().default(false),
  id: uuid,
  servico: uuid,
  processo: z.coerce.number().int().positive().safe(),
  instrucoes: z.string().trim().max(2000),
  documento: z.unknown().optional(),
});
const proposta = z.object({
  acao: z.literal("propor"),
  id: uuid,
  anterior: z.string().regex(/^\d+$/).nullable(),
  descricao: z.string().trim().min(2).max(1200),
  prazo: z.string().trim().min(1).max(160),
  valor: dinheiro,
});
const aceite = z.object({
  acao: z.literal("aceitar"),
  id: uuid,
  proposta: z.string().regex(/^\d+$/),
  valor: dinheiro,
});
export class Conflito extends Error {}
export async function negociar(
  db: Pool,
  cliente: string,
  admin: boolean,
  live: boolean,
  body: unknown,
) {
  const b = z
    .discriminatedUnion("acao", [pedido, proposta, aceite])
    .parse(body);
  if (admin !== (b.acao === "propor")) throw Error("usuario");
  const schema = billingSchema(live);
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const fim = async (resultado: any) => {
      await c.query("COMMIT");
      return resultado;
    };
    if (b.acao === "orcamento") {
      const a =
        b.documento === undefined ? null : validarAnexo(b.id, b.documento);
      // Serializa o consumo por conta mesmo em abas ou processos distintos.
      if (b.gratuita) {
        const conta=await c.query("SELECT id FROM public.painel_usuarios WHERE id=$1 AND ativo FOR UPDATE",[cliente]);
        if(!conta.rows.length) throw new Conflito("Conta indisponível.");
        const plano=await c.query(
          `SELECT 1 FROM ${schema}.painel_planos WHERE cliente_id=$1 AND assinatura IS NOT NULL
           AND NOT encerrada AND proxima>now() AND estado IN ('active','trialing') FOR SHARE`,[cliente]);
        if(!plano.rows.length) throw new Conflito("Ative sua assinatura para pedir curadoria.");
      }
      const item = (
        await c.query(
          `SELECT s.nome,p.numero FROM public.painel_usuarios u JOIN public.processos p ON p.owner_uid=u.user_id JOIN ${schema}.painel_servicos s ON s.id=$3 AND (s.negociar OR ($4 AND s.valor IS NOT NULL)) AND s.removido_em IS NULL WHERE u.id=$1 AND u.ativo AND p.id=$2 FOR UPDATE OF p`,
          [cliente, b.processo, b.servico, b.gratuita],
        )
      ).rows[0];
      if (!item)
        throw new Conflito(
          "Confira o processo e a disponibilidade do serviço.",
        );
      const numero=String(item.numero).replace(/\D/g,"");
      let vaga=0;
      if(b.gratuita){
        if(item.nome.trim().toLowerCase()!=="curadoria por processo" || numero.length!==20)
          throw new Conflito("Serviço ou número CNJ incompatível com a gratuidade.");
        const usos=await c.query(`SELECT g.numero,g.vaga,m.envio FROM ${schema}.painel_curadorias_gratis g
          JOIN public.painel_chat m ON m.id=g.mensagem WHERE g.cliente_id=$1`,[cliente]);
        if(usos.rows.some(r=>r.numero===numero && r.envio===b.id))
          return await fim({gratuita:true,existente:true});
        if(usos.rows.some(r=>r.numero===numero) || usos.rows.length>=2)
          throw new Conflito("Gratuidade já utilizada. Atualize a página. Nenhuma cobrança foi feita.");
        vaga=usos.rows.some(r=>r.vaga===1)?2:1;
      }
      const aberto = (
        await c.query(
          `SELECT 1 FROM ${schema}.painel_orcamentos WHERE cliente_id=$1 AND processo_id=$2 AND servico=$3 AND pedido IS NULL`,
          [cliente, b.processo, b.servico],
        )
      ).rowCount;
      if (aberto && b.gratuita) throw new Conflito("Há um orçamento em aberto. Consulte o chat antes de continuar. Sua gratuidade foi preservada.");
      if (aberto) return await fim({ existente: true });
      const texto =
        (b.gratuita ? "Curadoria gratuita ("+vaga+"/2) · Sem cobrança · " : "Solicitação de orçamento · ") +
        item.nome +
        "\nProcesso " +
        cnjRelatorio(item.numero) +
        (b.instrucoes ? "\n\n" + b.instrucoes : "");
      const msg = (
        await c.query(
          `INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto,nome,tipo,arquivo) VALUES($1,false,$2,$3,$4,$5,$6) RETURNING id`,
          [
            cliente,
            b.id,
            texto,
            a?.nome ?? null,
            !a
              ? null
              : a.nome.toLowerCase().endsWith(".pdf")
                ? "application/pdf"
                : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            a?.arquivo ?? null,
          ],
        )
      ).rows[0];
      if(b.gratuita){
        await c.query(`INSERT INTO ${schema}.painel_curadorias_gratis(cliente_id,numero,vaga,mensagem)
          VALUES($1,$2,$3,$4)`,[cliente,numero,vaga,msg.id]);
        return await fim({gratuita:true});
      }
      await c.query(
        `INSERT INTO ${schema}.painel_orcamentos(cliente_id,processo_id,servico,solicitacao) VALUES($1,$2,$3,$4)`,
        [cliente, b.processo, b.servico, msg.id],
      );
      return await fim({ ok: true });
    }
    const o = (
      await c.query(
        `SELECT q.*,q.proposta::text AS versao,p.numero,s.nome,s.negociar,s.removido_em FROM ${schema}.painel_orcamentos q JOIN public.painel_usuarios u ON u.id=q.cliente_id AND u.ativo JOIN public.processos p ON p.id=q.processo_id AND p.owner_uid=u.user_id JOIN ${schema}.painel_servicos s ON s.id=q.servico WHERE q.id=$1 AND q.cliente_id=$2 FOR UPDATE OF q`,
        [b.id, cliente],
      )
    ).rows[0];
    if (!o) throw Error("usuario");
    if (!o.pedido && (!o.negociar || o.removido_em))
      throw new Conflito("Serviço indisponível para negociação.");
    const resumo = o.nome + "\nProcesso " + cnjRelatorio(o.numero);
    if (b.acao === "propor") {
      if (o.pedido || o.versao !== b.anterior)
        throw new Conflito("A proposta mudou. Atualize o chat.");
      const texto =
        (live ? "" : "SIMULAÇÃO · ") +
        (o.proposta ? "Proposta revisada · " : "Proposta · ") +
        resumo +
        "\n\n" +
        b.descricao +
        "\nPrazo de entrega · " +
        b.prazo +
        "\nPagamento único · " +
        (b.valor / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        });
      const msg = (
        await c.query(
          "INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto) VALUES($1,true,gen_random_uuid(),$2) RETURNING id",
          [cliente, texto],
        )
      ).rows[0];
      await c.query(
        `UPDATE ${schema}.painel_orcamentos SET proposta=$2,valor=$3,descricao=$4,prazo=$5 WHERE id=$1`,
        [o.id, msg.id, b.valor, b.descricao, b.prazo],
      );
      return await fim({ ok: true });
    }
    if (o.versao !== b.proposta || o.valor !== b.valor)
      throw new Conflito("Confira a proposta mais recente na conversa.");
    if (!o.pedido) {
      const r = await c.query(
        `INSERT INTO ${schema}.painel_pedidos(id,cliente_id,processo_id,servico,valor,instrucoes,observacao,anexo_nome,anexo)
 SELECT gen_random_uuid(),$1,$2,$3,$4,m.texto,$5,m.nome,m.arquivo FROM public.painel_chat m WHERE m.id=$6 AND m.cliente_id=$1 ON CONFLICT DO NOTHING RETURNING id`,
        [
          cliente,
          o.processo_id,
          o.servico,
          o.valor,
          o.descricao + "\nPrazo de entrega · " + o.prazo,
          o.solicitacao,
        ],
      );
      if (!r.rows.length)
        throw new Conflito(
          "Já existe um pedido em andamento para este serviço e processo. Consulte Pedidos.",
        );
      o.pedido = r.rows[0].id;
      await c.query(
        `UPDATE ${schema}.painel_orcamentos SET pedido=$2,aceito_em=now() WHERE id=$1`,
        [o.id, o.pedido],
      );
      await c.query(
        "INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto) VALUES($1,false,gen_random_uuid(),$2)",
        [
          cliente,
          "Proposta aceita · " +
            resumo +
            "\nAcompanhe a confirmação do pagamento no pedido.",
        ],
      );
    }
    return await fim({ pedido: o.pedido });
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

export async function incluirOrcamentos(
  db: Pool,
  cliente: string,
  live: boolean,
  mensagens: any[],
) {
  if (!mensagens.length) return;
  const schema = billingSchema(live);
  const r = await db.query(
    `SELECT q.id,s.nome,proc.numero,q.solicitacao::text,q.proposta::text,q.descricao,q.prazo,q.valor,q.pedido,p.estado,p.pagamento IS NOT NULL vinculado,s.negociar AND s.removido_em IS NULL disponivel FROM ${schema}.painel_orcamentos q JOIN public.processos proc ON proc.id=q.processo_id JOIN ${schema}.painel_servicos s ON s.id=q.servico LEFT JOIN ${schema}.painel_pedidos p ON p.id=q.pedido WHERE q.cliente_id=$1 AND (q.solicitacao=ANY($2::bigint[]) OR q.proposta=ANY($2::bigint[]))`,
    [cliente, mensagens.map((m) => m.id)],
  );
  for (const m of mensagens) {
    const o = r.rows.find((o) => (o.proposta ?? o.solicitacao) === m.id);
    if (o)
      m.orcamento = {
        ...o,
        live,
        resumo: o.nome + "\nProcesso " + cnjRelatorio(o.numero),
      };
  }
}
