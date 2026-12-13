import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Siren, CheckCircle2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Conversa } from "./Chat";

const url = "/api/portal/chat?urgencias=1";
const flutuante =
  "no-default-hover-elevate no-default-active-elevate fixed z-40 right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] rounded-full bg-red-700 text-white hover:bg-red-800 shadow-lg ring-2 ring-white gap-2 px-5 h-12 font-semibold";
const janela = "w-[94vw] max-w-lg rounded-2xl max-h-[90dvh] overflow-y-auto";
const conversa =
  "grid grid-rows-[auto_minmax(0,1fr)] grid-cols-[minmax(0,1fr)] h-[88dvh] w-[96vw] max-w-2xl overflow-hidden rounded-2xl p-0 gap-0";

export function Panico() {
  const [aberto, abrir] = useState(false);
  const [chat, conversar] = useState(false);
  const [motivo, escolher] = useState("Perdi um prazo");
  const [detalhes, editar] = useState("");
  const [envio, chave] = useState(() => crypto.randomUUID());
  const alerta = useMutation({
    mutationFn: async (): Promise<{ existente?: boolean }> =>
      (await apiRequest("POST", url, { envio, motivo, detalhes })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["chat", "/api/portal/chat"],
      });
      chave(crypto.randomUUID());
    },
  });
  function fechar() {
    if (alerta.isPending) return;
    if (alerta.isSuccess) {
      editar("");
      escolher("Perdi um prazo");
      alerta.reset();
    }
    conversar(false);
    abrir(false);
  }
  return (
    <div className="h-16">
      <Button className={flutuante} onClick={() => abrir(true)}>
        <Siren size={20} />
        Botão de pânico
      </Button>
      <Dialog
        open={aberto}
        onOpenChange={(v) => {
          if (!v) fechar();
        }}
      >
        <DialogContent className={chat ? conversa : janela}>
          {chat ? (
            <>
              <div className="p-4">
                <DialogTitle>Chat com Cesar</DialogTitle>
                <DialogDescription>Conversa privada</DialogDescription>
              </div>
              <Conversa />
            </>
          ) : alerta.isSuccess ? (
            <>
              <CheckCircle2 className="text-emerald-600" size={32} />
              <DialogTitle>
                {alerta.data.existente
                  ? "Já existe um alerta em aberto"
                  : "Alerta enviado ao Cesar"}
              </DialogTitle>
              <DialogDescription>
                {alerta.data.existente
                  ? "Esta nova mensagem não foi enviada. Acrescente os detalhes na conversa."
                  : "A mensagem foi registrada no chat. Acompanhe por lá a confirmação de recebimento."}
              </DialogDescription>
              <Button onClick={() => conversar(true)}>Abrir chat</Button>
              <Button variant="outline" onClick={fechar}>
                Fechar
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3 text-red-700 dark:text-red-300">
                <Siren />
                <DialogTitle>Solicitar ajuda urgente</DialogTitle>
              </div>
              <DialogDescription>
                O Cesar receberá um alerta no PRAZZO e uma mensagem no chat
                privado. O envio não garante atendimento imediato.
              </DialogDescription>
              <fieldset className="grid gap-2" disabled={alerta.isPending}>
                <legend className="mb-2 font-medium">O que aconteceu?</legend>
                {["Perdi um prazo", "Outra urgência"].map((m) => (
                  <label
                    key={m}
                    className="flex gap-3 items-center cursor-pointer rounded-lg border p-3 has-[:checked]:border-red-600"
                  >
                    <input
                      type="radio"
                      name="motivo"
                      className="accent-red-700"
                      checked={motivo === m}
                      onChange={() => {
                        escolher(m);
                        chave(crypto.randomUUID());
                      }}
                    />
                    {m}
                  </label>
                ))}
              </fieldset>
              <label className="text-sm font-medium">
                Detalhes da urgência (opcional)
                <textarea
                  disabled={alerta.isPending}
                  className="mt-2 w-full rounded-lg border bg-background p-3 font-normal"
                  rows={4}
                  maxLength={1500}
                  placeholder="Número do processo, prazo e ajuda necessária"
                  value={detalhes}
                  onChange={(e) => {
                    editar(e.target.value);
                    chave(crypto.randomUUID());
                  }}
                />
              </label>
              {alerta.isError && (
                <p role="alert">
                  Não foi possível confirmar o envio. Confira o chat ou tente
                  novamente.
                </p>
              )}
              <Button
                className="bg-red-700 text-white hover:bg-red-800"
                disabled={alerta.isPending}
                onClick={() => alerta.mutate()}
              >
                {alerta.isPending ? "Enviando…" : "Enviar alerta urgente"}
              </Button>
              <Button
                disabled={alerta.isPending}
                variant="outline"
                onClick={fechar}
              >
                Cancelar
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Alerta = {
  alerta: string;
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  texto: string;
  criado: string;
};
export function Alertas() {
  const [aberto, abrir] = useState(false);
  const [atual, selecionar] = useState<Alerta | null>(null);
  const q = useQuery<Alerta[]>({
    queryKey: ["urgencias"],
    queryFn: async ({ signal }) =>
      (await apiRequest("GET", url, undefined, signal)).json(),
    refetchInterval: 10000,
    refetchOnWindowFocus: "always",
    staleTime: 0,
  });
  const lista = q.data ?? [];
  const confirmar = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("POST", url, { confirmar: id });
    },
    onSuccess: async () => {
      await Promise.all([
        q.refetch(),
        queryClient.invalidateQueries({ queryKey: ["chat"] }),
      ]);
    },
  });
  const pendente = lista.some((a) => a.alerta === atual?.alerta);
  if (!lista.length && !aberto && !q.isError) return null;
  return (
    <>
      <div role="status" aria-live="assertive">
        <Button className={flutuante} onClick={() => abrir(true)}>
          <Siren size={20} />
          {lista.length ? "Urgências · " + lista.length : "Verificar alertas"}
        </Button>
      </div>
      <Dialog
        open={aberto}
        onOpenChange={(v) => {
          abrir(v);
          selecionar(null);
          confirmar.reset();
        }}
      >
        <DialogContent className={atual ? conversa : janela}>
          {atual ? (
            <>
              <div className="p-4 pr-10 space-y-2 [overflow-wrap:anywhere]">
                <DialogTitle>{atual.nome}</DialogTitle>
                <DialogDescription>{atual.email}</DialogDescription>
                <div className="flex flex-wrap gap-2 items-center">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      selecionar(null);
                      confirmar.reset();
                    }}
                  >
                    Voltar à lista
                  </Button>
                  {pendente ? (
                    <Button
                      size="sm"
                      disabled={confirmar.isPending}
                      onClick={() => confirmar.mutate(atual.alerta)}
                    >
                      Confirmar recebimento
                    </Button>
                  ) : (
                    <span className="text-sm">Recebimento confirmado</span>
                  )}
                </div>
                {confirmar.isError && (
                  <p role="alert">Falha ao confirmar. Tente novamente.</p>
                )}
              </div>
              <Conversa key={atual.id} cliente={atual} />
            </>
          ) : (
            <>
              <DialogTitle>Urgências</DialogTitle>
              <DialogDescription>
                Abra o chat para responder. Confirme o recebimento para retirar
                o alerta da lista e avisar o cliente na conversa.
              </DialogDescription>
              {q.isError && (
                <Button variant="outline" onClick={() => void q.refetch()}>
                  Falha na consulta. Tentar novamente
                </Button>
              )}
              {!q.isError && !lista.length && <p>Nenhum alerta pendente.</p>}
              {lista.map((a) => (
                <article
                  key={a.alerta}
                  className="space-y-2 p-4 border rounded-xl [overflow-wrap:anywhere]"
                >
                  <h3 className="font-semibold">{a.nome}</h3>
                  <p className="text-xs text-muted-foreground">
                    {a.email} ·{" "}
                    {new Date(a.criado).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}
                  </p>
                  <p className="text-sm whitespace-pre-wrap max-h-36 overflow-auto">
                    {a.texto}
                  </p>
                  <Button size="sm" onClick={() => selecionar(a)}>
                    Abrir chat
                  </Button>
                </article>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
