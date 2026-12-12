import { CreditCard, ShieldCheck, FileText } from "lucide-react";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel, AlertDialogAction } from "./ui/alert-dialog";
import { useState, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { cnjRelatorio } from "@shared/relatorios";
import { numeroPortal } from "@shared/portal";

type Servico = { id: string; nome: string; valor: number | null };
type Pedido = {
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
};
type Dados = {
  ativo: boolean;
  primeira: boolean;
  plano?: { id: string; estado: string; proxima: string };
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

export function Catalogo<T extends { id: string; nome: string }>({
  usuarios,
  abrir,
}: {
  usuarios: T[];
  abrir: (u: T) => void;
}) {
  const q = useQuery<{
    ativo: boolean;
    servicos: Servico[];
    fila: { cliente_id: string; total: number }[];
  }>({
    queryKey: ["catalogo"],
    queryFn: () => get(api),
    staleTime: 0,
    refetchInterval: 60000,
  });
  const [nome, N] = useState(""),
    [preco, P] = useState("");
  const valor = Math.round(Number(preco.replace(",", ".")) * 100);
  const m = useMutation({
    mutationFn: (s: { nome: string; valor: number | null }) =>
      post(api, { acao: "catalogo", ...s }),
    onSuccess: () => {
      N("");
      P("");
      void q.refetch();
    },
  });
  if (q.isLoading) return <p role="status">Carregando serviços e pedidos…</p>;
  if (q.isError || !q.data?.ativo || !Array.isArray(q.data.servicos) || !Array.isArray(q.data.fila))
    return <section className="rounded border p-4 space-y-2">
      <h3 className="font-semibold">Serviços avulsos</h3>
      <p role="alert">Não foi possível carregar o catálogo de serviços e os pedidos.</p>
      <Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>Tentar novamente</Button>
    </section>;
  return (
    <section className="border rounded p-4 space-y-3">
      <h3 className="font-semibold">Serviços avulsos · Todos os assinantes</h3>
      <p className="text-sm">
        O preço vale para novos pedidos. Sem preço, o serviço fica indisponível.
      </p>
      {q.data.servicos.map((s) => (
        <div className="flex flex-wrap items-center gap-2" key={s.id}>
          <span className="flex-1">
            {s.nome} · {s.valor ? reais(s.valor) : "Sem preço"}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              N(s.nome);
              P(s.valor ? (s.valor / 100).toFixed(2) : "");
            }}
          >
            Definir preço
          </Button>
          {s.valor && (
            <Button
              size="sm"
              variant="outline"
              disabled={m.isPending}
              onClick={() => m.mutate({ nome: s.nome, valor: null })}
            >
              Suspender
            </Button>
          )}
        </div>
      ))}
      <form
        className="flex gap-2 flex-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate({ nome: nome.trim(), valor: preco ? valor : null });
        }}
      >
        <Input
          className="w-56"
          placeholder="Nome do serviço"
          aria-label="Nome do serviço"
          minLength={2}
          maxLength={100}
          required
          value={nome}
          onChange={(e) => N(e.target.value)}
        />
        <Input
          className="w-32"
          placeholder="Preço R$"
          aria-label="Preço em reais"
          inputMode="decimal"
          pattern="[0-9]+([.,][0-9]{1,2})?"
          value={preco}
          onChange={(e) => P(e.target.value)}
        />
        <Button
          disabled={
            m.isPending || (!!preco && !(valor >= 100 && valor <= 99999999))
          }
        >
          Salvar serviço
        </Button>
      </form>
      {m.isError && <p role="alert">{m.error.message}</p>}
      <h3 className="font-semibold">Pedidos pagos para entregar</h3>
      {!q.data.fila.length && (
        <p className="text-sm">Nenhuma entrega pendente.</p>
      )}
      {q.data.fila.map((f) => {
        const u = usuarios.find((x) => x.id === f.cliente_id);
        return (
          u && (
            <Button key={u.id} variant="outline" onClick={() => abrir(u)}>
              {u.nome} · {f.total}
            </Button>
          )
        );
      })}
    </section>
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
export function StripePortal({ cliente }: { cliente?: string }) {
  const url = api + (cliente ? "?cliente=" + cliente : "");
  const origem = useRef<HTMLButtonElement | null>(null);
  const [revisao, revisar] = useState<{
    processo: Processo;
    servico: string;
    nome: string;
    valor: number;
    instrucoes: string;
    id: string;
  } | null>(null);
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
  const m = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const r = await post(url, body);
      if (r.url) window.location.assign(r.url);
      if (r.secret) {
        const stripe = await (
          await import("@stripe/stripe-js")
        ).loadStripe(r.publica);
        if (!stripe)
          throw Error("Não foi possível abrir a confirmação da Stripe.");
        const result = await stripe.confirmCardPayment(r.secret, {
          payment_method: r.metodo,
        });
        if (result.error)
          throw Error(result.error.message || "Pagamento não confirmado.");
      }
      return r;
    },
    onSuccess: (_, b) => {
      if (b.acao === "cadastrar") {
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
  if (q.isError)
    return (
      <p role="alert">
        Não foi possível consultar o plano. Tente atualizar a página.
      </p>
    );
  if (!q.data?.ativo) return null;
  const { plano: r, primeira, processos, servicos, pedidos } = q.data;
  const ativo = r && ["active", "trialing"].includes(r.estado);
  const escolhido = processos.find((p) => String(p.id) === selecionado);
  return (
    <section className="space-y-5">
      <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
        <h2 className="text-lg font-semibold">Plano mensal · Teste Stripe</h2>
        <p>
          <strong>R$ 49,99 por mês</strong> · Processos ilimitados com
          acompanhamento diário do DJEN.
        </p>
        <p className="text-sm">
          {r
            ? nomes[r.estado] || r.estado
            : primeira
              ? "Primeiros 30 dias gratuitos."
              : "Nova assinatura com cobrança imediata."}{" "}
          {r?.proxima && " · Fim do ciclo em " + data(new Date(r.proxima))}
        </p>
        {!cliente && (
          <p className="text-sm">
            Use cartão de teste. O cartão da assinatura será usado para os
            serviços que você confirmar separadamente.
          </p>
        )}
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
                    "Cancelar imediatamente a assinatura de teste desta conta?",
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
        ))}
      </div>
      {m.isError && (
        <p role="alert" className="text-destructive">
          {m.error.message}
        </p>
      )}
      {!cliente && (
        <>
          <h2 className="font-semibold text-xl">
            Minha carteira ({processos.length})
          </h2>
          {!ativo && (
            <p className="text-sm">
              Ative o plano para cadastrar processos, receber novas consultas e
              contratar serviços.
            </p>
          )}
          {ativo && (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                m.mutate({ acao: "cadastrar", numero, apelido });
              }}
            >
              <Input
                aria-label="Número CNJ"
                placeholder="Número CNJ"
                className="w-64"
                required
                value={numero}
                onChange={(e) => N(e.target.value)}
              />
              <Input
                aria-label="Apelido"
                placeholder="Apelido opcional"
                className="w-56"
                value={apelido}
                maxLength={200}
                onChange={(e) => A(e.target.value)}
              />
              <Button disabled={m.isPending || !numeroPortal(numero)}>
                Cadastrar processo
              </Button>
            </form>
          )}
          <p className="text-sm">
            Os processos ativos entram na próxima consulta diária. Pausar mantém
            o histórico.
          </p>
          {processos.length > 5 && (
            <Input
              placeholder="Buscar número ou apelido"
              value={busca}
              onChange={(e) => B(e.target.value)}
            />
          )}
          <div className="max-h-96 overflow-auto divide-y">
            {processos
              .filter(
                (p) =>
                  (p.apelido || "")
                    .toLowerCase()
                    .includes(busca.toLowerCase()) ||
                  p.numero.includes(busca) ||
                  cnjRelatorio(p.numero).includes(busca),
              )
              .map((p) => (
                <article key={p.id} className="space-y-2 py-3">
                  <p>
                    {p.apelido} · {cnjRelatorio(p.numero)}{" "}
                    {p.djen_pausado && " · Pausado"}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        D(aberto === String(p.id) ? "" : String(p.id))
                      }
                    >
                      Publicações DJEN
                    </Button>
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
                            I("");
                            S(String(p.id));
                            document
                              .getElementById("servicos")
                              ?.scrollIntoView();
                          }}
                        >
                          Solicitar serviço
                        </Button>
                      </>
                    )}
                  </div>
                  {aberto === String(p.id) && <Diario id={String(p.id)} />}
                </article>
              ))}
          </div>
          <h2 id="servicos" className="font-semibold text-xl">
            Serviços avulsos
          </h2>
          <select
            aria-label="Processo para o serviço"
            className="border rounded p-2 w-full bg-background"
            value={selecionado}
            onChange={(e) => {
              I("");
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
            className="border rounded p-2 w-full bg-background"
            rows={3}
            placeholder="Instruções para o serviço (opcional)"
            maxLength={2000}
            value={instrucoes}
            onChange={(e) => I(e.target.value)}
          />
          {servicos.map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-2 justify-between flex-wrap"
            >
              <span>
                {s.nome} · {s.valor ? reais(s.valor) : "Indisponível"}
              </span>
              <Button
                variant="outline"
                disabled={
                  !ativo ||
                  !escolhido ||
                  !s.valor ||
                  m.isPending ||
                  pedidos.some(
                    (o) =>
                      o.numero === escolhido?.numero &&
                      o.nome === s.nome &&
                      o.estado === "pago",
                  )
                }
                onClick={(event) => {
                  if (!escolhido || !s.valor) return;
                  origem.current = event.currentTarget;
                  revisar({
                    processo: escolhido, servico: s.id, nome: s.nome,
                    valor: s.valor, instrucoes, id: crypto.randomUUID(),
                  });
                }}
              >
                Solicitar e pagar
              </Button>
            </div>
          ))}
          <AlertDialog open={!!revisao} onOpenChange={(open) => { if (!open) revisar(null); }}>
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
                    <span className="text-xs font-bold tracking-widest text-primary">PRAZZO</span>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">Modo de teste</span>
                  </div>
                  <div className="space-y-1">
                    <AlertDialogTitle className="text-xl">Confirmar solicitação</AlertDialogTitle>
                    <AlertDialogDescription>
                      Confira o serviço e o processo. Esta simulação não gera cobrança real.
                    </AlertDialogDescription>
                  </div>
                  <div className="rounded-xl border bg-muted/40 p-4 space-y-3 text-sm">
                    <div className="flex items-start gap-3">
                      <FileText aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
                      <div className="min-w-0 space-y-1">
                        <p className="font-semibold break-words">{revisao.nome}</p>
                        {revisao.processo.apelido && <p className="break-words">{revisao.processo.apelido}</p>}
                        <p className="text-xs tabular-nums text-muted-foreground break-words">{cnjRelatorio(revisao.processo.numero)}</p>
                      </div>
                    </div>
                    {revisao.instrucoes.trim() && (
                      <div className="border-t pt-3">
                        <p className="text-xs text-muted-foreground mb-1">Instruções</p>
                        <p className="whitespace-pre-wrap break-words">{revisao.instrucoes}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <CreditCard aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                    <div>Cartão cadastrado<p className="text-xs text-muted-foreground">Pagamento único, separado da mensalidade</p></div>
                  </div>
                  <div className="flex items-center justify-between border-t pt-4">
                    <span className="text-sm font-medium">Total da simulação</span>
                    <strong className="text-xl tabular-nums">{reais(revisao.valor)}</strong>
                  </div>
                  {(!ativo || !servicos.some(s => s.id === revisao.servico && s.valor === revisao.valor)) && (
                    <p role="alert" className="text-sm text-destructive">As condições mudaram. Cancele e confira o preço atualizado.</p>
                  )}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <AlertDialogCancel className="mt-0">Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      className="sm:flex-1"
                      disabled={m.isPending || !ativo || !servicos.some(s => s.id === revisao.servico && s.valor === revisao.valor)}
                      onClick={() => m.mutate({ ...revisao, acao: "comprar", processo: revisao.processo.id })}
                    >
                      <ShieldCheck aria-hidden className="size-4 mr-2" />
                      Simular pagamento
                    </AlertDialogAction>
                  </div>
                </div>
              </AlertDialogContent>
            )}
          </AlertDialog>
          {m.variables?.acao === "comprar" && (
            <p role="status">
              {m.isError
                ? m.error.message
                : m.isPending
                  ? "Processando…"
                  : "Confira abaixo a confirmação da Stripe. Não repita o pagamento."}
            </p>
          )}
        </>
      )}
      <h2 className="font-semibold text-lg">Pedidos de serviços</h2>
      {!pedidos.length && <p className="text-sm">Nenhum pedido.</p>}
      {pedidos.map((o) => (
        <article className="rounded border p-3 space-y-2" key={o.id}>
          <p>
            {o.nome} · {reais(o.valor)} · {nomes[o.estado]}
          </p>
          <p className="text-sm">
            {data(new Date(o.criado))} · {cnjRelatorio(o.numero)} · {o.apelido}
          </p>
          {!cliente && o.estado === "pendente" && (
            <Button
              variant="outline"
              size="sm"
              disabled={m.isPending}
              onClick={() => {
                if (
                  confirm(
                    "Cancelar a tentativa de pagamento ainda não concluída?",
                  )
                )
                  m.mutate({ acao: "cancelar-pedido", id: o.id });
              }}
            >
              Cancelar tentativa pendente
            </Button>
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
          {o.resposta && (
            <p className="whitespace-pre-wrap break-words">{o.resposta}</p>
          )}
          {cliente && o.estado === "pago" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const resposta = new FormData(e.currentTarget).get("resposta");
                if (confirm("Publicar a entrega para este cliente?"))
                  m.mutate({ acao: "entregar", id: o.id, resposta });
              }}
            >
              <textarea
                className="border rounded w-full p-2 bg-background"
                placeholder="Texto da entrega ao cliente"
                name="resposta"
                rows={5}
                maxLength={50000}
                required
              />
              <Button disabled={m.isPending}>Entregar ao cliente</Button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}
