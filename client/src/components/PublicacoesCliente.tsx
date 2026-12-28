import { play } from "@/lib/play";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { inferirTribunal } from "@/lib/cnj";
import { feriadosParaTribunal } from "@/lib/calendario-forense";
import { alertasPrazo, montarCalendario, type RegraCalendario } from "@shared/calendario";
import {
  calcularDatasPrazo,
  calcularFimPrazo,
  formatarBR,
  diaSemanaBR,
} from "@shared/prazos";
import { fimEfetivo } from "@shared/prazo-manual";
import { textoPublicacaoPlano } from "@shared/texto-publicacao";
import { cnjRelatorio } from "@shared/relatorios";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "./ui/dialog";
import { CalendarDays, Newspaper, ClipboardList } from "lucide-react";

type Pub = {
  id: string;
  processo_id: string;
  numero: string;
  apelido: string;
  sigla: string;
  nome_orgao: string;
  tipo_comunicacao: string;
  tipo_documento: string;
  nome_classe: string;
  texto: string;
  data: string;
  lido_em: string | null;
  informado_em: string | null;
  prazo_manual: string | null;
  prazo_manual_versao: number;
  prazo_dias: number | null;
  prazo_tipo: "uteis" | "corridos" | null;
};
type Calendario = { feriados: string[]; regras: RegraCalendario[] };
type Props = {
  processo?: string;
  abrirCarteira: () => void;
  ativo: boolean;
  curadoria: boolean;
  solicitar: (processo: string, referencia: string, curadoria: boolean) => void;
};
const api = "/api/portal/publicacoes";
const br = (s: string) => s.split("-").reverse().join("/");
const carimbo = (s: string) =>
  new Date(s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
export function PublicacoesCliente(props: Props) {
  const [pagina, P] = useState(1),
    [busca, B] = useState(""),
    [naoLidas, N] = useState(false);
  const params = new URLSearchParams({
    pagina: String(pagina),
    busca,
    naoLidas: naoLidas ? "1" : "0",
  });
  if (props.processo) params.set("processo", props.processo);
  const q = useQuery<{
    inicio: string;
    fim: string;
    itens: Pub[];
    mais: boolean;
  }>({
    queryKey: ["diario", "publicacoes", params.toString()],
    queryFn: async ({ signal }) =>
      (await apiRequest("GET", api + "?" + params, undefined, signal)).json(),
    staleTime: 0,
    refetchInterval: 60000,
  });
  const cal = useQuery<Calendario>({
    queryKey: [api + "?calendario=1"],
    staleTime: 60000,
    refetchInterval: 60000,
  });
  return (
    <section className="space-y-4 min-w-0">
      {!props.processo && (
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="font-semibold text-xl">
              Publicações dos últimos 7 dias
            </h2>
            <p className="text-sm text-muted-foreground">
              {q.data && br(q.data.inicio) + " a " + br(q.data.fim) + " · "}Por
              data de disponibilização no DJEN
            </p>
          </div>
          <Input
            className="bg-card sm:max-w-64"
            aria-label="Filtrar publicações"
            maxLength={120}
            placeholder="Número do processo ou apelido"
            value={busca}
            onChange={(e) => {
              B(e.target.value);
              P(1);
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm justify-between">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={naoLidas}
            onChange={(e) => {
              N(e.target.checked);
              P(1);
            }}
          />
          Somente não lidas
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={q.isFetching}
          onClick={() => q.refetch()}
        >
          Recarregar lista
        </Button>
      </div>
      {q.isLoading && <p>Carregando publicações…</p>}
      {q.isError && (
        <p role="alert">Não foi possível atualizar a lista. Tente novamente.</p>
      )}
      {!q.isError && q.data?.itens.length === 0 && (
        <p className="p-5 text-sm rounded-xl border bg-card">
          Nenhuma publicação armazenada para esta seleção. Confira a última
          consulta na Carteira.
          {!props.processo && (
            <>
              {" "}
              Para consultar datas anteriores, abra o histórico do processo.{" "}
              <button
                className="underline font-medium text-primary"
                onClick={props.abrirCarteira}
              >
                Abrir carteira
              </button>
            </>
          )}
        </p>
      )}
      {cal.isError && (
        <p role="alert">
          Calendário indisponível. Cálculo automático suspenso.{" "}
          <button className="underline" onClick={() => cal.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {q.data?.itens.map((p) => (
        <Publicacao
          key={p.id}
          p={p}
          cal={cal.isError ? undefined : cal.data}
          {...props}
        />
      ))}
      {(pagina > 1 || q.data?.mais) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={pagina === 1}
            onClick={() => P(pagina - 1)}
          >
            Voltar
          </Button>
          Página {pagina}
          <Button
            size="sm"
            variant="outline"
            disabled={!q.data?.mais}
            onClick={() => P(pagina + 1)}
          >
            Mais antigas
          </Button>
        </div>
      )}
    </section>
  );
}
function Publicacao({
  p,
  cal,
  ativo,
  curadoria,
  solicitar,
}: Props & { p: Pub; cal?: Calendario }) {
  const [manual, M] = useState(false),
    [edicao, E] = useState<{ dias: string; tipo: "uteis" | "corridos" } | null>(
      null,
    );
  const dias = edicao?.dias ?? String(p.prazo_dias ?? ""),
    tipo = edicao?.tipo ?? p.prazo_tipo ?? "uteis";
  const { feriados, suspensoes, aplicaveis } = montarCalendario(
    feriadosParaTribunal(
      new Set(cal?.feriados),
      p.sigla || inferirTribunal(p.numero),
    ),
    cal?.regras ?? [],
    p.numero,
    p.sigla,
    p.data,
  );
  const datas = cal ? calcularDatasPrazo(p.data, feriados, suspensoes) : null;
  const auto = datas
    ? calcularFimPrazo(datas.inicio, Number(dias), tipo, feriados, suspensoes)
    : null;
  const fim = fimEfetivo(p.prazo_manual, auto);
  const alerta = datas && alertasPrazo(p.numero,p.sigla,datas.inicio,auto);
  const ref =
    "Publicação DJEN nº " +
    p.id +
    " · " +
    br(p.data) +
    " · " +
    (p.tipo_comunicacao || p.tipo_documento || "Comunicação");
  const m = useMutation({
    mutationFn: async (v: Record<string, unknown>) =>
      apiRequest("POST", api, { ...v, id: p.id }),
    onSuccess: async (_, v) => {
      await queryClient.invalidateQueries({
        queryKey: ["diario", "publicacoes"],
      });
      if (v.acao === "manual") M(false);
      if (v.acao === "prazo") E(null);
    },
  });
  const indisponivel = !datas || m.isPending;
  return (
    <article className="rounded-xl border bg-card shadow-sm p-4 sm:p-5 space-y-4 text-sm [overflow-wrap:anywhere]">
      <header className="flex gap-3 items-start">
        <Newspaper className="hidden sm:block size-5 shrink-0 text-primary" />
        <div className="flex-1">
          <h3 className="font-semibold text-base">
            {p.apelido || cnjRelatorio(p.numero)}
          </h3>
          <p className="text-muted-foreground">
            {p.apelido && cnjRelatorio(p.numero) + " · "}
            {p.nome_orgao}
          </p>
        </div>
        {!p.lido_em && (
          <span className="rounded-full text-xs px-2 py-1 bg-cyan-100 text-cyan-900">
            Não lida
          </span>
        )}
      </header>
      <p>
        <strong>Tipo</strong> ·{" "}
        {p.tipo_comunicacao || p.tipo_documento || "Não informado"}{" "}
        <span className="mx-2 text-muted-foreground">/</span>{" "}
        <strong>Classe</strong> · {p.nome_classe || "Não informada"}
      </p>
      <div className="rounded-xl border bg-muted/40 p-3 sm:p-4 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-muted-foreground">
          {["Disponibilizado", "Publicado", "Prazo começa", "Vencimento"].map(
            (label, i) => (
              <div key={label}>
                {label}
                <strong className="block text-sm mt-1 text-foreground">
                  {[
                    br(p.data),
                    datas?.publicacaoStr,
                    datas?.inicioStr,
                    fim && formatarBR(fim) + " (" + diaSemanaBR(fim) + ")",
                  ][i] || "—"}
                </strong>
              </div>
            ),
          )}
        </div>
        <form
          className="flex gap-2 flex-wrap items-end"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate({ acao: "prazo", dias: dias ? Number(dias) : null, tipo });
          }}
        >
          <label className="text-xs">
            Dias
            <Input
              type="number"
              min={1}
              max={365}
              aria-label="Número de dias"
              className="w-20 bg-background mt-1"
              disabled={indisponivel}
              value={dias}
              onChange={(e) => E({ dias: e.target.value, tipo })}
            />
          </label>
          <label className="text-xs">
            Contagem
            <select
              className="block rounded-md border px-3 h-9 bg-background text-sm mt-1"
              value={tipo}
              disabled={indisponivel}
              onChange={(e) =>
                E({
                  dias,
                  tipo: e.target.value === "uteis" ? "uteis" : "corridos",
                })
              }
            >
              <option value="uteis">Úteis</option>
              <option value="corridos">Corridos</option>
            </select>
          </label>
          {edicao && (
            <Button disabled={indisponivel || (!!dias && !auto)}>
              {dias ? "Salvar prazo" : "Limpar prazo"}
            </Button>
          )}
          <Button
            variant="outline"
            type="button"
            disabled={m.isPending || !!edicao}
            onClick={() => {
              m.reset();
              M(true);
            }}
          >
            <CalendarDays className="size-4 mr-2" />
            Ajustar prazo manualmente
          </Button>
        </form>
        {edicao && (
          <p className="text-xs">
            Cálculo ainda não salvo.{" "}
            <button className="underline" onClick={() => E(null)}>
              Descartar alteração
            </button>
          </p>
        )}
        {p.prazo_manual && (
          <p className="font-medium">
            Vencimento ajustado manualmente.{" "}
            {auto && "Cálculo automático · " + formatarBR(auto)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3 text-xs">
        {(
          [
            ["lido", p.lido_em, "Lido", "Marcar como lido"],
            ["informado", p.informado_em, "Informado", "Marcar como informado"],
          ] as const
        ).map(([acao, valor, titulo, botao]) => (
          <span key={acao}>
            {valor && titulo + " em " + carimbo(valor) + " · "}
            <button
              className="underline text-primary font-medium"
              disabled={m.isPending}
              aria-label={valor ? "Desmarcar " + titulo.toLowerCase() : botao}
              onClick={() => m.mutate({ acao, marcar: !valor })}
            >
              {valor ? "Desmarcar" : botao}
            </button>
          </span>
        ))}
      </div>
      {m.isError && !manual && (
        <p role="alert" className="text-destructive">
          {m.error.message}
        </p>
      )}
      <p className="leading-relaxed whitespace-pre-wrap">
        {textoPublicacaoPlano(p.texto || "") || "Texto não disponibilizado."}
      </p>
      {alerta && <p className="text-xs text-amber-800 dark:text-amber-300">{alerta}</p>}
      {!!aplicaveis.length && (
        <details className="border rounded-lg p-3 text-xs">
          <summary className="cursor-pointer font-medium">
            Atos do calendário ({aplicaveis.length}{" "}
            {aplicaveis.length === 1 ? "ato" : "atos"})
          </summary>
          {aplicaveis
            .sort((a, b) => a.inicio.localeCompare(b.inicio))
            .map((r, i) => (
              <p key={i} className="mt-3 leading-relaxed">
                {br(r.inicio)} a {br(r.fim)} · {r.ato} · {r.local} ·{" "}
                {r.efeito === "suspensao_prazo"
                  ? "Suspensão da contagem"
                  : r.efeito === "dia_nao_util"
                    ? "Dias não úteis"
                    : "Informativo"}{" "}
                {r.fonte && /^https?:\/\//i.test(r.fonte) && (
                  <a
                    href={r.fonte}
                    className="underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Fonte
                  </a>
                )}
              </p>
            ))}
        </details>
      )}
      <footer className="flex gap-2 flex-wrap border-t pt-4">{!play && <>
        <Button
          variant="outline"
          disabled={!ativo}
          onClick={() => solicitar(String(p.processo_id), ref, false)}
        >
          <ClipboardList className="size-4 mr-2" />
          Solicitar serviço
        </Button></>}
        <Button
          disabled={!ativo || !curadoria}
          onClick={() => solicitar(String(p.processo_id), ref, true)}
        >
          {curadoria ? "Solicitar curadoria" : "Curadoria indisponível"}
        </Button>
      </footer>
      <Dialog open={manual} onOpenChange={M}>
        <DialogContent className="w-[94vw] max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Ajustar prazo manualmente</DialogTitle>
            <DialogDescription>
              {cnjRelatorio(p.numero)} · {br(p.data)}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              m.mutate({
                acao: "manual",
                ajuste: {
                  data: f.get("data") || null,
                  justificativa: f.get("motivo"),
                  versao: p.prazo_manual_versao,
                  retificacaoReconhecida: f.has("ciente"),
                },
              });
            }}
          >
            <label className="block">
              Novo vencimento
              <Input
                type="date"
                name="data"
                defaultValue={p.prazo_manual || ""}
                required={!p.prazo_manual}
              />
            </label>
            {p.prazo_manual && (
              <p>Apague a data para voltar ao cálculo automático.</p>
            )}
            <label className="block">
              Justificativa
              <textarea
                name="motivo"
                required
                minLength={10}
                maxLength={1500}
                className="block border rounded-lg w-full p-2 bg-background"
              />
            </label>
            {p.informado_em && (
              <label className="block">
                <input type="checkbox" name="ciente" required /> Estou ciente de
                que preciso comunicar a retificação.
              </label>
            )}
            {m.isError && (
              <p role="alert" className="text-destructive">
                {m.error.message}
              </p>
            )}
            <Button disabled={m.isPending}>Salvar ajuste</Button>
          </form>
        </DialogContent>
      </Dialog>
    </article>
  );
}
