import { useState } from "react";

export const pixAtivo = import.meta.env.VITE_PIX_AVULSO !== "false";
export function usePixAvulso() {
  const [pix, escolher] = useState(false);
  const [name, nome] = useState("");
  const [email, emailCliente] = useState("");
  const [tax_id, cpf] = useState("");
  const valido = !pix || (name.trim().length > 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && tax_id.length === 11);
  async function confirmar(r: {publica:string;secret:string;pix?:boolean}) {
    if (!valido || !pix || !r.pix) throw Error("Confira o pedido antes de pagar.");
    const stripe = await (await import("@stripe/stripe-js")).loadStripe(r.publica);
    if (!stripe) throw Error("Abra Pedidos para conferir o pagamento.");
    const billing_details = {name:name.trim(),email:email.trim(),tax_id};
    const result = await stripe.confirmPixPayment(r.secret, {payment_method:{billing_details}}, {handleActions:false});
    if(result.error) throw Error("Pix não concluído. Confira a tentativa em Pedidos.");
  }
  function limpar(){ escolher(false); nome(""); emailCliente(""); cpf(""); }
  const campos = pixAtivo && <fieldset className="space-y-2 text-sm">
    <legend className="font-medium">Pagamento único</legend>
    <select className="w-full rounded-lg border bg-background p-2" aria-label="Forma de pagamento" value={pix?"pix":"card"} onChange={e=>escolher(e.target.value==="pix")}>
      <option value="card">Cartão cadastrado</option>
      <option value="pix">Pix</option>
    </select>
    {pix && <>
      <p>Dados do pagador para a Stripe. A mensalidade continua no cartão.</p>
      <input className="w-full rounded-lg border bg-background p-2" aria-label="Nome completo" placeholder="Nome completo" value={name} onChange={e=>nome(e.target.value)} />
      <input className="w-full rounded-lg border bg-background p-2" aria-label="E-mail" placeholder="E-mail" type="email" value={email} onChange={e=>emailCliente(e.target.value)} />
      <input className="w-full rounded-lg border bg-background p-2" aria-label="CPF" placeholder="CPF" inputMode="numeric" value={tax_id} onChange={e=>cpf(e.target.value.replace(/\D/g,"").slice(0,11))} />
    </>}
  </fieldset>;
  return {pix,valido,campos,confirmar,limpar};
}
