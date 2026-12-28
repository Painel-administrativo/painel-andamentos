import { useState, useEffect } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { play } from "@/lib/play";
const method = "https://play.google.com/billing";
const sku = "prazzo_mensal";
type Goods = {
  getDetails(ids: string[]): Promise<{ itemId: string; price: PaymentCurrencyAmount }[]>;
  listPurchases(): Promise<{ itemId: string; purchaseToken: string }[]>;
};
type Plan = { play?: boolean; vigente: boolean; estado: string };
export function PlayPlan({ plan, enabled, demo }: { plan?: Plan; enabled?: boolean; demo?: boolean }) {
  const [service, setService] = useState<Goods>();
  const [price, setPrice] = useState<PaymentCurrencyAmount>();
  const [busy, setBusy] = useState(false);
  const [message, show] = useState("");
  const external = !!plan && !plan.play;
  useEffect(() => {
    if (!play || demo || external || !enabled) return;
    let alive = true;
    async function open() {
      const provider = window as Window & { getDigitalGoodsService?: (id: string) => Promise<Goods> };
      const store = await provider.getDigitalGoodsService?.(method);
      if (!store) throw Error();
      if (alive) setService(store);
      const item = (await store.getDetails([sku])).find(i => i.itemId === sku);
      if (!item || item.price.currency !== "BRL" || Number(item.price.value) !== 49.99) throw Error();
      if (alive) setPrice(item.price);
    }
    open().catch(() => { if (alive) show("A oferta mensal está indisponível neste dispositivo.") });
    return () => { alive = false };
  }, [external, demo, enabled]);
  async function run(buy: boolean) {
    if (!service || busy) return;
    setBusy(true); show("");
    let response: PaymentResponse | undefined;
    try {
      let token;
      if (buy && price) {
        const request = new PaymentRequest([{ supportedMethods: method, data: { sku } }], { total: { label: "PRAZZO mensal", amount: price } });
        response = await request.show();
        token = response.details.purchaseToken;
      } else {
        token = (await service.listPurchases()).find(p => p.itemId === sku)?.purchaseToken;
      }
      if (!token) { show("Nenhuma assinatura encontrada nesta conta do Google Play."); return; }
      const result = await (await apiRequest("POST", "/api/portal/stripe", { acao: "play-verificar", token, live: true })).json();
      show(result.ativo ? "Assinatura confirmada." : "Assinatura sem acesso ativo. Verifique o Google Play.");
      if (response) await response.complete(result.ativo ? "success" : "fail").catch(() => { });
      response = undefined;
      await queryClient.invalidateQueries({ queryKey: ["/api/portal/stripe"] });
    } catch {
      show("Confirmação não concluída. Confira a loja e restaure a assinatura antes de tentar comprar novamente.");
    } finally {
      if (response) await response.complete("unknown").catch(() => { });
      setBusy(false);
    }
  }
  if (demo) return <p>Conta de demonstração. As alterações e cobranças estão desativadas.</p>;
  if (external) return <p>{plan?.vigente ? "Seu plano já está ativo." : "Há um plano anterior vinculado à conta."} Para gerenciar ou cancelar, use o canal de contratação original.</p>;
  return <section className="space-y-3">
    <h2 className="font-semibold">Assinatura pelo Google Play</h2>
    <p>{plan?.vigente ? "Assinatura ativa." : "Acompanhe até 500 processos, publicações e prazos."}</p>
    {play && enabled && <>
      {!plan && price && <><p>R$ 49,99 por mês, com renovação automática até o cancelamento. Confira a data da primeira cobrança no Google Play.</p>
        <Button disabled={busy} onClick={() => run(true)}>Assinar pelo Google Play</Button></>}
      <Button variant="outline" disabled={!service || busy} onClick={() => run(false)}>Restaurar assinatura</Button>
    </>}
    {play && !enabled && <p>Contratação indisponível no momento.</p>}
    <p>Para gerenciar ou cancelar, abra a Play Store e toque na sua foto, em Pagamentos e assinaturas e em Assinaturas. Selecione PRAZZO.</p>
    <p role="status">{busy ? "Conferindo assinatura…" : message}</p>
  </section>
}
