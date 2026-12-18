import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Conversa } from "./Chat";
import { ler } from "./EntregaPedido";
import { cnjRelatorio } from "@shared/relatorios";

export function SolicitarOrcamento({
  live,
  gratuita=false,
  servico,
  processo,
  instrucoes,
  arquivo,
  bloqueado,
  limpar,
}: {
  live: boolean;
  gratuita?: boolean;
  servico: { id: string; nome: string };
  processo?: { id: string; numero: string };
  instrucoes: string;
  arquivo: File | null;
  bloqueado: boolean;
  limpar: () => void;
}) {
  const [aberto, abrir] = useState(false);
  const [id, chave] = useState("");
  const m = useMutation({
    mutationFn: async () => {
      const documento = arquivo
        ? { nome: arquivo.name, base64: await ler(arquivo) }
        : undefined;
      return (
        await apiRequest("POST", "/api/portal/stripe", {
          acao: "orcamento",
          gratuita,
          id,
          live,
          servico: servico.id,
          processo: processo?.id,
          instrucoes,
          documento,
        })
      ).json();
    },
    onSettled: () => {
      if(gratuita) void queryClient.invalidateQueries({queryKey:["/api/portal/stripe"]});
    },
    onSuccess: (r) => {
      if (!r.existente) limpar();
      void queryClient.invalidateQueries({ queryKey: ["chat"] });
    },
  });
  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        if (!m.isPending) abrir(v);
      }}
    >
      <Button
        variant="outline"
        disabled={bloqueado || !processo}
        onClick={() => {
          m.reset();
          chave(crypto.randomUUID());
          abrir(true);
        }}
      >
        {gratuita?"Pedir curadoria grátis":"Solicitar orçamento"}
      </Button>
      <DialogContent
        className={
          m.isSuccess
            ? "grid grid-rows-[auto_minmax(0,1fr)] grid-cols-[minmax(0,1fr)] h-[88dvh] w-[96vw] max-w-2xl p-0 gap-0 overflow-hidden"
            : "w-[94vw] max-h-[90dvh] overflow-auto rounded-xl"
        }
      >
        <div className={m.isSuccess ? "p-4 pr-10" : "space-y-2"}>
          <DialogTitle>Chat com Cesar</DialogTitle>
          <DialogDescription>
            {m.isSuccess
              ? m.data.gratuita ? "Curadoria gratuita registrada. Acompanhe a resposta aqui no chat." : m.data.existente
                ? "Já existe uma negociação. Os novos dados não foram enviados. Continue pelo chat."
                : "Orçamento solicitado sem cobrança."
              : gratuita ? "Esta solicitação usa uma das duas curadorias gratuitas da conta. Não haverá cobrança." : "Confira a mensagem. Só haverá cobrança se você aceitar uma proposta e autorizar o pagamento."}
          </DialogDescription>
        </div>
        {m.isSuccess ? (
          <Conversa />
        ) : (
          <>
            <div className="rounded-xl p-4 bg-muted space-y-2 text-sm [overflow-wrap:anywhere]">
              <strong>{servico.nome}</strong>
              <p>Processo {cnjRelatorio(processo?.numero ?? "")}</p>
              <p className="whitespace-pre-wrap">{instrucoes}</p>
              {arquivo && (
                <p>
                  O arquivo {arquivo.name} será compartilhado agora para
                  avaliação.
                </p>
              )}
            </div>
            {m.error && <p role="alert">{m.error.message}</p>}
            <Button
              disabled={!processo || bloqueado || m.isPending}
              onClick={() => m.mutate()}
            >
              {m.isPending ? "Enviando…" : gratuita ? "Confirmar curadoria gratuita" : "Enviar solicitação no chat"}
            </Button>
            <Button
              variant="outline"
              disabled={m.isPending}
              onClick={() => abrir(false)}
            >
              Voltar
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
