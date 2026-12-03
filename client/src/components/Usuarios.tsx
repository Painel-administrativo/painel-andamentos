import {useState} from 'react';
import {useMutation,useQuery} from '@tanstack/react-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
type Usuario={id:string;nome:string;email:string;papel:'admin'|'usuario';ativo:boolean;versao:number;acessou:boolean;processos:number;contatos:number};
export function Usuarios(){
 const[email,setEmail]=useState(''),[nome,setNome]=useState('');
 const q=useQuery<Usuario[]>({queryKey:['/api/admin/usuarios'],staleTime:0});
 const atualizar=()=>queryClient.invalidateQueries({queryKey:['/api/admin/usuarios']});
 const criar=useMutation({mutationFn:async()=>(await apiRequest('POST','/api/admin/usuarios',{email,nome})).json(),onSuccess:()=>{setEmail('');setNome('');atualizar();}});
 const alterar=useMutation({mutationFn:async(u:Usuario)=>(await apiRequest('PATCH',`/api/admin/usuarios/${u.id}`,{ativo:!u.ativo,versao:u.versao})).json(),onSuccess:atualizar});
 return <section className="space-y-5"><div><h2 className="text-xl font-semibold">Usuários e permissões</h2><p className="text-sm text-muted-foreground">Autorize o e-mail exato da conta Google. Cada usuário tem seus próprios processos, publicações, contatos e relatórios. Os dados existentes permanecem na conta administradora.</p></div>
 <form className="rounded border p-4 space-y-3" onSubmit={e=>{e.preventDefault();criar.mutate();}}><h3 className="font-medium">Autorizar usuário</h3><label className="block text-sm">Nome<Input required minLength={2} maxLength={120} value={nome} onChange={e=>setNome(e.target.value)}/></label><label className="block text-sm">E-mail da conta Google<Input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label><Button disabled={criar.isPending||nome.trim().length<2||!email.trim()}>Autorizar acesso</Button><p className="text-xs text-muted-foreground">Depois de autorizado, o usuário abre este aplicativo e escolhe Entrar com Google. Nenhum e-mail é enviado automaticamente. Não há cobrança nesta etapa.</p></form>
 {q.isLoading&&<p>Carregando usuários…</p>}{[q.error,criar.error,alterar.error].filter(Boolean).map((e,i)=><p key={i} role="alert" className="text-destructive text-sm">{e!.message}</p>)}
 <div className="space-y-3">{q.data?.map(u=><article className="rounded border p-4 space-y-2" key={u.id}><p className="font-medium">{u.nome} · {u.papel==='admin'?'Administrador':u.ativo?'Acesso liberado':'Acesso bloqueado'}</p><p className="text-sm break-all">{u.email}</p><p className="text-xs text-muted-foreground">{u.processos} processos · {u.contatos} contatos · {u.acessou?'Conta vinculada':'Aguardando primeiro login'}</p>{u.papel==='usuario'&&<Button size="sm" variant="outline" disabled={alterar.isPending} onClick={()=>{if(u.ativo&&!window.confirm(`Bloquear o acesso de ${u.nome}? Os dados serão preservados.`))return;alterar.mutate(u);}}>{u.ativo?'Bloquear acesso':'Liberar acesso'}</Button>}</article>)}</div><p className="text-sm text-muted-foreground">O bloqueio impede as próximas requisições, inclusive em sessões já abertas. Ele não exclui os dados. O acesso de teste não possui liberação automática.</p></section>;
}
