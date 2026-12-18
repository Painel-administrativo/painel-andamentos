import { useState } from "react";
import { Bell } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

const url = "/api/portal/avisos";
type Opcoes = { email:boolean; push:boolean; publicacoes:boolean; prazos:boolean; chave:string; disponivel:boolean };

export function Avisos() {
  const {data, isError, refetch} = useQuery<Opcoes>({queryKey:[url],retry:false,staleTime:0});
  const [ocupado,esperar] = useState(false);
  const [aviso,informar] = useState("");
  const suporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  async function mudar(campo:"email"|"push"|"publicacoes"|"prazos",valor:boolean) {
    if (!data || ocupado) return;
    esperar(true);
    informar("");
    try {
      const opcoes = {email:data.email && data.disponivel, publicacoes:data.publicacoes, prazos:data.prazos};
      let endpoint:string|null|undefined;
      if (campo !== "push") opcoes[campo] = valor;
      else if (!valor) endpoint = null;
      else {
        if (await Notification.requestPermission() !== "granted") {
          informar("Autorize as notificações do PRAZZO nas configurações do navegador.");
          return;
        }
        const sw = await navigator.serviceWorker.getRegistration();
        if(!sw?.active) {
          informar("Aguarde o aplicativo terminar de carregar e tente novamente.");
          return;
        }
        const inscricao = await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:data.chave});
        endpoint = inscricao.endpoint;
      }
      await apiRequest("POST",url,{...opcoes,endpoint});
      if ((await refetch()).isError) throw new Error();
      informar("Preferências salvas.");
    } catch {
      informar("Não foi possível confirmar a alteração. Confira as permissões e se este aparelho já está vinculado a outra conta.");
    } finally { esperar(false); }
  }
  return <section className="rounded-xl border p-4 space-y-3 text-sm" aria-label="Avisos da carteira">
    <h3 className="flex items-center gap-2 font-semibold"><Bell size={18}/> Avisos da carteira</h3>
    {isError ? <p role="alert">Avisos indisponíveis. <button className="underline" onClick={()=>refetch()}>Tentar novamente</button></p> :
    !data ? <p>Carregando preferências…</p> : <>
      <p>Escolha como receber os avisos a partir das 7h de Brasília. Os detalhes dos processos ficam no painel.</p>
      <fieldset disabled={ocupado} className="space-y-2">
        <legend className="font-medium mb-1">Onde receber</legend>
        <label className="flex items-center gap-2"><input type="checkbox" checked={data.email} disabled={!data.disponivel&&!data.email} onChange={e=>mudar("email",e.target.checked)}/> E-mail cadastrado {!data.disponivel&&"· indisponível no momento"}</label>
        <div className="flex gap-2 flex-wrap items-center">
          {suporta && <Button variant="outline" size="sm" type="button" onClick={()=>mudar("push",true)}>{data.push?"Usar este aparelho":"Ativar neste aparelho"}</Button>}
          {data.push && <Button variant="ghost" size="sm" type="button" onClick={()=>mudar("push",false)}>Desativar avisos no celular</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{data.push?"Um aparelho vinculado. Ativar em outro substitui o anterior. ":""}{!suporta?"Este navegador não oferece notificações neste modo. ":""}No iPhone, adicione o PRAZZO à Tela de Início e abra pelo ícone. Use um aparelho pessoal.</p>
      </fieldset>
      <fieldset disabled={ocupado} className="space-y-2">
        <legend className="font-medium mb-1">O que receber</legend>
        <label className="flex items-center gap-2"><input type="checkbox" checked={data.publicacoes} onChange={e=>mudar("publicacoes",e.target.checked)}/> Novas publicações do DJEN dos últimos 7 dias</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={data.prazos} onChange={e=>mudar("prazos",e.target.checked)}/> Prazos salvos · 5, 2 e 1 dia antes e no vencimento</label>
      </fieldset>
      <p className="text-xs text-muted-foreground">Os lembretes contam dias corridos até a data do painel, inclusive se ajustada manualmente. Confira sempre os autos e os canais oficiais.</p>
      <p role="status">{ocupado?"Salvando…":aviso}</p>
    </>}
  </section>;
}
