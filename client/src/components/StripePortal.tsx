import {useMutation,useQuery} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from './ui/button';
import {cnjRelatorio} from '@shared/relatorios';
type Row={id:string;processo_id:string;estado:string;proxima:string|null};
type Fatura={data:number;valor:number;status:string};
const nomes:Record<string,string>={pendente:'Cadastro em andamento',trialing:'Período gratuito',active:'Ativa',past_due:'Em atraso',paid:'Paga',open:'Em aberto',draft:'Rascunho',void:'Anulada',uncollectible:'Incobrável',unpaid:'Não paga'};
const data=(d:Date)=>d.toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
export function StripePortal({cliente,processos}:{cliente?:string;processos:{id:number;numero:string}[]}){
 const url='/api/portal/stripe'+(cliente?'?cliente='+cliente:'');
 const q=useQuery<{ativo:boolean;rows:Row[]}>({queryKey:[url],queryFn:async()=>(await apiRequest('GET',url)).json(),staleTime:0,retry:false,refetchInterval:r=>r.state.data?.rows?.some(x=>x.estado==='pendente')?15000:false});
 const m=useMutation({mutationFn:async(body:{acao:string;processo:number;id?:string}):Promise<{url?:string;faturas?:Fatura[]}>=>{
  const result=await apiRequest('POST',url,body);return result.json();
 },onSettled:r=>{if(r?.url)window.location.assign(r.url);else void q.refetch();}});
 if(q.isError)return <p role="alert">Não foi possível consultar as assinaturas de teste.</p>;
 if(!q.data?.ativo)return null;
 return <section className="rounded border p-4 space-y-3"><h2 className="font-semibold text-lg">Assinaturas · Teste Stripe</h2>
 <p className="text-sm">R$ 3,00 por processo a cada 30 dias. Primeira cobrança simulada 30 dias após cada adesão. Use apenas cartão de teste. O cancelamento é imediato.</p>
 <Button variant="outline" size="sm" onClick={()=>void q.refetch()}>Atualizar assinaturas</Button>
 {processos.map(p=>{
 const r=q.data?.rows.find(x=>Number(x.processo_id)===p.id);
 const agir=(acao:string)=>m.mutate({acao,processo:p.id,id:r?.id});
 return <div className="border-t pt-3 space-y-2 text-sm" key={p.id}>
 <p>{cnjRelatorio(p.numero)} · {r?nomes[r.estado]||r.estado:'Sem assinatura'} {r?.proxima&&' · Fim do ciclo em '+data(new Date(r.proxima))}</p>
 <div className="flex gap-2 flex-wrap">
 {!cliente&&(!r||r.estado==='pendente')&&<Button size="sm" disabled={m.isPending} onClick={()=>agir('assinar')}>{r?'Retomar cadastro':'Cadastrar cartão e assinar'}</Button>}
 {r&&r.estado!=='pendente'&&<Button variant="outline" size="sm" disabled={m.isPending} onClick={()=>agir('faturas')}>Últimas 12 faturas</Button>}
 {r&&<Button size="sm" variant="outline" disabled={m.isPending} onClick={()=>{if(window.confirm('Encerrar a adesão de teste deste processo agora?'))agir('cancelar');}}>Cancelar adesão</Button>}</div>
 {m.variables?.processo===p.id&&m.data?.faturas?.map((f,i)=><p key={i}>{data(new Date(f.data*1000))} · {(f.valor/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} · {nomes[f.status]||f.status}</p>)}
 {m.variables?.processo===p.id&&m.isError&&<p role="alert">Operação não concluída. Atualize as assinaturas e confira o estado antes de tentar novamente.</p>}
 </div>})}</section>;
}
