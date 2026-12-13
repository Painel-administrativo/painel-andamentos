import type { Pool } from "pg";
import { consultarDjenNovamente } from "./djen-reconsulta";
import { lerRespostaDjen } from "./djen-response";
import type { DjenItem } from "../shared/schema";

export function janelaDjen(dias: number, agora = new Date()) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  const fim = fmt.format(agora);
  return {
    fim,
    inicio: new Date(Date.parse(fim) - dias * 86400000)
      .toISOString()
      .slice(0, 10),
  };
}

// Repassar também o que ficou sem resultado por interrupção da rodada.
// Uma consulta manual anterior às 3h não substitui a varredura do dia.
export async function pendentesDjen(
  db: Pool,
  apos: number,
  limite: number,
  dia: string,
  somenteAdmin = false,
) {
  return (
    await db.query<{ id: number; numero: string; apelido: string | null }>(
      `
 SELECT p.id,p.numero,p.apelido FROM public.painel_djen_ativos p
 JOIN public.processos cadastro ON cadastro.id=p.id JOIN public.painel_usuarios u ON u.user_id=cadastro.owner_uid
 LEFT JOIN public.painel_djen_estado e ON e.processo_id=p.id
 WHERE p.id>$1 AND (($4 AND u.papel='admin') OR (NOT $4 AND u.papel='usuario' AND (e.falhou OR e.sucesso IS NULL OR e.sucesso < (($3::date+time '03:00') AT TIME ZONE 'America/Sao_Paulo'))))
 ORDER BY p.id LIMIT $2`,
      [apos, limite, dia, somenteAdmin],
    )
  ).rows;
}
export async function resultadoDjen(db: Pool, id: number, falhou: boolean) {
  await db.query(
    `INSERT INTO public.painel_djen_estado(processo_id,tentativa,falhou,sucesso)
 SELECT id,now(),$2,CASE WHEN NOT $2 THEN now() END FROM public.processos WHERE id=$1
 ON CONFLICT(processo_id) DO UPDATE SET tentativa=excluded.tentativa,falhou=excluded.falhou,
 sucesso=COALESCE(excluded.sucesso,painel_djen_estado.sucesso)`,
    [id, falhou],
  );
}

export type GravarDjen = (
  id: number,
  items: DjenItem[],
) => Promise<{ inseridas: number }>;
// Três janelas inclusivas de 30 dias, dentro do orçamento da função de 60 s.
export async function consultarHistorico(
  numero: string,
  fim: string,
  requisitar = fetch,
  esperar = (ms: number) => new Promise((r) => setTimeout(r, ms)),
) {
  const itens: DjenItem[] = [];
  const dia = (n: number) =>
    new Date(Date.parse(fim) - n * 86400000).toISOString().slice(0, 10);
  for (const offset of [0, 30, 60]) {
    if (offset) await esperar(2500);
    const inicio = dia(offset + 29),
      ate = dia(offset);
    const parametros = new URLSearchParams({
      numeroProcesso: numero,
      itensPorPagina: "50",
      dataDisponibilizacaoInicio: inicio,
      dataDisponibilizacaoFim: ate,
    });
    const resposta = await requisitar(
      "https://comunicaapi.pje.jus.br/api/v1/comunicacao?" + parametros,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "PainelAndamentos/1.0 (historico)",
        },
        signal: AbortSignal.timeout(9000),
      },
    );
    if (resposta.status !== 200) throw Error("DJEN indisponível");
    const lista = await lerRespostaDjen(resposta, true);
    if (
      lista.some(
        (i) =>
          i.numero_processo?.replace(/\D/g, "") !== numero ||
          i.data_disponibilizacao! < inicio ||
          i.data_disponibilizacao! > ate,
      )
    )
      throw Error("Resposta incompatível");
    itens.push(...lista);
  }
  return itens;
}
export async function atualizarCliente(
  db: Pool,
  uid: string,
  id: number,
  gravar: GravarDjen,
  consultar = consultarDjenNovamente,
  historico = false,
) {
  const p = (
    await db.query(
      `SELECT p.numero FROM public.processos p
 JOIN public.painel_djen_ativos a ON a.id=p.id
 WHERE p.id=$1 AND p.owner_uid=$2`,
      [id, uid],
    )
  ).rows[0];
  if (!p) return { estado: "indisponivel" };
  const reserva = await db.query(
    `INSERT INTO public.painel_djen_estado(processo_id,manual) VALUES($1,now())
 ON CONFLICT(processo_id) DO UPDATE SET manual=now()
 WHERE painel_djen_estado.manual IS NULL OR painel_djen_estado.manual < now()-interval '1 minute' RETURNING processo_id`,
    [id],
  );
  if (!reserva.rows.length) return { estado: "aguarde" };
  const { inicio, fim } = janelaDjen(6);
  let novas: number;
  let encontradas = 0;
  try {
    const numero = p.numero.replace(/\D/g, "");
    if (numero.length !== 20) throw Error();
    const items = historico
      ? await consultarHistorico(numero, fim)
      : (await consultar(numero, inicio, fim)).items;
    encontradas = items.length;
    novas = (await gravar(id, items)).inseridas;
  } catch {
    await resultadoDjen(db, id, true);
    return { estado: "falha" };
  }
  await resultadoDjen(db, id, false);
  return { estado: "ok", novas, encontradas };
}
