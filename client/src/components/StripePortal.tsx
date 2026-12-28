import { PlayPlan } from "./PlayPlan";
import {play} from "@/lib/play";
import {usePixAvulso,pixAtivo} from "./PixAvulso";
import { Avisos } from "./Avisos";
import { Documentos } from "./Empresa";
import { SolicitarOrcamento } from "./SolicitarOrcamento";
import { AnexoCliente, ComplementarPedido, erroAnexo } from "./AnexoCliente";
import { ler } from "./EntregaPedido";
import { EntregaPedido, DocumentoEntregue } from "./EntregaPedido";
import { PublicacoesCliente } from "./PublicacoesCliente";
import {
  CircleCheck,
  CircleAlert,
  Clock,
  CreditCard,
  ShieldCheck,
  FileText,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
} from "./ui/alert-dialog";
import { useState, useRef, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { cnjRelatorio } from "@shared/relatorios";
import { ImportarCarteira } from "./ImportarCarteira";
import { LIMITE_CARTEIRA, numeroPortal } from "@shared/portal";

type Servico = {
  negociar: boolean;
  observacao: string;
  id: string;
  nome: string;
  valor: number | null;
};
type Pedido = {
  anexo_nome?: string;
  anexo_bytes?: number;
  arquivo_nome?: string;
  arquivo_bytes?: number;
  entregue?: string;
  observacao: string;
  vinculado?: boolean;
  id: string;
  numero: string;
  nome: string;
  valor: number;
  estado: string;
  criado: string;
  instrucoes?: string;
  resposta?: string;
  apelido?: string;
};
type Processo = {
  id: string;
  numero: string;
  apelido: string;
  djen_pausado: boolean;
  ultima_publicacao?: string;
  tentativa?: string;
  falhou?: boolean;
  sucesso?: string;
};
type Dados = {
  curadoriasUsadas?: string[];
  demonstracao?:boolean; playDisponivel?:boolean; ativo: boolean;
  live: boolean;
  primeira: boolean;
  falhaFinal?: boolean;
  plano?: { play?:boolean; vigente: boolean; id: string; estado: string; proxima: string };
  servicos: Servico[];
  pedidos: Pedido[];
  processos: Processo[];
};
const api = "/api/portal/stripe";
const reais = (v: number) =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (d: Date) =>
  d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const nomes: Record<string, string> = {
  pendente: "Aguardando confirmação",
  trialing: "Período gratuito",
  active: "Ativa",
  confirmando: "Aguardando confirmação",
  incomplete: "Pagamento incompleto",
  paused: "Suspensa",
  past_due: "Em atraso",
  paid: "Paga",
  open: "Em aberto",
  draft: "Rascunho",
  void: "Anulada",
  uncollectible: "Incobrável",
  unpaid: "Não paga",
  pago: "Pago · aguardando entrega",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
const get = async (url: string) => (await apiRequest("GET", url)).json();
const post = async (url: string, body: unknown) =>
  (await apiRequest("POST", url, body)).json();

const avisos: Record<string, string> = {
  pix: "Pix pendente. Abra o QR Code e pague pelo aplicativo do banco.",
  pixIncompleto: "Pix expirado ou não gerado. Consulte o pagamento antes de cancelar a tentativa.",
  pago: "Pagamento autorizado e confirmado. O pedido foi recebido.",
  entregue: "Pagamento confirmado. Serviço entregue.",
  recusado:
    "Pagamento não autorizado. O cartão foi recusado. Consulte o banco emissor antes de tentar novamente.",
  falhou:
    "Pagamento não concluído. Confira os dados do cartão ou consulte o banco.",
  processando: "Pagamento em processamento. Não repita a cobrança.",
  aguardando:
    "Pagamento ainda não confirmado. Consulte o status antes de tentar novamente.",
  autenticacao:
    "O banco ainda precisa confirmar a operação. Conclua a autenticação se ela estiver aberta.",
  cancelado: "Tentativa de pagamento cancelada.",
  erro: "Não foi possível consultar a Stripe. Confira o status antes de fazer outra tentativa.",
};
function AvisoPagamento({
  resultado,
  live,
}: {
  resultado: string;
  live: boolean;
}) {
  const sucesso = ["pago", "entregue"].includes(resultado);
  const falha = ["recusado", "falhou", "erro"].includes(resultado);
  const Icon = sucesso ? CircleCheck : falha ? CircleAlert : Clock;
  return (
    <div
      role={falha ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg p-3 text-sm font-medium ${sucesso ? "bg-emerald-50 text-emerald-900" : falha ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-950"}`}
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      <span>
        {!live && "Simulação · "}
        {avisos[resultado] || avisos.aguardando}
      </span>
    </div>
  );
}
function RetomarPagamento({
  pedido,
  url,
  live,
  repetir,
  automatico,
  atualizar,
}: {
  pedido: Pedido;
  url: string;
  live: boolean;
  repetir: boolean;
  automatico: boolean;
  atualizar: () => Promise<unknown>;
}) {
  const [aberto, abrir] = useState(automatico);
  const [outro, trocar] = useState(!repetir);
  const [pronto, habilitar] = useState(false);
  const [aviso, avisar] = useState("");
  const [ocupado, ocupar] = useState(false);
  const campo = useRef<HTMLDivElement>(null);
  const cartao = useRef<import("@stripe/stripe-js").StripeCardElement | null>(
    null,
  );
  const trava = useRef(false);
  const preparar = async (alternativo: boolean) => {
    const r = await post(url, {
      acao: "retomar-pagamento",
      live,
      id: pedido.id,
      valor: pedido.valor,
      outro: alternativo,
    });
    const stripe = await (
      await import("@stripe/stripe-js")
    ).loadStripe(r.publica);
    if (!stripe) throw Error("stripe");
    return { stripe, r };
  };
  const sessao = useRef<Awaited<ReturnType<typeof preparar>> | null>(null);
  const alternativo = outro || !repetir;
  useEffect(() => {
    if (!aberto || !alternativo) return;
    let ativo = true;
    habilitar(false);
    void preparar(true)
      .then((s) => {
        if (!ativo || !campo.current) return;
        sessao.current = s;
        const el = s.stripe
          .elements({ locale: "pt-BR" })
          .create("card", { hidePostalCode: false, disableLink: true });
        cartao.current = el;
        el.on("change", (e) => {
          habilitar(e.complete);
          avisar(e.error?.message ?? "");
        });
        el.on("loaderror", () =>
          avisar(
            "Não foi possível carregar o campo seguro. Feche e consulte o pagamento.",
          ),
        );
        el.mount(campo.current);
      })
      .catch(() => {
        if (ativo)
          avisar(
            "Não foi possível abrir o formulário seguro. Feche e consulte o pagamento.",
          );
      });
    return () => {
      ativo = false;
      cartao.current?.destroy();
      cartao.current = null;
      sessao.current = null;
    };
  }, [aberto, alternativo, pedido.id, pedido.valor, live, url]);
  async function pagar() {
    if (trava.current) return;
    trava.current = true;
    ocupar(true);
    avisar("");
    try {
      const s = alternativo ? sessao.current : await preparar(false);
      if (!s || (alternativo && !cartao.current)) throw Error("cartao");
      const resposta = await s.stripe.confirmCardPayment(s.r.secret, {
        payment_method: alternativo ? { card: cartao.current! } : s.r.metodo,
      });
      if (resposta.error?.type === "validation_error") {
        avisar("Confira os dados do cartão.");
        return;
      }
      abrir(false);
    } catch {
      abrir(false);
    } finally {
      await atualizar();
      trava.current = false;
      ocupar(false);
    }
  }
  return (
    <AlertDialog
      open={aberto}
      onOpenChange={(v) => {
        if (!ocupado) {
          abrir(v);
          avisar("");
          trocar(!repetir);
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button size="sm" disabled={ocupado}>
          {repetir ? "Tentar novamente" : "Usar outro cartão"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-w-[min(94vw,30rem)] rounded-2xl max-h-[90dvh] overflow-auto gap-5">
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-amber-100 p-2.5 text-amber-800">
            <CircleAlert />
          </span>
          <div>
            <p className="text-xs tracking-widest text-muted-foreground mb-1">
              PRAZZO · {live ? "SERVIÇOS" : "SIMULAÇÃO"}
            </p>
            <AlertDialogTitle>Pagamento não autorizado</AlertDialogTitle>
          </div>
        </div>
        <AlertDialogDescription>
          Esta tentativa não foi concluída.{" "}
          {repetir
            ? "Confira no aplicativo do banco se há uma compra para liberar. Se precisar, fale com o banco antes de tentar novamente."
            : "Use outro cartão ou consulte o banco emissor."}
        </AlertDialogDescription>
        <div className="rounded-xl bg-muted p-4 text-sm">
          <div className="flex justify-between gap-2 font-semibold">
            <span className="break-words min-w-0">{pedido.nome}</span>
            <span className="whitespace-nowrap">{reais(pedido.valor)}</span>
          </div>
          <p className="mt-1">{cnjRelatorio(pedido.numero)}</p>
        </div>
        {alternativo && (
          <div className="space-y-2 text-sm">
            <p className="font-medium">Outro cartão para esta compra</p>
            <div className="bg-white rounded-lg border px-2 py-4" ref={campo} />
            <p className="text-muted-foreground">
              O cartão da assinatura continua o mesmo.
            </p>
          </div>
        )}
        {aviso && (
          <p role="alert" className="text-sm text-destructive">
            {aviso}
          </p>
        )}
        <div className="grid gap-2">
          <Button
            disabled={ocupado || (alternativo && !pronto)}
            onClick={pagar}
          >
            <CreditCard className="w-4 mr-2" />
            {ocupado
              ? "Confirmando…"
              : (live
                  ? alternativo
                    ? "Pagar "
                    : "Tentar novamente · "
                  : "Simular pagamento · ") + reais(pedido.valor)}
          </Button>
          {repetir && (
            <Button
              variant="outline"
              disabled={ocupado}
              onClick={() => {
                trocar(!outro);
                avisar("");
                habilitar(false);
              }}
            >
              {alternativo
                ? "Voltar ao cartão cadastrado"
                : "Usar outro cartão"}
            </Button>
          )}
          <AlertDialogCancel disabled={ocupado} className="border-0 mt-0">
            Fechar
          </AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function SituacaoPedido({
  automatico,
  pedido,
  url,
  live,
  cliente,
  cancelar,
  ocupado,
}: {
  automatico: boolean;
  pedido: Pedido;
  url: string;
  live: boolean;
  cliente?: string;
  cancelar: () => void;
  ocupado: boolean;
}) {
  const pendente = pedido.estado === "pendente";
  const consulta = useQuery({
    queryKey: ["status-pagamento", url, live, pedido.id],
    enabled: pendente,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const { resultado, repetir, pixUrl } = await post(url, {
        acao: "consultar-pagamento",
        id: pedido.id,
        live,
      });
      if (["pago", "entregue", "cancelado"].includes(resultado)) {
        void queryClient.invalidateQueries({ queryKey: [url] });
        void queryClient.invalidateQueries({ queryKey: ["catalogo"] });
      }
      return { pixUrl, resultado: resultado as string, repetir: repetir === true };
    },
  });
  const estado = pendente
    ? consulta.isError
      ? "erro"
      : consulta.data?.resultado || "aguardando"
    : pedido.estado;
  return (
    <div className="space-y-2">
      {pendente && consulta.isLoading ? (
        <p role="status">Consultando pagamento…</p>
      ) : (
        <AvisoPagamento resultado={estado} live={live} />
      )}
      {!cliente && pendente && estado==="pix" && consulta.data?.pixUrl &&
        <Button asChild><a href={consulta.data.pixUrl} target="_blank" rel="noopener noreferrer">Abrir QR Code Pix</a></Button>}
      {!cliente && pendente && ["recusado", "falhou"].includes(estado) && (
        <RetomarPagamento
          pedido={pedido}
          url={url}
          live={live}
          repetir={!!consulta.data?.repetir}
          automatico={automatico}
          atualizar={() => consulta.refetch()}
        />
      )}
      {pendente && !["pago", "cancelado", "entregue"].includes(estado) && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={ocupado || consulta.isFetching}
            onClick={() => void consulta.refetch()}
          >
            Consultar pagamento
          </Button>
          {!cliente && pedido.vinculado !== false && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    ocupado || consulta.isFetching || estado === "processando"
                  }
                >
                  Cancelar tentativa pendente
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto grid-cols-1 gap-0 p-0 rounded-2xl sm:rounded-2xl shadow-2xl">
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="size-10 shrink-0 grid place-items-center rounded-xl bg-amber-100 text-amber-900">
                      <CreditCard className="size-5" aria-hidden />
                    </span>
                    <span className="text-xs font-bold tracking-widest text-primary">
                      PRAZZO · {live ? "PAGAMENTOS" : "SIMULAÇÃO"}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <AlertDialogTitle className="text-xl leading-tight">
                      Cancelar tentativa de pagamento?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      O cancelamento vale apenas para esta tentativa. Você
                      poderá solicitar o serviço novamente.
                    </AlertDialogDescription>
                  </div>
                  <div className="rounded-xl bg-muted/50 border p-4 text-sm space-y-3">
                    <div className="flex justify-between gap-2 flex-wrap font-semibold">
                      <span className="break-words min-w-0">{pedido.nome}</span>
                      <span className="whitespace-nowrap tabular-nums">
                        {reais(pedido.valor)}
                      </span>
                    </div>
                    <div className="border-t pt-3 space-y-1">
                      <p className="text-xs text-muted-foreground">Processo</p>
                      {pedido.apelido && (
                        <p className="font-medium break-words">
                          {pedido.apelido}
                        </p>
                      )}
                      <p className="tabular-nums break-words">
                        {cnjRelatorio(pedido.numero)}
                      </p>
                    </div>
                  </div>
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <ShieldCheck
                      aria-hidden
                      className="size-5 shrink-0 text-teal-700"
                    />
                    Sua assinatura permanece inalterada.
                  </p>
                </div>
                <div className="border-t p-4 sm:px-6 flex flex-col sm:flex-row gap-2 sm:justify-end">
                  <AlertDialogCancel className="mt-0">Voltar</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    disabled={
                      ocupado || consulta.isFetching || estado === "processando"
                    }
                    onClick={cancelar}
                  >
                    Cancelar tentativa
                  </AlertDialogAction>
                </div>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
    </div>
  );
}
function Diario({ id, cliente }: { id: string; cliente?: string }) {
  const [pagina, set] = useState(1);
  const q = useQuery<{
    itens: { id: string; texto: string; data: string; nome_orgao: string }[];
    mais: boolean;
  }>({
    queryKey: ["diario", cliente, id, pagina],
    queryFn: () =>
      get(
        api +
          (cliente ? "?cliente=" + cliente + "&pedido=" : "?processo=") +
          id +
          "&pagina=" +
          pagina,
      ),
    staleTime: 0,
    refetchInterval: 60000,
  });
  return (
    <div className="space-y-3 text-sm">
      {q.isError && (
        <p role="alert">Não foi possível carregar as publicações.</p>
      )}
      {q.isLoading && "Consultando…"}
      {q.data?.itens.length === 0 && (
        <p>
          Nenhuma publicação armazenada. Isso não confirma ausência de
          publicações no DJEN.
        </p>
      )}
      {q.data?.itens.map((i) => (
        <details key={i.id}>
          <summary className="cursor-pointer">
            {i.data} · {i.nome_orgao}
          </summary>
          <p className="whitespace-pre-wrap break-words">{i.texto}</p>
        </details>
      ))}
      <Button
        size="sm"
        variant="outline"
        disabled={pagina === 1}
        onClick={() => set(pagina - 1)}
      >
        Anteriores
      </Button>{" "}
      <Button
        size="sm"
        variant="outline"
        disabled={!q.data?.mais}
        onClick={() => set(pagina + 1)}
      >
        Mais antigas
      </Button>
    </div>
  );
}
import {
  BriefcaseBusiness,
  Layers,
  ClipboardList,
  MessagesSquare,
  Search,
  Plus,
  Newspaper,
} from "lucide-react";
const secoes = [
  ["Carteira", BriefcaseBusiness],
  ["Publicações", Newspaper],
  ["Serviços", Layers],
  ["Pedidos", ClipboardList],
  ["Curadoria", MessagesSquare],
  ["Assinatura", CreditCard],
] as const;
type Secao = (typeof secoes)[number][0];
// Observa o resultado de StripePortal sem iniciar outra consulta ou temporizador.
export function useAtendimentoLiberado() {
  const plano = useQuery<Dados>({
    queryKey: [api],
    queryFn: () => get(api),
    enabled: false,
  });
  return plano.isSuccess && !!plano.data.ativo && plano.data.plano?.vigente === true;
}

export function StripePortal({
  cliente,
  destinatario,
  children,
}: {
  cliente?: string;
  destinatario?: string;
  children?: React.ReactNode;
}) {
  const [cadastrando, cadastrar] = useState(false);
  const [aba, mudar] = useState<Secao>("Carteira");
  const topo = useRef<HTMLElement>(null);
  function navegar(destino: Secao) {
    mudar(destino);
    topo.current?.scrollIntoView({ block: "start" });
    topo.current?.focus({ preventScroll: true });
  }

  const url = api + (cliente ? "?cliente=" + cliente : "");
  const origem = useRef<HTMLButtonElement | null>(null);
  const pagamento = usePixAvulso();
  const [revisao, revisar] = useState<{
    live: boolean;
    processo: Processo;
    arquivo: File | null;
    servico: string;
    observacao: string;
    nome: string;
    valor: number;
    instrucoes: string;
    id: string;
  } | null>(null);
  const [foco, F] = useState("");
  const [anexo, anexar] = useState<File | null>(null);
  const [instrucoes, I] = useState("");
  const [numero, N] = useState(""),
    [apelido, A] = useState(""),
    [aberto, D] = useState(""),
    [selecionado, S] = useState(""),
    [busca, B] = useState("");
  const q = useQuery<Dados>({
    queryKey: [url],
    queryFn: () => get(url),
    staleTime: 0,
    refetchInterval: (r) =>
      r.state.data?.plano?.estado === "pendente" ? 8000 : 30000,
  });
  const live = q.data?.live === true;
  const [andamento, informar] = useState("");
  const parar = useRef(false);
  const diario = useMutation({
    mutationFn: async ({
      lista,
      historico = false,
    }: {
      lista: Processo[];
      historico?: boolean;
    }) => {
      parar.current = false;
      let encontradas = 0,
        novas = 0,
        erros = 0,
        aguardando = 0,
        feitos = 0;
      for (const p of lista) {
        if (parar.current) break;
        informar("Consultando DJEN · " + (feitos + 1) + " de " + lista.length);
        try {
          const r = await post(api, {
            acao: "atualizar-djen",
            historico,
            processo: p.id,
            live,
          });
          if (r.estado === "bloqueado") {
            await q.refetch();
            return "Atualização suspensa. Confira a situação da assinatura.";
          }
          if (r.estado === "ok") {
            novas += r.novas;
            encontradas += r.encontradas ?? r.novas;
          } else if (r.estado === "aguarde") aguardando++;
          else erros++;
        } catch {
          erros++;
        }
        feitos++;
        if (feitos < lista.length && !parar.current)
          await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      await Promise.all([
        q.refetch(),
        queryClient.invalidateQueries({ queryKey: ["diario"] }),
      ]);
      if (lista.length === 1) {
        if (aguardando)
          return "Aguarde um minuto entre consultas do mesmo processo.";
        if (erros)
          return "Consulta inconclusiva. Confira o processo e tente novamente.";
        D(String(lista[0].id));
        const periodo = historico ? "90 dias" : "7 dias";
        return encontradas
          ? "Últimos " +
              periodo +
              " · Encontradas no DJEN · " +
              encontradas +
              " · Novas no histórico · " +
              novas
          : "Nenhuma publicação retornada pelo DJEN nos últimos " +
              periodo +
              ".";
      }
      return (
        (feitos < lista.length ? "Interrompida. " : "") +
        "Consultas concluídas · " +
        (feitos - erros - aguardando) +
        " de " +
        lista.length +
        " · Novas publicações · " +
        novas +
        " · Falhas · " +
        erros +
        " · Consultados há menos de um minuto · " +
        aguardando
      );
    },
    onSuccess: (mensagem) => informar(mensagem),
    onError: () => informar("Consulta inconclusiva. Tente novamente."),
  });
  const m = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const { arquivo, ...dados } = body;
      const documento =
        arquivo instanceof File
          ? { nome: arquivo.name, base64: await ler(arquivo) }
          : undefined;
      const r = await post(url, { live, ...dados, documento });
      if (r.url) window.location.assign(r.url);
      if (body.acao === "comprar") {
        let resultado = "aguardando";
        if (dados.pix === true) {
          try { if (r.secret) await pagamento.confirmar(r); }
          catch { return {pedido:r.pedido, resultado:"pixIncompleto"}; }
          return {pedido:r.pedido, resultado:"aguardando"};
        }
        if (r.secret) {
          try {
            const stripe = await (
              await import("@stripe/stripe-js")
            ).loadStripe(r.publica);
            if (stripe) {
              const tentativa = await stripe.confirmCardPayment(r.secret, {
                payment_method: r.metodo,
              });
              if (tentativa.error?.code === "card_declined")
                resultado = "recusado";
              else if (tentativa.paymentIntent?.status === "processing")
                resultado = "processando";
            }
          } catch {
            /* A confirmação pode ter chegado à Stripe mesmo sem resposta local. */
          }
        }
        return { pedido: r.pedido, resultado };
      }
      return r;
    },
    onSuccess: (_, b) => {
      if (b.acao === "comprar") {
        if (b.arquivo === anexo) anexar(null);
        pagamento.limpar();
        navegar("Pedidos");
        void queryClient.invalidateQueries({
          queryKey: ["status-pagamento", url],
        });
      }
      if (b.acao === "cadastrar" || b.acao === "importar") {
        cadastrar(false);
        N("");
        A("");
        B("");
      }
      void queryClient.invalidateQueries({ queryKey: ["catalogo"] });
    },
    onSettled: () => {
      void q.refetch();
    },
  });
  if (!q.data?.ativo)
    return (
      <>
        {q.isError ? (
          <p role="alert">
            Não foi possível consultar o plano.{" "}
            <Button onClick={() => void q.refetch()}>Tentar novamente</Button>
          </p>
        ) : q.isLoading ? (
          <p role="status">Carregando sua área…</p>
        ) : null}
        {children}
      </>
    );
  const { plano: r, primeira, processos, servicos, pedidos } = q.data;
  const viaPlay=play || !!r?.play || !!q.data.demonstracao;
  const ativo = !!r?.vigente;
  const falhou =
    q.data.falhaFinal || (!!r && ["unpaid", "past_due"].includes(r.estado));
  const suspenso = falhou || (r && !ativo && r.estado !== "pendente");
  const monitorados = processos.filter((p) => !p.djen_pausado);
  const falhas = monitorados.filter((p) => p.falhou);
  const lista = processos.filter(
    (p) =>
      (p.apelido || "").toLowerCase().includes(busca.toLowerCase()) ||
      p.numero.includes(busca) ||
      cnjRelatorio(p.numero).includes(busca),
  );
  const escolhido = processos.find((p) => String(p.id) === selecionado);
  const curadoria =
    servicos.find(
      (s) => s.nome.trim().toLowerCase() === "curadoria por processo",
    ) ?? servicos.find((s) => /^curadoria\b/i.test(s.nome));
  const usadas=q.data.curadoriasUsadas;
  const gratis=(s:Servico)=> !!(ativo && usadas && usadas.length<2 && escolhido &&
    !usadas.includes(escolhido.numero.replace(/\D/g,"")) &&
    s.nome.trim().toLowerCase()==="curadoria por processo" && (s.negociar || s.valor));
  const publicacoes = {
    abrirCarteira: () => navegar("Carteira"),
    ativo,
    curadoria: !!(curadoria?.valor || curadoria?.negociar),
    solicitar: (id: string, ref: string, curar: boolean) => {
      S(id);
      anexar(null);
      I(ref + "\n");
      F(curar && curadoria ? curadoria.id : "");
      navegar("Serviços");
    },
  };
  return (
    <section className="space-y-5">
      {!cliente && (
        <>
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-cyan-900 to-blue-900 text-white p-5 sm:p-8 flex flex-wrap gap-6 justify-between items-center shadow-lg">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-cyan-400/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-blue-500/20 blur-3xl"
            />
            <div className="relative">
              <p className="text-xs uppercase tracking-widest text-cyan-200 font-semibold">
                {q.data.demonstracao?"Demonstração · somente leitura":"Área do cliente"}
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-2">
                Meus processos
              </h1>
              <button
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm text-cyan-50 ring-1 ring-white/15 hover:bg-white/15 transition-colors"
                onClick={() => navegar("Assinatura")}
              >
                {r
                  ? suspenso && ["active", "trialing"].includes(r.estado)
                    ? "Aguardando confirmação"
                    : nomes[r.estado] || r.estado
                  : "Ver plano mensal"}{" "}
                {!viaPlay && (live ? "· Stripe" : "· Stripe em teste")}
              </button>
            </div>
            <div className="relative grid w-full grid-cols-3 gap-2 sm:w-auto sm:gap-3">
              {[
                ["Na carteira", processos.length],
                ["Pausados", processos.filter((p) => p.djen_pausado).length],
                ["Pedidos", pedidos.length],
              ].map(([nome, n]) => (
                <div
                  key={nome}
                  className="rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/10 backdrop-blur sm:min-w-[7rem]"
                >
                  <strong className="block text-2xl font-extrabold tabular-nums">
                    {n}
                  </strong>
                  <span className="text-xs text-cyan-100">{nome}</span>
                </div>
              ))}
            </div>
          </div>
          <nav
            aria-label="Área do cliente"
            ref={topo}
            tabIndex={-1}
            className="scroll-mt-20 grid grid-cols-3 sm:grid-cols-6 gap-1 rounded-xl bg-muted p-1 outline-none"
          >
            {secoes.map(([nome, Icon]) => (
              <button
                key={nome}
                aria-current={aba === nome ? "page" : undefined}
                onClick={() => {
                  F("");
                  mudar(nome);
                }}
                className={`flex items-center justify-center flex-col sm:flex-row gap-1 sm:gap-2 py-2.5 rounded-lg text-[11px] sm:text-sm font-medium transition-all ${aba === nome ? "bg-card text-foreground shadow-sm ring-1 ring-border/60 dark:bg-secondary [&_svg]:text-primary" : "text-muted-foreground hover:text-foreground hover:bg-card/50"}`}
              >
                <Icon aria-hidden size={17} />
                {viaPlay && nome==="Serviços"?"Benefício":nome}
              </button>
            ))}
          </nav>
          {aba !== "Pedidos" &&
            pedidos.some((p) => p.estado === "entregue" && p.arquivo_nome) && (
              <button
                className="text-sm text-primary font-medium underline flex items-center gap-2"
                onClick={() => navegar("Pedidos")}
              >
                <FileText className="size-4" />
                Ver documentos entregues em Pedidos
              </button>
            )}
          {!viaPlay && suspenso && (
            <section
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100 p-4 sm:p-5 flex gap-3"
            >
              <CircleAlert className="size-5 shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-2 min-w-0">
                <h2 className="font-semibold">
                  {falhou
                    ? "Pagamento da assinatura não realizado"
                    : "Assinatura sem confirmação de pagamento"}
                </h2>
                <p className="text-sm">
                  As consultas automáticas e manuais do DJEN estão suspensas.
                  Seus processos e as publicações anteriores continuam
                  disponíveis.
                </p>
                <p className="text-sm">
                  {q.data.falhaFinal
                    ? "A assinatura foi encerrada. Contrate um novo plano para retomar as consultas."
                    : "Após a confirmação do pagamento, você poderá atualizar a carteira ou aguardar a próxima consulta diária."}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {r ? (
                    <>
                      <Button
                        disabled={m.isPending}
                        onClick={() =>
                          m.mutate({ acao: "regularizar", id: r.id })
                        }
                      >
                        Ver fatura na Stripe
                      </Button>
                      <Button
                        variant="outline"
                        disabled={m.isPending}
                        onClick={() =>
                          m.mutate({ acao: "verificar-plano", id: r.id })
                        }
                      >
                        Verificar pagamento
                      </Button>
                    </>
                  ) : (
                    <Button onClick={() => navegar("Assinatura")}>
                      Ver assinatura
                    </Button>
                  )}
                </div>
                {m.data?.aviso && (
                  <p className="text-sm" role="status">
                    {m.data.aviso}
                  </p>
                )}
              </div>
            </section>
          )}
          <div hidden={aba !== "Curadoria"}>{children}</div>
        </>
      )}
      {q.isError && (
        <p role="alert">
          Falha ao atualizar. Os dados exibidos podem estar desatualizados.
        </p>
      )}
      <div
        hidden={
          !cliente && aba !== "Assinatura" && (aba !== "Carteira" || !!ativo)
        }
        className="rounded-xl border bg-card shadow-sm p-5 sm:p-6 space-y-3"
      >
        {viaPlay ? <><PlayPlan plan={r} enabled={q.data.playDisponivel} demo={q.data.demonstracao}/>{ativo&&!cliente&&!q.data.demonstracao&&<Avisos/>}</> : <>
        <h2 className="text-lg font-semibold">
          Plano mensal · {live ? "Cobrança recorrente" : "Teste Stripe"}
        </h2>
        <p>
          <strong>R$ 49,99 por mês</strong> · Até 500 processos com
          acompanhamento diário do DJEN.
        </p>
        <p className="text-sm">
          {r
            ? suspenso && ["active", "trialing"].includes(r.estado)
              ? "Aguardando confirmação"
              : nomes[r.estado] || r.estado
            : primeira
              ? "Primeiros 30 dias gratuitos."
              : "Nova assinatura com cobrança imediata."}{" "}
          {ativo &&
            r?.proxima &&
            " · Fim do ciclo em " + data(new Date(r.proxima))}
        </p>
        {!cliente && (
          <p className="text-sm">
            {live
              ? "A assinatura será renovada mensalmente até o cancelamento."
              : "Use cartão de teste."}{" "}
            Os serviços avulsos são pagos separadamente, após sua confirmação.
          </p>
        )}
        <Documentos />
        {!cliente && ativo && live && <Avisos />}
        <div className="flex flex-wrap gap-2">
          {!cliente && (!r || r.estado === "pendente") && (
            <Button
              disabled={m.isPending}
              onClick={() => m.mutate({ acao: "assinar", primeira })}
            >
              {r ? "Retomar cadastro" : "Cadastrar cartão e assinar"}
            </Button>
          )}
          {r && r.estado !== "pendente" && (
            <Button
              variant="outline"
              disabled={m.isPending}
              onClick={() => m.mutate({ acao: "faturas", id: r.id })}
            >
              Últimas 12 faturas
            </Button>
          )}
          {r && (
            <Button
              variant="outline"
              disabled={m.isPending}
              onClick={() => {
                if (
                  confirm(
                    live
                      ? "Cancelar agora? O acompanhamento será interrompido imediatamente."
                      : "Cancelar imediatamente a assinatura de teste desta conta?",
                  )
                )
                  m.mutate({ acao: "cancelar", id: r.id });
              }}
            >
              Cancelar assinatura
            </Button>
          )}
          <Button variant="outline" onClick={() => void q.refetch()}>
            Atualizar
          </Button>
        </div>
        {m.data?.faturas?.map((f: any, i: number) => (
          <p key={i}>
            {data(new Date(f.data * 1000))} · {reais(f.valor)} ·{" "}
            {nomes[f.status] || f.status}
          </p>
        ))}</>}
      </div>
      {m.isPending && m.variables?.acao === "comprar" && (
        <p role="status">Confirmando o pagamento. Não repita a solicitação.</p>
      )}
      {m.isError && m.variables?.acao !== "importar" && (
        <p role="alert" className="text-destructive">
          {m.error.message}
        </p>
      )}
      {!cliente && (
        <>
          {aba === "Publicações" && <PublicacoesCliente {...publicacoes} />}
          <div hidden={aba !== "Carteira"} className="space-y-4">
            <div className="flex gap-3 flex-wrap justify-between items-center">
              <h2 className="font-semibold text-xl">Carteira</h2>
              {processos.length > 0 && (
                <div className="relative w-full sm:w-72 sm:ml-auto order-last sm:order-none">
                  <Search
                    aria-hidden
                    className="absolute top-2.5 left-3 size-4 text-muted-foreground"
                  />
                  <Input
                    className="pl-9 bg-card"
                    aria-label="Buscar número ou apelido"
                    placeholder="Buscar número ou apelido"
                    value={busca}
                    onChange={(e) => B(e.target.value)}
                  />
                </div>
              )}
              {ativo &&
                processos.length > 0 &&
                processos.length < LIMITE_CARTEIRA && (
                  <Button
                    variant="outline"
                    aria-expanded={cadastrando}
                    onClick={() => cadastrar(!cadastrando)}
                  >
                    {cadastrando ? (
                      "Fechar cadastro"
                    ) : (
                      <>
                        <Plus size={16} className="mr-2" />
                        Novo processo
                      </>
                    )}
                  </Button>
                )}
            </div>
            {!ativo && !suspenso && (
              <p className="text-sm">
                Ative o plano para cadastrar processos, receber novas consultas
                e contratar serviços.
              </p>
            )}
            {ativo && (
              <ImportarCarteira
                processos={processos}
                ocupado={m.isPending}
                enviar={async (itens) => {
                  const resposta = await m.mutateAsync({
                    acao: "importar",
                    itens,
                  });
                  return resposta.inseridos;
                }}
              />
            )}
            {ativo &&
              processos.length < LIMITE_CARTEIRA &&
              (cadastrando || !processos.length) && (
                <form
                  className="grid gap-3 md:grid-cols-[1fr_1fr_auto] bg-card border rounded-xl p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    m.mutate({ acao: "cadastrar", numero, apelido });
                  }}
                >
                  <Input
                    aria-label="Número CNJ"
                    placeholder="Número CNJ"
                    className="w-full"
                    required
                    value={numero}
                    onChange={(e) => N(e.target.value)}
                  />
                  <Input
                    aria-label="Apelido"
                    placeholder="Apelido opcional"
                    className="w-full"
                    value={apelido}
                    maxLength={200}
                    onChange={(e) => A(e.target.value)}
                  />
                  <Button disabled={m.isPending || !numeroPortal(numero)}>
                    <Plus size={16} className="mr-2" /> Cadastrar processo
                  </Button>
                </form>
              )}
            {ativo && monitorados.length > 0 && (
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3 text-sm">
                <p className="flex items-center gap-2 font-semibold text-foreground">
                  <Newspaper aria-hidden className="size-4 text-primary" />{" "}
                  Publicações do DJEN
                </p>
                <p className="text-muted-foreground">
                  Consulta diária às 3h, com novas tentativas às 4h e às 5h para
                  processos pendentes (horário de Brasília). A consulta
                  automática funciona com o painel fechado.
                </p>
                <div className="flex flex-wrap gap-2 items-center">
                  {diario.isPending ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        parar.current = true;
                        informar("Parando após a consulta em andamento…");
                      }}
                    >
                      Interromper
                    </Button>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => diario.mutate({ lista: monitorados })}
                      >
                        Atualizar carteira · {monitorados.length}
                      </Button>
                      {!!falhas.length && (
                        <Button
                          variant="outline"
                          onClick={() => diario.mutate({ lista: falhas })}
                        >
                          Repetir falhas · {falhas.length}
                        </Button>
                      )}
                    </>
                  )}
                </div>
                {andamento && <p role="status">{andamento}</p>}
                {diario.isPending && (
                  <p>
                    Mantenha esta página aberta durante a atualização manual.
                  </p>
                )}
              </div>
            )}
            <div className="space-y-3">
              {!lista.length && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  {processos.length
                    ? "Nenhum processo encontrado para essa busca."
                    : "Sua carteira ainda está vazia."}
                </p>
              )}
              {lista.map((p) => (
                <article
                  key={p.id}
                  className="space-y-4 bg-card border rounded-xl shadow-sm p-4 sm:p-5 transition-shadow hover:shadow-md"
                >
                  <div className="flex gap-3 items-start">
                    <div className="rounded-xl bg-accent text-primary p-2.5 hidden sm:block">
                      <BriefcaseBusiness size={21} />
                    </div>
                    <div>
                      <h3 className="font-semibold">
                        {p.apelido || "Processo"}
                      </h3>
                      <p className="text-sm text-muted-foreground font-mono tabular-nums">
                        {cnjRelatorio(p.numero)}
                      </p>
                    </div>
                    <span
                      className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full text-xs font-medium px-2.5 py-1 ${p.djen_pausado || !ativo ? "bg-muted text-muted-foreground" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"}`}
                    >
                      <span
                        aria-hidden
                        className="h-1.5 w-1.5 rounded-full bg-current"
                      />
                      {p.djen_pausado
                        ? "Pausado"
                        : ativo
                          ? "Ativo"
                          : suspenso
                            ? "Suspenso"
                            : "Sem plano ativo"}
                    </span>
                  </div>
                  <div className="text-sm space-y-1">
                    {p.ultima_publicacao && (
                      <p className="font-medium">
                        Publicação mais recente · {p.ultima_publicacao}
                      </p>
                    )}
                    {ativo && !p.djen_pausado && (
                      <p
                        className={
                          p.falhou
                            ? "text-destructive"
                            : "text-muted-foreground"
                        }
                      >
                        {p.tentativa
                          ? (p.falhou
                              ? "Consulta inconclusiva"
                              : "DJEN consultado") +
                            " · " +
                            new Date(p.tentativa).toLocaleString("pt-BR", {
                              timeZone: "America/Sao_Paulo",
                              dateStyle: "short",
                              timeStyle: "short",
                            })
                          : "Aguardando consulta do DJEN"}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        D(aberto === String(p.id) ? "" : String(p.id))
                      }
                    >
                      <Newspaper size={15} className="mr-2" /> Ver histórico
                      DJEN
                    </Button>
                    {ativo && !p.djen_pausado && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={diario.isPending}
                        onClick={() => diario.mutate({ lista: [p] })}
                      >
                        {diario.isPending &&
                        !diario.variables.historico &&
                        diario.variables?.lista.length === 1 &&
                        diario.variables.lista[0].id === p.id
                          ? "Consultando…"
                          : "Atualizar DJEN"}
                      </Button>
                    )}
                    {ativo && !p.djen_pausado && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={diario.isPending}
                        onClick={() =>
                          diario.mutate({ lista: [p], historico: true })
                        }
                      >
                        {diario.isPending &&
                        diario.variables.historico &&
                        diario.variables.lista[0].id === p.id
                          ? "Buscando histórico…"
                          : "Buscar últimos 90 dias"}
                      </Button>
                    )}
                    {ativo && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={m.isPending}
                          onClick={() => {
                            const apelido = prompt(
                              "Alterar apelido",
                              p.apelido || "",
                            );
                            if (apelido !== null)
                              m.mutate({
                                acao: "editar",
                                processo: p.id,
                                apelido,
                              });
                          }}
                        >
                          Editar apelido
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={m.isPending}
                          onClick={() =>
                            m.mutate({
                              acao: "pausar",
                              processo: p.id,
                              pausa: !p.djen_pausado,
                            })
                          }
                        >
                          {p.djen_pausado ? "Retomar" : "Pausar"}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            anexar(null);
                            I("");
                            F("");
                            S(String(p.id));
                            navegar("Serviços");
                          }}
                        >
                          {viaPlay?"Curadoria gratuita":"Solicitar serviço"}
                        </Button>
                      </>
                    )}
                  </div>
                  {diario.variables?.lista.length === 1 &&
                    diario.variables.lista[0].id === p.id && (
                      <p role="status" className="text-sm">
                        {andamento}
                      </p>
                    )}
                  {aberto === String(p.id) && (
                    <PublicacoesCliente
                      {...publicacoes}
                      processo={String(p.id)}
                    />
                  )}
                </article>
              ))}
            </div>
          </div>
          <div
            hidden={aba !== "Serviços"}
            className="bg-card p-4 sm:p-6 rounded-xl border shadow-sm space-y-4"
          >
            <h2 id="servicos" className="font-semibold text-xl">
              {viaPlay?"Curadoria incluída":"Serviços avulsos"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {viaPlay?"Selecione um processo para conferir a disponibilidade da curadoria gratuita.":"Serviços adicionais são cobrados separadamente."}
            </p>
            {ativo && usadas && curadoria && <div className="rounded-xl border bg-accent/40 p-4 text-sm">
              <strong>Curadoria gratuita · {usadas.length} de 2 utilizadas</strong>
              <p>Uma solicitação por processo, em até dois processos diferentes por conta. O benefício não se renova a cada mês.</p>
              {usadas.length>0 && <p className="break-words">Processos atendidos pelo benefício · {usadas.map(n=>cnjRelatorio(n)).join(", ")}</p>}
              {!viaPlay && escolhido && !gratis(curadoria) && <p>Para este processo, uma nova curadoria é um serviço à parte.</p>}
            </div>}
            {(!ativo || !processos.length) && (
              <Button
                onClick={() => navegar(ativo ? "Carteira" : "Assinatura")}
              >
                {ativo ? "Cadastrar processo" : "Ver assinatura"}
              </Button>
            )}
            <select
              aria-label="Processo para o serviço"
              className="border rounded-lg p-2 w-full min-w-0 bg-background"
              value={selecionado}
              onChange={(e) => {
                anexar(null);
                I("");
                F("");
                S(e.target.value);
              }}
            >
              <option value="">Escolha um processo</option>
              {processos.map((p) => (
                <option key={p.id} value={p.id}>
                  {cnjRelatorio(p.numero)} · {p.apelido}
                </option>
              ))}
            </select>
            <textarea
              className="border rounded-lg p-2 w-full min-w-0 bg-background"
              rows={3}
              placeholder="Instruções para o serviço (opcional)"
              maxLength={2000}
              value={instrucoes}
              onChange={(e) => I(e.target.value)}
            />
            {ativo && escolhido && (
              <AnexoCliente
                orcamento={servicos.some((s) => s.negociar)}
                arquivo={anexo}
                selecionar={anexar}
              />
            )}
            {!viaPlay && pedidos.some(
              (o) => o.estado === "pendente" && o.numero === escolhido?.numero,
            ) && (
              <Button variant="outline" onClick={() => navegar("Pedidos")}>
                Ver pagamentos pendentes
              </Button>
            )}
            {foco && (
              <div className="flex gap-2 flex-wrap items-center justify-between text-sm">
                <span>Curadoria da publicação selecionada</span>
                <Button variant="outline" size="sm" onClick={() => F("")}>
                  Ver todos os serviços
                </Button>
              </div>
            )}
            {servicos
              .filter((s) => (!viaPlay || gratis(s)) && (!foco || s.id === foco))
              .map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 justify-between flex-wrap border-t pt-4"
                >
                  <span>
                    {s.nome} ·{" "}
                    {gratis(s) ? "Grátis · R$ 0,00" : s.negociar
                      ? "Preço a combinar no chat"
                      : s.valor
                        ? reais(s.valor)
                        : "Indisponível"}
                    {!viaPlay && s.observacao && (
                      <small className="block whitespace-pre-wrap break-words text-muted-foreground mt-1">
                        {s.observacao}
                      </small>
                    )}
                  </span>
                  {s.negociar || gratis(s) ? (
                    <SolicitarOrcamento
                      gratuita={gratis(s)}
                      key={ativo ? "vigente" : "bloqueado"}
                      live={live}
                      servico={s}
                      processo={escolhido}
                      instrucoes={instrucoes}
                      arquivo={anexo}
                      limpar={() => {
                        anexar(null);
                        I("");
                      }}
                      bloqueado={
                        !ativo ||
                        !!erroAnexo(anexo) ||
                        m.isPending ||
                        pedidos.some(
                          (o) =>
                            o.numero === escolhido?.numero &&
                            o.nome === s.nome &&
                            ["pago", "pendente"].includes(o.estado),
                        )
                      }
                    />
                  ) : (
                    <Button
                      variant="outline"
                      disabled={
                        !ativo ||
                        !escolhido ||
                        !!erroAnexo(anexo) ||
                        !s.valor ||
                        m.isPending ||
                        pedidos.some(
                          (o) =>
                            o.numero === escolhido?.numero &&
                            o.nome === s.nome &&
                            (o.estado === "pago" ||
                              (o.estado === "pendente" &&
                                o.vinculado !== false)),
                        )
                      }
                      onClick={(event) => {
                        if (!escolhido || !s.valor) return;
                        origem.current = event.currentTarget;
                        pagamento.limpar();
                        revisar({
                          live,
                          processo: escolhido,
                          arquivo: anexo,
                          servico: s.id,
                          observacao: s.observacao,
                          nome: s.nome,
                          valor: s.valor,
                          instrucoes,
                          id: crypto.randomUUID(),
                        });
                      }}
                    >
                      Solicitar e pagar
                    </Button>
                  )}
                </div>
              ))}
            <AlertDialog
              open={!!revisao}
              onOpenChange={(open) => {
                if (!open) revisar(null);
              }}
            >
              {revisao && (
                <AlertDialogContent
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    origem.current?.focus();
                  }}
                  className="w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl sm:rounded-2xl grid-cols-1 p-0 gap-0 shadow-2xl"
                >
                  <div className="space-y-4 p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold tracking-widest text-primary">
                        PRAZZO
                      </span>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
                        {live ? "Pagamento real" : "Modo de teste"}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <AlertDialogTitle className="text-xl">
                        Confirmar solicitação
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Confira o serviço e o processo.{" "}
                        {live
                          ? pagamento.pix ? "Gere o código e abra o QR Code na aba Pedidos." : "Ao confirmar, você autoriza a cobrança no cartão cadastrado."
                          : "Esta simulação não gera cobrança real."}
                      </AlertDialogDescription>
                    </div>
                    <div className="rounded-xl border bg-muted/40 p-4 space-y-3 text-sm">
                      <div className="flex items-start gap-3">
                        <FileText
                          aria-hidden
                          className="mt-0.5 size-5 shrink-0 text-primary"
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="font-semibold break-words">
                            {revisao.nome}
                          </p>
                          {revisao.processo.apelido && (
                            <p className="break-words">
                              {revisao.processo.apelido}
                            </p>
                          )}
                          <p className="text-xs tabular-nums text-muted-foreground break-words">
                            {cnjRelatorio(revisao.processo.numero)}
                          </p>
                        </div>
                      </div>
                      {revisao.arquivo && (
                        <p className="text-sm break-words">
                          <strong>Documento para o atendimento</strong> ·{" "}
                          {revisao.arquivo.name}
                        </p>
                      )}
                      {revisao.observacao && (
                        <p className="text-sm whitespace-pre-wrap break-words">
                          {revisao.observacao}
                        </p>
                      )}
                      {revisao.instrucoes.trim() && (
                        <div className="border-t pt-3">
                          <p className="text-xs text-muted-foreground mb-1">
                            Instruções
                          </p>
                          <p className="whitespace-pre-wrap break-words">
                            {revisao.instrucoes}
                          </p>
                        </div>
                      )}
                    </div>
                    {pixAtivo ? pagamento.campos : <div className="flex items-center gap-3 text-sm">
                      <CreditCard
                        aria-hidden
                        className="size-5 shrink-0 text-muted-foreground"
                      />
                      <div>
                        Cartão cadastrado
                        <p className="text-xs text-muted-foreground">
                          Pagamento único, separado da mensalidade
                        </p>
                      </div>
                    </div>}
                    <div className="flex items-center justify-between border-t pt-4">
                      <span className="text-sm font-medium">
                        {live ? "Total a pagar" : "Total da simulação"}
                      </span>
                      <strong className="text-xl tabular-nums">
                        {reais(revisao.valor)}
                      </strong>
                    </div>
                    {(revisao.live !== live ||
                      !ativo ||
                      !servicos.some(
                        (s) =>
                          s.id === revisao.servico &&
                          s.valor === revisao.valor &&
                          s.observacao === revisao.observacao,
                      )) && (
                      <p role="alert" className="text-sm text-destructive">
                        As condições mudaram. Cancele e confira o preço
                        atualizado.
                      </p>
                    )}
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                      <AlertDialogCancel className="mt-0">
                        Cancelar
                      </AlertDialogCancel>
                      <AlertDialogAction
                        className="sm:flex-1"
                        disabled={
                          m.isPending ||
                          !pagamento.valido || revisao.live !== live ||
                          !ativo ||
                          !servicos.some(
                            (s) =>
                              s.id === revisao.servico &&
                              s.valor === revisao.valor &&
                              s.observacao === revisao.observacao,
                          )
                        }
                        onClick={() =>
                          m.mutate({
                            ...revisao,
                            acao: "comprar", pix: pagamento.pix,
                            processo: revisao.processo.id,
                          })
                        }
                      >
                        <ShieldCheck aria-hidden className="size-4 mr-2" />
                        {live
                          ? pagamento.pix ? "Gerar Pix" : `Pagar ${reais(revisao.valor)}`
                          : "Simular pagamento"}
                      </AlertDialogAction>
                    </div>
                  </div>
                </AlertDialogContent>
              )}
            </AlertDialog>
          </div>
        </>
      )}
      <div hidden={!cliente && aba !== "Pedidos"} className="space-y-4">
        {m.variables?.acao === "comprar" &&
          m.data?.pedido &&
          !pedidos.some((o) => o.id === m.data.pedido) && (
            <AvisoPagamento resultado={m.data.resultado} live={live} />
          )}
        <h2 className="font-semibold text-lg">Pedidos de serviços</h2>
        {!pedidos.length && !m.data?.pedido && (
          <p className="text-sm">Nenhum pedido.</p>
        )}
        {[...pedidos]
          .sort(
            (a, b) =>
              Number(b.id === m.data?.pedido) - Number(a.id === m.data?.pedido),
          )
          .map((o) => (
            <article
              className="rounded-xl border bg-card p-5 space-y-2"
              key={o.id}
            >
              <p>
                {o.nome} · {reais(o.valor)}{" "}
                {o.estado === "pago" && "· Aguardando entrega"}
              </p>
              <p className="text-sm">
                {data(new Date(o.criado))} · {cnjRelatorio(o.numero)} ·{" "}
                {o.apelido}
              </p>
              {(!viaPlay || o.estado !== "pendente") && (aba === "Pedidos" || cliente) && (
                <SituacaoPedido
                  automatico={
                    m.data?.pedido === o.id && m.data.resultado === "recusado"
                  }
                  pedido={o}
                  live={live}
                  url={url}
                  cliente={cliente}
                  ocupado={m.isPending}
                  cancelar={() =>
                    m.mutate({ acao: "cancelar-pedido", id: o.id })
                  }
                />
              )}
              {o.observacao && (
                <p className="text-sm whitespace-pre-wrap break-words">
                  {o.observacao}
                </p>
              )}
              {o.instrucoes && (
                <p className="whitespace-pre-wrap break-words">
                  Instruções · {o.instrucoes}
                </p>
              )}
              {cliente && o.estado === "pago" && (
                <details>
                  <summary>Consultar publicações deste pedido</summary>
                  <Diario id={o.id} cliente={cliente} />
                </details>
              )}
              {o.anexo_nome ? (
                <DocumentoEntregue
                  pedido={{
                    ...o,
                    arquivo_nome: o.anexo_nome,
                    arquivo_bytes: o.anexo_bytes,
                  }}
                  recebido
                  url={url}
                />
              ) : (
                !cliente &&
                o.estado === "pago" && (
                  <ComplementarPedido id={o.id} url={url} live={live} />
                )
              )}
              {o.resposta && (
                <p className="whitespace-pre-wrap break-words">{o.resposta}</p>
              )}
              {o.estado === "entregue" && o.arquivo_nome && (
                <DocumentoEntregue pedido={o} url={url} />
              )}
              {cliente &&
                o.estado === "pago" &&
                (destinatario ? (
                  <EntregaPedido
                    pedido={o}
                    cliente={destinatario}
                    url={url}
                    live={live}
                  />
                ) : (
                  <p>Aguardando identificação do destinatário.</p>
                ))}
            </article>
          ))}
      </div>
    </section>
  );
}
