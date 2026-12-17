import { Panico } from "./Panico";
import {Perfil} from "./Perfil";
import {Chat} from "./Chat";
import { StripePortal, useAtendimentoLiberado } from "./StripePortal";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth, LogoutButton } from "./AuthGate";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { BrandMark } from "./Logo";
import { useTheme } from "@/lib/theme";
import { Moon, Sun } from "lucide-react";
import { cnjRelatorio } from "@shared/relatorios";
import { numeroPortal } from "@shared/portal";
type Dados = {
  processos: {
    id: number;
    numero: string;
    tribunal: string;
    apelido: string | null;
  }[];
  atualizacoes: {
    id: string;
    processo_id: number;
    titulo: string;
    texto: string;
    publicado_em: string;
  }[];
  solicitacoes: {
    id: string;
    numero: string;
    identificacao: string;
    observacao: string;
    estado: string;
    decisao: string | null;
    criado_em: string;
  }[];
  maisAtualizacoes: boolean;
  maisSolicitacoes: boolean;
};
export function PortalCliente() {
  const atendimento = useAtendimentoLiberado();
  const [nome,nomear]=useState("");
  const { user } = useAuth();
  const { theme, toggle } = useTheme();
  const exibido = nome || user?.nome || "";
  const iniciais = exibido
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  const [pagina, setPagina] = useState(1),
    [pedidos, setPedidos] = useState(1),
    [numero, setNumero] = useState(""),
    [identificacao, setIdentificacao] = useState(""),
    [observacao, setObservacao] = useState("");
  const q = useQuery<Dados>({
    queryKey: ["/api/portal", pagina, pedidos],
    queryFn: async () =>
      (
        await apiRequest(
          "GET",
          `/api/portal?pagina=${pagina}&pedidos=${pedidos}`,
        )
      ).json(),
    staleTime: 0,
    refetchInterval: 60000,
  });
  const solicitar = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/portal/solicitacoes", {
          numero,
          identificacao,
          observacao,
        })
      ).json(),
    onSuccess: () => {
      setNumero("");
      setIdentificacao("");
      setObservacao("");
      setPedidos(1);
      queryClient.invalidateQueries({ queryKey: ["/api/portal"] });
    },
  });
  return (
    <main className="pb-12 [overflow-wrap:anywhere]">
      {atendimento && <Panico/>}
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65">
        <div className="mx-auto max-w-6xl flex items-center gap-2 sm:gap-3 px-4 sm:px-8 py-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandMark size={34} />
            <div className="leading-tight">
              <p className="font-extrabold tracking-tight">PRAZZO</p>
              <p className="hidden sm:block text-xs text-muted-foreground">Área do cliente</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden md:flex items-center gap-2.5 min-w-0 pr-1">
              <span
                aria-hidden
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary"
              >
                {iniciais || "?"}
              </span>
              <div className="min-w-0 text-sm leading-tight">
                <p className="font-semibold truncate max-w-[14rem]">{exibido}</p>
                <p className="text-xs text-muted-foreground truncate max-w-[14rem]">
                  {user?.email}
                </p>
              </div>
            </div>
            {atendimento && <Chat/>}
            <LogoutButton />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              aria-label="Alternar tema"
              className="rounded-full"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-3 py-5 sm:p-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground md:hidden truncate">
            <span className="font-semibold text-foreground">{exibido}</span>
          </p>
          <div className="ml-auto"><Perfil aoSalvar={nomear}/></div>
        </div>
        <StripePortal>
          <div className="space-y-5 [&>section]:bg-card [&>section]:rounded-xl [&>section]:border [&>section]:shadow-sm [&>section]:p-4 sm:[&>section]:p-5 [&_button]:whitespace-normal [&_button]:h-auto [&_button]:py-2">
            {q.isLoading && <p>Carregando sua área…</p>}
            {q.isError && (
              <p role="alert" className="text-destructive">
                {q.error.message}
              </p>
            )}
            <section className="space-y-3">
              <h2 className="text-xl font-semibold">
                Processos compartilhados pela curadoria (
                {q.data?.processos.length ?? 0})
              </h2>
              {q.data?.processos.map((p) => (
                <article key={p.id} className="rounded-lg border bg-background/50 p-4">
                  <p className="font-medium">
                    {p.apelido || "Processo acompanhado"}
                  </p>
                  <p className="text-sm font-mono">
                    {cnjRelatorio(p.numero)} · {p.tribunal}
                  </p>
                </article>
              ))}
              {q.data?.processos.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nenhum processo compartilhado.
                </p>
              )}
            </section>
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">
                  Atualizações da curadoria
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void q.refetch()}
                  disabled={q.isFetching}
                >
                  Atualizar página
                </Button>
              </div>
              {q.data?.atualizacoes.map((a) => (
                <article key={a.id} className="rounded-lg border bg-background/50 p-4 space-y-2">
                  <h3 className="font-semibold">{a.titulo}</h3>
                  <p className="text-xs text-muted-foreground">
                    {cnjRelatorio(
                      q.data!.processos.find(
                        (p) => Number(p.id) === Number(a.processo_id),
                      )?.numero || "",
                    )}{" "}
                    · Publicado em{" "}
                    {new Date(a.publicado_em).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {a.texto}
                  </p>
                </article>
              ))}
              {q.data?.atualizacoes.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nenhuma atualização publicada nesta página. Isso não certifica
                  ausência de movimentação processual.
                </p>
              )}
              <div className="flex gap-3 items-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagina === 1}
                  onClick={() => setPagina((p) => p - 1)}
                >
                  Voltar
                </Button>
                <span className="text-sm">Página {pagina}</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!q.data?.maisAtualizacoes}
                  onClick={() => setPagina((p) => p + 1)}
                >
                  Mais antigas
                </Button>
              </div>
            </section>
            <form
              className="rounded-xl bg-card border shadow-sm p-4 sm:p-5 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                solicitar.mutate();
              }}
            >
              <h2 className="text-xl font-semibold">
                Solicitar vínculo à carteira da curadoria
              </h2>
              <label className="block text-sm">
                Número CNJ
                <Input
                  required
                  disabled={solicitar.isPending}
                  value={numero}
                  maxLength={80}
                  onChange={(e) => {
                    solicitar.reset();
                    setNumero(e.target.value);
                  }}
                  placeholder="0000000-00.0000.0.00.0000"
                />
              </label>
              <label className="block text-sm">
                Parte de interesse / identificação
                <Input
                  disabled={solicitar.isPending}
                  value={identificacao}
                  maxLength={200}
                  onChange={(e) => {
                    solicitar.reset();
                    setIdentificacao(e.target.value);
                  }}
                />
              </label>
              <label className="block text-sm">
                Informações para a curadoria
                <textarea
                  className="w-full mt-1 rounded-md border border-input p-2 bg-background shadow-xs focus-visible:outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/15"
                  rows={3}
                  disabled={solicitar.isPending}
                  value={observacao}
                  maxLength={2000}
                  onChange={(e) => {
                    solicitar.reset();
                    setObservacao(e.target.value);
                  }}
                />
              </label>
              <Button disabled={solicitar.isPending || !numeroPortal(numero)}>
                Enviar solicitação
              </Button>
              {solicitar.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {solicitar.error.message}
                </p>
              )}
              {solicitar.isSuccess && (
                <p role="status" className="text-sm">
                  Solicitação enviada para análise. O processo será incluído
                  após aprovação.
                </p>
              )}
            </form>
            <section className="space-y-3">
              <h2 className="text-xl font-semibold">
                Histórico de solicitações de vínculo
              </h2>
              {q.data?.solicitacoes.map((s) => (
                <article
                  className="rounded-lg border bg-background/50 p-4 text-sm space-y-1"
                  key={s.id}
                >
                  <p className="font-medium">
                    {cnjRelatorio(s.numero)} · {s.estado}
                  </p>
                  {s.identificacao && <p>{s.identificacao}</p>}
                  {s.decisao && <p>Resposta da curadoria: {s.decisao}</p>}
                </article>
              ))}
              {q.data?.solicitacoes.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nenhuma solicitação.
                </p>
              )}
              <div className="flex gap-3 items-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pedidos === 1}
                  onClick={() => setPedidos((p) => p - 1)}
                >
                  Voltar
                </Button>
                <span className="text-sm">Página {pedidos}</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!q.data?.maisSolicitacoes}
                  onClick={() => setPedidos((p) => p + 1)}
                >
                  Avançar
                </Button>
              </div>
            </section>
          </div>
        </StripePortal>
      </div>
    </main>
  );
}
