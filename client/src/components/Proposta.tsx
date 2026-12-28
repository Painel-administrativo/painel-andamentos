import {usePixAvulso} from "./PixAvulso";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
export type Orcamento = {
  id: string;
  resumo: string;
  live: boolean;
  proposta: string | null;
  descricao: string | null;
  valor: number | null;
  prazo: string | null;
  pedido: string | null;
  estado: string | null;
  vinculado: boolean;
  disponivel: boolean;
};
const api = "/api/portal/stripe";
const reais = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function Proposta({ o, cliente }: { o: Orcamento; cliente?: string }) {
  const pagamento = usePixAvulso();
  const [aberto, abrir] = useState(false);
  const [descricao, D] = useState(o.descricao ?? ""),
    [prazo, P] = useState(o.prazo ?? ""),
    [preco, V] = useState(
      o.valor ? (o.valor / 100).toFixed(2).replace(".", ",") : "",
    );
  const valor = /^\d{1,6}([.,]\d{1,2})?$/.test(preco)
    ? Math.round(Number(preco.replace(",", ".")) * 100)
    : 0;
  const m = useMutation({
    mutationFn: async () => {
      const base = { live: o.live, id: o.id };
      if (cliente) {
        await apiRequest("POST", api + "?cliente=" + cliente, {
          ...base,
          acao: "propor",
          descricao,
          prazo,
          valor,
          anterior: o.proposta,
        });
        return "Proposta enviada.";
      }
      const r = await (
        await apiRequest("POST", api, {
          ...base,
          acao: "aceitar", pix: pagamento.pix,
          valor: o.valor,
          proposta: o.proposta,
        })
      ).json();
      if (pagamento.pix && r.secret) await pagamento.confirmar(r);
      else if (r.secret) {
        const stripe = await (
          await import("@stripe/stripe-js")
        ).loadStripe(r.publica);
        if (!stripe) throw Error("Confira o pagamento na aba Pedidos.");
        const tentativa = await stripe.confirmCardPayment(r.secret, {
          payment_method: r.metodo,
        });
        if (tentativa.error)
          return "Pagamento não concluído. Confira a aba Pedidos para retomar.";
      }
      const status = await (
        await apiRequest("POST", api, {
          acao: "consultar-pagamento",
          id: r.pedido,
          live: o.live,
        })
      ).json();
      if(status.resultado==="pix") return "Abra o QR Code Pix na aba Pedidos para concluir o pagamento.";
      return status.resultado === "pago"
        ? "Pagamento confirmado."
        : "Confira o andamento em Pedidos. Não repita a cobrança.";
    },
    onSettled: async () => {
      abrir(false);
      await Promise.all(
        ["chat", "chat-resumo", "catalogo", api].map((k) =>
          queryClient.invalidateQueries({ queryKey: [k] }),
        ),
      );
    },
  });
  const status: Record<string, string> = {
    pago: "Pagamento confirmado",
    entregue: "Serviço entregue",
    cancelado: "Pedido cancelado",
    pendente: "Pagamento pendente · consulte Pedidos",
  };
  const pagar =
    !cliente &&
    o.proposta &&
    (!o.pedido || (o.estado === "pendente" && !o.vinculado));
  const acao = cliente
    ? o.proposta
      ? "Revisar proposta"
      : "Enviar proposta"
    : "Aceitar proposta e pagar";
  return (
    <div className="bg-background text-foreground p-3 rounded-xl space-y-2">
      {o.pedido ? (
        <p className="font-semibold">{status[o.estado ?? ""]}</p>
      ) : !o.disponivel ? (
        <p>Negociação indisponível.</p>
      ) : !o.proposta && !cliente ? (
        <p>Aguardando proposta · sem cobrança</p>
      ) : null}
      {((cliente && !o.pedido && o.disponivel) ||
        (pagar && (o.disponivel || o.pedido))) && (
        <Button
          size="sm"
          disabled={m.isPending}
          className="h-auto whitespace-normal"
          onClick={() => {
            pagamento.limpar();
            m.reset();
            abrir(true);
          }}
        >
          {acao}
        </Button>
      )}
      {m.data && o.estado !== "pago" && o.estado !== "entregue" && (
        <p role="status">{m.data}</p>
      )}
      {m.error && <p role="alert">{m.error.message}</p>}
      <Dialog
        open={aberto}
        onOpenChange={(v) => {
          if (!m.isPending) abrir(v);
        }}
      >
        <DialogContent className="w-[94vw] max-h-[90dvh] overflow-auto rounded-xl">
          <DialogTitle>{acao}</DialogTitle>
          <DialogDescription>
            {cliente
              ? "O cliente poderá conferir os termos no chat antes de pagar."
              : "Pagamento único, separado da mensalidade."}
          </DialogDescription>
          <p className="font-semibold text-sm whitespace-pre-line [overflow-wrap:anywhere]">
            {o.resumo}
          </p>
          {cliente ? (
            <form
              className="space-y-4 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                if (valor >= 100 && !m.isPending) m.mutate();
              }}
            >
              <label className="block">
                Descrição do trabalho
                <textarea
                  className="block w-full p-3 bg-background border rounded-lg"
                  rows={4}
                  maxLength={1200}
                  required
                  value={descricao}
                  onChange={(e) => D(e.target.value)}
                />
              </label>
              <label className="block">
                Prazo de entrega
                <Input
                  required
                  maxLength={160}
                  placeholder="Ex. 2 dias úteis após o pagamento"
                  value={prazo}
                  onChange={(e) => P(e.target.value)}
                />
              </label>
              <label className="block">
                Valor total em reais
                <Input
                  required
                  inputMode="decimal"
                  placeholder="0,00"
                  value={preco}
                  onChange={(e) => V(e.target.value)}
                />
              </label>
              {preco && valor < 100 && (
                <p>
                  Informe de R$ 1,00 a R$ 999.999,99 sem separador de milhar.
                </p>
              )}
              <Button
                disabled={
                  m.isPending ||
                  valor < 100 ||
                  descricao.trim().length < 2 ||
                  !prazo.trim()
                }
              >
                Enviar proposta no chat
              </Button>
            </form>
          ) : (
            <>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {o.descricao}
              </p>
              <p className="[overflow-wrap:anywhere]">
                Prazo de entrega · {o.prazo}
              </p>
              {pagamento.campos}
              <Button disabled={m.isPending || !pagamento.valido} onClick={() => m.mutate()}>
                {m.isPending
                  ? "Confirmando…"
                  : pagamento.pix ? "Gerar Pix de " + reais(o.valor!) : (o.live
                      ? "Autorizar pagamento de "
                      : "Simular pagamento de ") + reais(o.valor!)}
              </Button>
            </>
          )}
          <Button
            variant="outline"
            disabled={m.isPending}
            onClick={() => abrir(false)}
          >
            Voltar ao chat
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
