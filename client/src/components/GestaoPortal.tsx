import { StripePortal } from "./StripePortal";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { cnjRelatorio } from "@shared/relatorios";
type Processo = {
  id: number;
  numero: string;
  tribunal: string;
  apelido: string | null;
  vinculado: boolean;
};
type Dados = {
  cliente: { nome: string; email: string };
  processos: Processo[];
  solicitacoes: {
    id: string;
    numero: string;
    identificacao: string;
    observacao: string;
    estado: string;
  }[];
  atualizacoes: {
    id: string;
    titulo: string;
    texto: string;
    publicado_em: string;
    retirado_em: string | null;
  }[];
  publicacoes: { id: number; processo_id: number; data: string }[];
};
export function GestaoPortal({
  id,
  inicial = "Pedidos",
}: {
  id: string;
  inicial?: string;
}) {
  const [aba, mudar] = useState(inicial);
  const [qtexto, setQtexto] = useState(""),
    [selecionados, setSelecionados] = useState<number[]>([]),
    [processo, setProcesso] = useState(""),
    [titulo, setTitulo] = useState("Atualização de acompanhamento"),
    [texto, setTexto] = useState(""),
    [publicacao, setPublicacao] = useState<number | null>(null),
    [conferido, setConferido] = useState(false),
    [decisoes, setDecisoes] = useState<Record<string, string>>({});
  const q = useQuery<Dados>({
    queryKey: ["/api/admin/portal/clientes", id],
    staleTime: 0,
  });
  const atualizar = () => {
    queryClient.invalidateQueries({
      queryKey: ["/api/admin/portal/clientes", id],
    });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/usuarios"] });
  };
  const vincular = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("PUT", `/api/admin/portal/clientes/${id}/processos`, {
          ids: selecionados,
        })
      ).json(),
    onSuccess: () => {
      setSelecionados([]);
      atualizar();
    },
  });
  const remover = useMutation({
    mutationFn: async (pid: number) =>
      (
        await apiRequest(
          "DELETE",
          `/api/admin/portal/clientes/${id}/processos/${pid}`,
        )
      ).json(),
    onSuccess: atualizar,
  });
  const previa = useMutation({
    mutationFn: async (pid: number) =>
      (
        await apiRequest("GET", `/api/admin/portal/publicacoes/${pid}/previa`)
      ).json(),
    onSuccess: (p) => {
      publicar.reset();
      setProcesso(String(p.processo_id));
      setPublicacao(p.publicacao_id);
      setTitulo(p.titulo);
      setTexto(p.texto);
      setConferido(false);
    },
  });
  const publicar = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/portal/publicar", {
          cliente_id: id,
          processo_id: Number(processo),
          publicacao_id: publicacao,
          titulo,
          texto,
          conferido,
        })
      ).json(),
    onSuccess: () => {
      setTexto("");
      setPublicacao(null);
      setConferido(false);
      atualizar();
    },
  });
  const retirar = useMutation({
    mutationFn: async (a: string) =>
      (
        await apiRequest("DELETE", `/api/admin/portal/atualizacoes/${a}`)
      ).json(),
    onSuccess: atualizar,
  });
  const revisar = useMutation({
    mutationFn: async (v: { id: string; acao: string }) =>
      (
        await apiRequest(
          "POST",
          `/api/admin/portal/solicitacoes/${v.id}/revisar`,
          { acao: v.acao, decisao: decisoes[v.id] || "" },
        )
      ).json(),
    onSuccess: atualizar,
  });
  const erros = [
    q.error,
    vincular.error,
    remover.error,
    previa.error,
    publicar.error,
    retirar.error,
    revisar.error,
  ].filter(Boolean);
  const processos = q.data?.processos ?? [],
    visiveis = processos.filter(
      (p) =>
        `${p.numero} ${p.apelido || ""}`
          .toLocaleLowerCase()
          .includes(qtexto.toLocaleLowerCase()) ||
        (p.numero.includes(qtexto.replace(/\D/g, "")) &&
          !!qtexto.replace(/\D/g, "")),
    );
  return (
    <div className="space-y-5">
      <nav
        aria-label="Atendimento"
        className="grid grid-cols-3 gap-1 bg-muted p-1 rounded-lg"
      >
        {["Pedidos", "Processos", "Publicações"].map((x) => (
          <button
            key={x}
            aria-current={aba === x ? "page" : undefined}
            onClick={() => mudar(x)}
            className={
              aba === x
                ? "bg-card shadow-sm rounded-md py-2 text-xs sm:text-sm font-medium"
                : "text-xs sm:text-sm"
            }
          >
            {x}
          </button>
        ))}
      </nav>
      <div hidden={aba !== "Pedidos"}>
        <StripePortal
          key={id}
          cliente={id}
          destinatario={
            q.data?.cliente.nome
              ? q.data.cliente.nome + " · " + q.data.cliente.email
              : undefined
          }
        />
      </div>
      <div hidden={aba === "Pedidos"} className="space-y-4">
        <p className="text-sm font-medium">
          Área de {q.data?.cliente.nome} · {q.data?.cliente.email}
        </p>
        <p className="text-xs text-muted-foreground">
          Os cadastros e as anotações internas continuam na sua carteira. Apenas
          as atualizações publicadas para este cliente aparecem no portal.
        </p>
        {q.isLoading && <p>Carregando…</p>}
        {erros.map((e, i) => (
          <p className="text-sm text-destructive" role="alert" key={i}>
            {e!.message}
          </p>
        ))}
        <div hidden={aba !== "Processos"} className="space-y-4">
          <section className="rounded border p-3 space-y-3">
            <h3 className="font-semibold">Vincular processos existentes</h3>
            <Input
              value={qtexto}
              onChange={(e) => setQtexto(e.target.value)}
              placeholder="Buscar por apelido ou número CNJ"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSelecionados(
                  Array.from(
                    new Set([
                      ...selecionados,
                      ...visiveis
                        .filter((p) => !p.vinculado)
                        .map((p) => Number(p.id)),
                    ]),
                  ).slice(0, 500),
                )
              }
            >
              Selecionar resultados não vinculados
            </Button>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {visiveis.map((p) => (
                <div
                  className="text-sm border-b py-2 flex gap-2 items-start"
                  key={p.id}
                >
                  {p.vinculado ? (
                    <>
                      <span className="flex-1">
                        ✓ {p.apelido || "Processo"} · {cnjRelatorio(p.numero)}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={remover.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Retirar o acesso deste cliente ao processo? O cadastro será preservado.",
                            )
                          )
                            remover.mutate(Number(p.id));
                        }}
                      >
                        Desvincular
                      </Button>
                    </>
                  ) : (
                    <label className="flex gap-2">
                      <input
                        type="checkbox"
                        checked={selecionados.includes(Number(p.id))}
                        onChange={(e) =>
                          setSelecionados((v) =>
                            e.target.checked
                              ? [...v, Number(p.id)]
                              : v.filter((x) => x !== Number(p.id)),
                          )
                        }
                      />
                      {p.apelido || "Processo"} · {cnjRelatorio(p.numero)}
                    </label>
                  )}
                </div>
              ))}
            </div>
            <Button
              disabled={!selecionados.length || vincular.isPending}
              onClick={() => vincular.mutate()}
            >
              Vincular selecionados ({selecionados.length})
            </Button>
          </section>
          <section className="rounded border p-3 space-y-3">
            <h3 className="font-semibold">
              Solicitações de processos — últimas 100
            </h3>
            {q.data?.solicitacoes.map((s) => (
              <article className="border-t pt-2 text-sm space-y-2" key={s.id}>
                <p className="font-medium">
                  {cnjRelatorio(s.numero)} · {s.estado}
                </p>
                <p>{s.identificacao}</p>
                <p className="whitespace-pre-wrap">{s.observacao}</p>
                {s.estado === "pendente" && (
                  <>
                    <Input
                      placeholder="Resposta ao cliente (opcional)"
                      value={decisoes[s.id] || ""}
                      maxLength={2000}
                      onChange={(e) =>
                        setDecisoes((v) => ({ ...v, [s.id]: e.target.value }))
                      }
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={revisar.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Aprovar a inclusão deste processo? Ele será cadastrado na sua carteira, se necessário, e vinculado ao cliente.",
                            )
                          )
                            revisar.mutate({ id: s.id, acao: "aprovar" });
                        }}
                      >
                        Aprovar e vincular
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={revisar.isPending}
                        onClick={() =>
                          revisar.mutate({ id: s.id, acao: "recusar" })
                        }
                      >
                        Recusar pedido
                      </Button>
                    </div>
                  </>
                )}
              </article>
            ))}
            {q.data?.solicitacoes.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhuma solicitação.
              </p>
            )}
          </section>
        </div>
        <div hidden={aba !== "Publicações"} className="space-y-4">
          <section className="rounded border p-3 space-y-3">
            <h3 className="font-semibold">
              Publicar atualização para este cliente
            </h3>
            <p className="text-xs text-muted-foreground">
              Use uma curadoria já salva ou redija uma atualização. Revise o
              conteúdo antes de publicar; isso não envia WhatsApp nem e-mail.
            </p>
            <details>
              <summary className="cursor-pointer text-sm">
                Usar curadoria salva — últimas 100 publicações vinculadas
              </summary>
              <div className="max-h-48 overflow-y-auto">
                {q.data?.publicacoes.map((p) => (
                  <div
                    key={p.id}
                    className="text-xs flex justify-between gap-2 border-b py-2"
                  >
                    <span>
                      {
                        processos.find(
                          (x) => Number(x.id) === Number(p.processo_id),
                        )?.apelido
                      }{" "}
                      · {p.data}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={previa.isPending}
                      onClick={() => {
                        if (
                          texto.trim() &&
                          !window.confirm(
                            "Substituir a prévia atual pela curadoria desta publicação?",
                          )
                        )
                          return;
                        previa.mutate(Number(p.id));
                      }}
                    >
                      Preparar prévia
                    </Button>
                  </div>
                ))}
              </div>
            </details>
            <label className="block text-sm">
              Processo
              <select
                className="w-full rounded border p-2 bg-background mt-1"
                value={processo}
                disabled={publicar.isPending || previa.isPending}
                onChange={(e) => {
                  if (
                    texto.trim() &&
                    !window.confirm(
                      "Trocar o processo e limpar a prévia atual?",
                    )
                  )
                    return;
                  publicar.reset();
                  setProcesso(e.target.value);
                  setTexto("");
                  setPublicacao(null);
                  setConferido(false);
                }}
              >
                <option value="">Selecione um processo vinculado</option>
                {processos
                  .filter((p) => p.vinculado)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apelido || cnjRelatorio(p.numero)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm">
              Título
              <Input
                value={titulo}
                maxLength={200}
                disabled={publicar.isPending || previa.isPending}
                onChange={(e) => {
                  publicar.reset();
                  setTitulo(e.target.value);
                  setConferido(false);
                }}
              />
            </label>
            <label className="block text-sm">
              Texto que o cliente verá
              <textarea
                className="w-full border rounded p-2 mt-1 bg-background"
                rows={12}
                value={texto}
                disabled={publicar.isPending || previa.isPending}
                onChange={(e) => {
                  publicar.reset();
                  setTexto(e.target.value);
                  setConferido(false);
                }}
              />
            </label>
            <p className="text-xs">
              {texto.length}/30.000 caracteres
              {texto.length > 30000
                ? " — reduza o texto antes de publicar."
                : ""}
            </p>
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={conferido}
                onChange={(e) => setConferido(e.target.checked)}
              />
              Conferi o processo, o texto e o cliente destinatário.
            </label>
            <Button
              disabled={
                !conferido ||
                !processo ||
                titulo.trim().length < 3 ||
                texto.trim().length < 10 ||
                texto.length > 30000 ||
                publicar.isPending
              }
              onClick={() => publicar.mutate()}
            >
              Publicar no portal do cliente
            </Button>
            {publicar.isSuccess && (
              <p role="status" className="text-sm">
                {publicar.data?.repetido
                  ? "Esta atualização já está publicada."
                  : "Atualização publicada. O cliente pode consultá-la na área dele."}
              </p>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">
              Atualizações publicadas — últimas 100
            </h3>
            {q.data?.atualizacoes.map((a) => (
              <article key={a.id} className="rounded border p-3 text-sm">
                <p className="font-medium">
                  {a.titulo}
                  {a.retirado_em ? " · retirada" : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(a.publicado_em).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </p>
                <details>
                  <summary className="cursor-pointer mt-2">
                    Ver texto publicado
                  </summary>
                  <p className="whitespace-pre-wrap break-words mt-2">
                    {a.texto}
                  </p>
                </details>
                {!a.retirado_em && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={retirar.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Retirar esta atualização da área do cliente? O registro será preservado.",
                        )
                      )
                        retirar.mutate(a.id);
                    }}
                  >
                    Retirar do portal
                  </Button>
                )}
              </article>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
