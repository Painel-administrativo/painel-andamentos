import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
type Servico = {
  negociar?: boolean;
  id?: string;
  nome: string;
  valor: number | null;
  observacao: string;
};
const novo: Servico = {
  nome: "",
  valor: null,
  observacao: "",
};
const api = "/api/portal/stripe";
const moeda = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const campo = (n: number | null) =>
  n ? (n / 100).toFixed(2).replace(".", ",") : "";
const centavos = (s: string) =>
  /^\d{1,6}([.,]\d{1,2})?$/.test(s)
    ? Math.round(Number(s.replace(",", ".")) * 100)
    : 0;
export function useCatalogo() {
  return useQuery<{
    ativo: boolean;
    live: boolean;
    servicos: Servico[];
    fila: { cliente_id: string; total: number }[];
  }>({
    queryKey: ["catalogo"],
    queryFn: async () => (await apiRequest("GET", api)).json(),
    staleTime: 0,
    refetchInterval: 60000,
  });
}
export function Catalogo({
  consulta: q,
}: {
  consulta: ReturnType<typeof useCatalogo>;
}) {
  const [item, editar] = useState<Servico | null>(null),
    [busca, buscar] = useState(""),
    [aviso, avisar] = useState("");
  const m = useMutation({
    mutationFn: async (s: Servico) =>
      apiRequest("POST", api, { acao: "catalogo", live: q.data?.live, ...s }),
    onSuccess: (_, s) => {
      editar(null);
      buscar("");
      avisar("Serviço salvo com sucesso.");
      void q.refetch();
    },
  });
  const [alvo, selecionar] = useState<Servico | null>(null);
  const remover = useMutation({
    mutationFn: (s: Servico) =>
      apiRequest("POST", api, {
        acao: "remover-servico",
        id: s.id,
        live: q.data?.live,
      }),
    onSuccess: async (_, s) => {
      await q.refetch();
      selecionar(null);
      avisar("Serviço removido do catálogo · " + s.nome);
    },
    onError: () => {
      void q.refetch();
    },
  });
  function abrir(s: Servico) {
    m.reset();
    avisar("");
    editar(s);
  }
  if (q.isLoading) return <p>Carregando serviços…</p>;
  if (q.isError || !q.data?.ativo)
    return (
      <p>
        Catálogo indisponível.{" "}
        <Button onClick={() => q.refetch()}>Atualizar</Button>
      </p>
    );
  const lista = q.data.servicos.filter((s) =>
    s.nome.toLowerCase().includes(busca.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h3 className="font-semibold text-lg">Catálogo de serviços</h3>
          <p className="text-sm text-muted-foreground">
            {q.data.live ? "Stripe · Pagamentos reais" : "Stripe · Simulação"}
          </p>
        </div>
        <Input
          className="w-full sm:w-52 bg-card"
          aria-label="Buscar serviço"
          placeholder="Buscar serviço"
          value={busca}
          onChange={(e) => buscar(e.target.value)}
        />
        <Button onClick={() => abrir(novo)}>+ Novo serviço</Button>
      </div>
      {aviso && <p role="status">{aviso}</p>}
      {!lista.length && <p>Nenhum serviço encontrado.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {lista.map((s) => (
          <article
            key={s.id}
            className="flex flex-col gap-3 border bg-card rounded-xl p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-semibold">{s.nome}</h4>
              <span className="text-sm bg-muted rounded-lg py-1 px-2 whitespace-nowrap">
                {s.negociar
                  ? "A combinar"
                  : s.valor
                    ? moeda(s.valor)
                    : "Indisponível"}
              </span>
            </div>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-3">
              {s.observacao || "Sem observação"}
            </p>
            <div className="flex items-center justify-between gap-2 mt-auto border-t pt-3">
              <span className="text-xs">
                {s.negociar ? "Orçamento pelo chat" : "À vista"}
              </span>
              <div className="flex gap-1 flex-wrap">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => {
                    remover.reset();
                    avisar("");
                    selecionar(s);
                  }}
                >
                  Remover
                </Button>
                <Button size="sm" variant="outline" onClick={() => abrir(s)}>
                  Editar
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <Dialog
        open={!!alvo}
        onOpenChange={(v) => {
          if (!v && !remover.isPending) selecionar(null);
        }}
      >
        <DialogContent className="w-[94vw] max-w-md">
          <DialogHeader>
            <DialogTitle>Remover serviço?</DialogTitle>
            <DialogDescription className="break-words">
              “{alvo?.nome}” sairá do catálogo. Os pedidos existentes e o
              histórico serão preservados. Para voltar a oferecer o serviço,
              cadastre-o novamente com o mesmo nome.
            </DialogDescription>
          </DialogHeader>
          {remover.isError && (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível confirmar a remoção. Confira o catálogo
              atualizado.
            </p>
          )}
          <div className="flex gap-2 justify-end flex-wrap">
            <Button
              variant="outline"
              disabled={remover.isPending}
              onClick={() => selecionar(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remover.isPending || remover.isError}
              onClick={() => alvo && remover.mutate(alvo)}
            >
              {remover.isPending ? "Removendo…" : "Remover serviço"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!item}
        onOpenChange={(v) => {
          if (!v && !m.isPending) editar(null);
        }}
      >
        {item && (
          <DialogContent className="w-[94vw] max-h-[92dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {item.id ? "Editar serviço" : "Novo serviço"}
              </DialogTitle>
              <DialogDescription>
                O cliente verá o preço e a observação antes de pagar.
              </DialogDescription>
            </DialogHeader>
            <Editor
              item={item}
              salvar={(s) => m.mutate(s)}
              ocupado={m.isPending}
              cancelar={() => editar(null)}
              erro={m.isError}
            />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
function Editor({
  item,
  salvar,
  ocupado,
  cancelar,
  erro,
}: {
  item: Servico;
  salvar: (s: Servico) => void;
  ocupado: boolean;
  cancelar: () => void;
  erro: boolean;
}) {
  const [nome, N] = useState(item.nome),
    [obs, O] = useState(item.observacao),
    [preco, P] = useState(campo(item.valor));
  const [modo, modoAtual] = useState(
    item.negociar || !item.id ? "chat" : item.valor ? "fixo" : "pausa",
  );
  const valor = modo === "fixo" ? centavos(preco) : 0;
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        salvar({
          ...item,
          nome: nome.trim(),
          observacao: obs.trim(),
          valor: valor || null,
          negociar: modo === "chat",
        });
      }}
    >
      <label className="block">
        Nome do serviço
        <Input
          disabled={!!item.id}
          required
          maxLength={100}
          value={nome}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      <label className="block">
        Forma de contratação
        <select
          className="mt-1 w-full rounded-lg border bg-background p-2"
          value={modo}
          onChange={(e) => modoAtual(e.target.value)}
        >
          <option value="chat">Preço a combinar no chat</option>
          <option value="fixo">Preço fixo</option>
          <option value="pausa">Indisponível</option>
        </select>
      </label>
      {modo === "fixo" && (
        <label className="block">
          Preço em reais
          <Input
            inputMode="decimal"
            placeholder="0,00"
            value={preco}
            onChange={(e) => P(e.target.value)}
          />
          <small>
            {preco && valor < 100
              ? "Informe de R$ 1,00 a R$ 999.999,99, sem separador de milhar."
              : "Valor cobrado uma única vez."}
          </small>
        </label>
      )}
      <label className="block">
        Observação para o cliente
        <textarea
          className="w-full border rounded-md p-3 bg-background mt-1"
          rows={3}
          maxLength={1500}
          placeholder="O que está incluído, prazo e documentos necessários"
          value={obs}
          onChange={(e) => O(e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert">
          Não foi possível salvar. Confira se o nome já existe e atualize o
          catálogo.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={ocupado}
          onClick={cancelar}
        >
          Cancelar
        </Button>
        <Button
          disabled={
            ocupado ||
            nome.trim().length < 2 ||
            (modo === "fixo" && valor < 100)
          }
        >
          {ocupado ? "Salvando…" : "Salvar serviço"}
        </Button>
      </div>
    </form>
  );
}
