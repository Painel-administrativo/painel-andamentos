import { play } from "@/lib/play";
import Apresentacao from "@/pages/Apresentacao";
import { Documentos, Empresa } from "./Empresa";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginInput, signupInput } from "@shared/auth-schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { BrandMark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Bell, MailCheck, CalendarClock, LockKeyhole, LogOut, Scale } from "lucide-react";

type Session = {expiresAt:number;uid:string;email:string;nome:string;role:'admin'|'usuario'};
const AuthContext = createContext<{logout:()=>Promise<void>;busy:boolean;user:Session|null}>({logout:async()=>{},busy:false,user:null});
export const useAuth=()=>useContext(AuthContext);
export function LogoutButton() {
  const auth = useContext(AuthContext);
  return <Button variant="outline" size="sm" disabled={auth.busy} onClick={auth.logout} data-testid="button-logout">
    <LogOut className="h-4 w-4 mr-1.5" /> Sair
  </Button>;
}
export function LegacyEntry() {
  const target = "https://prazzo.app.br/" + (location.hash || "#/");
  useEffect(() => {
    if (["andamentos-cf.pplx.app","www.prazzo.app.br","painel-andamentos-backend.vercel.app"].includes(location.hostname)) location.replace(target);
  }, [target]);
  return <main className="min-h-screen grid place-items-center p-6 app-backdrop text-foreground">
    <div className="max-w-md space-y-5 text-center rounded-2xl border bg-card p-8 shadow-lg">
      <div className="flex justify-center"><BrandMark size={52} /></div>
      <h1 className="text-xl font-semibold">Painel de Andamentos</h1>
      <p className="text-muted-foreground">O painel agora tem acesso protegido. Seus processos continuam no aplicativo.</p>
      <Button asChild><a href={target} target="_blank" rel="noopener noreferrer">Abrir painel com login</a></Button>
      <p className="text-sm text-muted-foreground">Entre ou cadastre-se com o Google ou com e-mail e senha.</p>
    </div>
  </main>;
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recuperar,modo]=useState<"pedir"|"trocar"|null>(()=>
    new URLSearchParams(location.search).get("login")==="reset"?"trocar":null);
  const [cadastro, setCadastro] = useState(location.hash==="#/cadastro");
  const [apresentar,setApresentar]=useState(location.hash==="#/conhecer");
  const [inicio,setInicio]=useState(()=>!matchMedia("(display-mode: standalone)").matches &&
    !new URLSearchParams(location.search).has("login") && !new URLSearchParams(location.search).has("stripe") &&
    ["","#/","#/conhecer"].includes(location.hash));
  const [aviso, setAviso] = useState("");
  const enviando=useRef(false);
  const [pausa,setPausa]=useState(0);
  useEffect(()=>{
    if(!pausa)return;
    const timer=setTimeout(()=>setPausa(0),Math.max(0,pausa-Date.now()));
    return ()=>clearTimeout(timer);
  },[pausa]);
  const [pendente,aguardarEmail]=useState<string|null>(null);
  const [segundos,contar]=useState(0);
  useEffect(()=>{
    if(!pausa){contar(0);return;}
    const atualizar=()=>contar(Math.max(0,Math.ceil((pausa-Date.now())/1000)));
    atualizar();
    const id=window.setInterval(atualizar,1000);
    return ()=>window.clearInterval(id);
  },[pausa]);
  const [confirmacao, setConfirmacao] = useState("");
  const epoch = useRef(0);
  const identity=useRef<string|null>(null);
  const form = useForm({ resolver: zodResolver(loginInput), defaultValues: { email: "", password: "" } });
  useEffect(()=>{
    function navegar(){
      aguardarEmail(null);
      setApresentar(location.hash==="#/conhecer");
      if(identity.current && ["#/cadastro","#/entrar"].includes(location.hash)){
        location.replace("#/");
        return;
      }
      setInicio(["","#/","#/conhecer"].includes(location.hash));
      setCadastro(location.hash==="#/cadastro");
      setError("");setAviso("");setConfirmacao("");
      form.setValue("password","");
      window.scrollTo(0,0);
    }
    window.addEventListener("hashchange",navegar);
    return ()=>window.removeEventListener("hashchange",navegar);
  },[form]);
  function voltarAoPainel(){
    if(["#/cadastro","#/entrar"].includes(location.hash)){
      history.replaceState(null,"",location.pathname+"#/");
    }
  }
  const clear = useCallback(() => {
    epoch.current++;
    setSession(null);identity.current=null;
    try{localStorage.removeItem('painel-andamentos:lotes:v1');}catch{}
    void queryClient.cancelQueries();
    queryClient.clear();
  }, []);
  const check = useCallback(async () => {
    const generation = epoch.current;
    try {
      const res = await apiRequest("GET", "/api/auth/session");
      const data = await res.json();
      if (generation !== epoch.current) return;
      if (data.authenticated) {
        voltarAoPainel();
        if(identity.current!==data.uid){void queryClient.cancelQueries();queryClient.clear();}
        identity.current=data.uid;setSession(data);
      }
      else { if(identity.current)setInicio(false); clear(); }
    } catch {
      if (generation === epoch.current) { clear(); setError("Não foi possível conferir sua sessão. Tente novamente."); }
    } finally { setLoading(false); }
  }, [clear]);
  useEffect(() => {
    const result = new URLSearchParams(location.search).get("login");
    if (result) {
      try {
        const area = sessionStorage.getItem("prazzo:voltar-admin");
        sessionStorage.removeItem("prazzo:voltar-admin");
        if (result === "success" && area === "1") history.replaceState(null, "", location.pathname + "#/minha-area");
      } catch { /* Navegador com armazenamento desativado */ }
    }
    if(result==="reset-failed")setError("Link expirado. Solicite outro em Esqueci minha senha.");
    if (result === "email-check") setAviso("Entre com seu e-mail e senha. Se a confirmação ainda estiver pendente, solicite um novo link.");
    if (result === "email") setAviso("Entre com seu e-mail e senha para concluir o acesso.");
    if (result === "email-failed") setError("O link de confirmação é inválido ou expirou. Use o link mais recente ou solicite outro abaixo.");
    if (result === "failed") setError("Não foi possível concluir o acesso. Tente novamente com o Google. Se sua conta estiver bloqueada, procure a administração.");
    if (location.search) history.replaceState(null, "", location.pathname + (location.hash || "#/"));
    void check();
    const expired = () => { setInicio(false); clear(); setError("Sua sessão terminou. Entre novamente."); setLoading(false); };
    window.addEventListener("auth-expired", expired);
    window.addEventListener("focus", check);
    return () => { window.removeEventListener("auth-expired", expired); window.removeEventListener("focus", check); };
  }, [check, clear]);
  useEffect(() => {
    if (!session) return;
    const interval = window.setInterval(check, 60_000);
    const timer = window.setTimeout(() => { clear(); setError("Sua sessão terminou. Entre novamente."); }, Math.max(0, session.expiresAt - Date.now()));
    return () => { clearInterval(interval); clearTimeout(timer); };
  }, [session, check, clear]);
  async function passwordLogin(value: { email: string; password: string }) {
    if(enviando.current || (cadastro && pausa>Date.now()))return;
    enviando.current=true;
    setBusy(true); setError(""); setAviso("");
    try {
      if (cadastro) {
        const dados=signupInput.safeParse(value);
        if(!dados.success){setError("A senha deve ter entre 10 e 256 caracteres.");return;}
        if(confirmacao!==value.password){setError("As senhas não coincidem.");return;}
        await apiRequest("POST","/api/auth/signup",dados.data);
        setPausa(Date.now()+60000);
        setCadastro(false);
        aguardarEmail(dados.data.email);
        return;
      }
      const result = await (await apiRequest("POST", "/api/auth/password", value)).json();
      voltarAoPainel(); clear(); identity.current=result.uid;setSession(result); form.reset();
    } catch (e) {
      if(!cadastro && (e as {status?:number}).status===409){
        aguardarEmail(value.email);
        setAviso("Seu acesso está pendente de confirmação.");
        return;
      }
      if(cadastro && (e as {status?:number}).status===429)setPausa(Date.now()+60000);
      setError((e as Error).message);
    }
    finally { enviando.current=false; setBusy(false); form.setValue("password", ""); setConfirmacao(""); }
  }
  async function reenviar(email:string){
    if(enviando.current || pausa>Date.now())return;
    enviando.current=true;
    setBusy(true);setAviso("");setError("");
    try {
      await apiRequest("POST","/api/auth/reenviar-confirmacao",{email});
      setAviso("Se houver um cadastro pendente, você receberá uma nova mensagem. Use o link mais recente.");
      setPausa(Date.now()+60000);
    }catch(e){
      if((e as {status?:number}).status===429)setPausa(Date.now()+60000);
      setError((e as Error).message);
    }finally{enviando.current=false;setBusy(false);}
  }
  async function googleLogin() {
    setBusy(true); setError("");
    try {
      const { url } = await (await apiRequest("POST", "/api/auth/google", {})).json();
      try { sessionStorage.setItem("prazzo:voltar-admin", location.hash === "#/minha-area" ? "1" : "0"); } catch {}
      location.assign(url);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await apiRequest("POST", "/api/auth/logout", {}); setInicio(false); clear(); setError(""); }
    catch { setError("Não foi possível sair. Tente novamente antes de deixar o dispositivo."); }
    finally { setBusy(false); }
  }
  if (loading) return <main className="min-h-screen grid place-items-center app-backdrop text-muted-foreground" role="status">
    <div className="flex flex-col items-center gap-4">
      <span className="animate-pulse"><BrandMark size={48} /></span>
      <span className="text-sm">Conferindo acesso…</span>
    </div>
  </main>;
  if(recuperar) return <main className="min-h-dvh grid place-items-center p-5 app-backdrop">
    <form className="w-full max-w-md rounded-2xl border bg-card p-6 space-y-5" onSubmit={async e=>{
      e.preventDefault();
      if(enviando.current)return;
      const dados=new FormData(e.currentTarget);
      const password=String(dados.get("password")||"");
      if(recuperar==="trocar" && password!==dados.get("confirmar")){setError("As senhas não coincidem.");return;}
      enviando.current=true;setBusy(true);setError("");setAviso("");
      try{
        if(recuperar==="pedir"){
          await apiRequest("POST","/api/auth/recuperar",{email:String(dados.get("email")).trim()});
          setPausa(Date.now()+60000);
          setAviso("Se houver uma conta para este endereço, você receberá um link. Confira também o spam. Abra o link neste navegador em até 30 minutos.");
        }else{
          await apiRequest("POST","/api/auth/redefinir",{password});
          clear();setInicio(false);setCadastro(false);modo(null);form.reset();
          setAviso("Senha alterada. Entre com a nova senha.");
        }
      }catch(err){setError((err as Error).message);}
      finally{enviando.current=false;setBusy(false);}
    }}>
      <BrandMark size={44}/>
      <h1 className="text-xl font-bold">{recuperar==="pedir"?"Recuperar senha":"Criar nova senha"}</h1>
      {recuperar==="pedir"?<>
        <p className="text-sm">Informe o e-mail da sua conta PRAZZO. Abra o link neste mesmo navegador.</p>
        <label className="block">E-mail<Input name="email" type="email" required autoComplete="email" defaultValue={form.getValues("email")}/></label>
      </>:<>
        <label className="block">Nova senha · mínimo de 10 caracteres<Input name="password" type="password" required minLength={10} maxLength={256} autoComplete="new-password"/></label>
        <label className="block">Confirme a nova senha<Input name="confirmar" type="password" required minLength={10} maxLength={256} autoComplete="new-password"/></label>
      </>}
      {aviso&&<p role="status" className="text-sm">{aviso}</p>}
      {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
      <Button className="w-full" disabled={busy||(recuperar==="pedir"&&!!pausa)}>{busy?"Aguarde…":recuperar==="trocar"?"Salvar nova senha":pausa?"Aguarde para reenviar":"Enviar link de recuperação"}</Button>
      <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={()=>{modo(null);setError("");setAviso("");setInicio(false);}}>Voltar para entrar</Button>
    </form>
  </main>;
  if (!play && apresentar) return <Apresentacao/>;
  if(play && session?.role==="admin") return <main className="p-6">O aplicativo é destinado aos clientes. <Button onClick={logout}>Sair</Button></main>;
  if (session) return <AuthContext.Provider value={{ logout, busy,user:session }} key={session.uid}>
    <div className="flex min-h-screen min-h-dvh flex-col app-backdrop">
      {error && <div role="alert" className="bg-destructive text-destructive-foreground p-3 text-center">{error}</div>}
      <div className="flex-1">{children}</div>
      <Empresa />
    </div>
  </AuthContext.Provider>;
  if(pendente!==null){
    const voltar=(novo:boolean)=>{
      setCadastro(novo);setInicio(false);setError("");setAviso("");aguardarEmail(null);
      form.reset({email:pendente,password:""});
      history.replaceState(null,"",location.pathname+(novo?"#/cadastro":"#/entrar"));
    };
    return <div className="flex flex-col min-h-dvh app-backdrop">
      <main className="flex-1 grid place-items-center p-4">
        <section aria-labelledby="confirmar-email" className="w-full max-w-md space-y-5 rounded-2xl border bg-card p-5 sm:p-8 text-center shadow-xl">
          <MailCheck aria-hidden="true" className="mx-auto h-14 w-14 rounded-2xl bg-primary/10 p-3 text-primary"/>
          <h1 id="confirmar-email" tabIndex={-1} autoFocus className="text-2xl font-bold">Confirme seu e-mail</h1>
          {aviso&&<p role="status" className="text-sm font-medium text-primary">{aviso}</p>}
          <p className="text-sm">Para concluir o cadastro, abra a mensagem do PRAZZO em
            <strong className="block mt-2 [overflow-wrap:anywhere]">{pendente}</strong>
          </p>
          <p className="text-sm text-muted-foreground">Clique no link de confirmação e entre com sua senha. Se a mensagem não chegar, confira o spam e o lixo eletrônico.</p>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="space-y-2">
            <Button className="w-full" disabled={busy} onClick={()=>voltar(false)}>Já confirmei, entrar</Button>
            <Button variant="outline" className="w-full h-auto whitespace-normal" disabled={busy||!!pausa}
              onClick={()=>reenviar(pendente)}>{busy?"Aguarde…":pausa?"Reenviar em "+segundos+" s":"Reenviar e-mail de confirmação"}</Button>
            <Button variant="ghost" disabled={busy} onClick={()=>voltar(true)}>Corrigir endereço de e-mail</Button>
          </div>
          <p className="text-xs text-muted-foreground">Já tem conta? Entre pelo método usado no primeiro acesso.</p>
        </section>
      </main><Empresa />
    </div>;
  }
  if (!play && inicio && !aviso && !error) return <Apresentacao/>;
  return <div className="flex min-h-screen min-h-dvh flex-col app-backdrop">{!play && <a className="mx-auto mt-4 text-sm text-primary underline" href="#/conhecer">Voltar à apresentação</a>}<main className="flex-1 grid place-items-center text-foreground p-5 sm:p-8">
    <div className="grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1fr_minmax(0,28rem)]">
    <div className="hidden lg:block space-y-8 pr-6">
      <div className="flex items-center gap-3"><BrandMark size={48} /><div>
        <p className="text-2xl font-extrabold tracking-tight">PRAZZO</p>
        <p className="text-sm text-muted-foreground">Painel de Andamentos</p></div></div>
      <h2 className="text-4xl font-extrabold leading-tight tracking-tight text-balance">
        Seus processos, publicações e prazos <span className="bg-gradient-to-r from-primary to-blue-600 bg-clip-text text-transparent dark:to-blue-400">em um só lugar.</span>
      </h2>
      <ul className="space-y-4 text-muted-foreground">
        {([[Scale,"Consulta de andamentos pelo DataJud do CNJ"],[Bell,"Consulta diária às publicações do DJEN"],[CalendarClock,"Calendário forense e suspensões para não perder prazos"]] as const).map(([Icone,texto])=>
          <li key={texto} className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Icone className="h-[18px] w-[18px]" /></span><span className="pt-1.5">{texto}</span></li>)}
      </ul>
    </div>
    <section className="w-full rounded-2xl border bg-card/95 p-7 sm:p-8 shadow-xl backdrop-blur space-y-6">
      <div className="flex gap-3 items-center lg:hidden"><BrandMark size={40} /><h1 className="text-xl font-bold tracking-tight">Painel de Andamentos</h1></div>
      <div><h2 className="text-xl font-bold flex gap-2 items-center"><LockKeyhole className="h-5 w-5 text-primary" /> Acesse o PRAZZO</h2>
        <p className="text-sm text-muted-foreground mt-2">Crie sua conta gratuitamente com o Google ou com e-mail e senha. A assinatura é contratada separadamente.</p></div>
      <Documentos />
      <Button className="w-full min-h-11 text-[15px] shadow-sm" disabled={busy} onClick={googleLogin} data-testid="button-google"><GoogleIcon /> Entrar ou cadastrar-se com Google</Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou com e-mail<span className="h-px flex-1 bg-border" /></div>
      <div className="grid grid-cols-2 rounded-xl bg-muted p-1 gap-1" role="group" aria-label="Acesso com e-mail">
        {[false,true].map(novo=><Button key={String(novo)} type="button" variant="ghost" className={cadastro===novo?"bg-card text-foreground shadow-sm rounded-lg":"text-muted-foreground rounded-lg"} aria-pressed={cadastro===novo} disabled={busy}
          onClick={()=>{setCadastro(novo);setError("");setAviso("");setConfirmacao("");form.reset({email:form.getValues("email"),password:""});}}>
          {novo?"Criar conta":"Entrar"}
        </Button>)}
      </div>
      {aviso&&<p role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">{aviso}</p>}
      <Form {...form}><form onSubmit={form.handleSubmit(passwordLogin)} className="space-y-4">
        <FormField control={form.control} name="email" render={({ field }) => <FormItem><FormLabel>E-mail</FormLabel><FormControl><Input {...field} type="email" autoComplete="username" data-testid="input-email" /></FormControl><FormMessage /></FormItem>} />
        <FormField control={form.control} name="password" render={({ field }) => <FormItem><FormLabel>Senha do aplicativo</FormLabel><FormControl><Input {...field} type="password" autoComplete={cadastro?"new-password":"current-password"} data-testid="input-password" /></FormControl><FormMessage /></FormItem>} />
        {cadastro&&<div className="space-y-2">
          <p className="text-xs text-muted-foreground">Use pelo menos 10 caracteres. Confirme o e-mail antes de entrar.</p>
          <label className="block text-sm font-medium" htmlFor="confirmar-senha">Confirme a senha</label>
          <Input id="confirmar-senha" type="password" autoComplete="new-password" required value={confirmacao} onChange={e=>setConfirmacao(e.target.value)}/>
        </div>}
        <Button className="w-full min-h-10" variant="outline" type="submit" disabled={busy || (cadastro && !!pausa)} data-testid="button-login">{busy ? "Aguarde…" : cadastro && pausa ? "Aguarde antes de solicitar outro link" : cadastro ? "Cadastrar com e-mail" : "Entrar com senha"}</Button>
      </form></Form>
      {!cadastro && <Button type="button" variant="ghost" className="w-full h-auto whitespace-normal text-primary underline" disabled={busy}
        onClick={async()=>{
          if(!await form.trigger("email",{shouldFocus:true}))return;
          form.setValue("password","");setError("");setAviso("");aguardarEmail(form.getValues("email"));
        }}>Não recebi o e-mail de confirmação</Button>}
      {!cadastro && <Button type="button" variant="ghost" className="w-full text-primary underline" disabled={busy}
        onClick={()=>{form.setValue("password","");setAviso("");setError("");modo("pedir");}}>Esqueci minha senha</Button>}
      {error && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="text-error">{error}</p>}
      <p className="text-xs text-muted-foreground leading-relaxed">Se você usa o Google, não precisa preencher os campos de senha. Sessão de até 8 horas; utilize Sair ao terminar.</p>
    </section>
    </div>
  </main><Empresa /></div>;
}

function GoogleIcon() {
  return <span className="grid h-5 w-5 place-items-center rounded-full bg-white" aria-hidden="true">
    <svg viewBox="0 0 48 48" className="h-3.5 w-3.5">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  </span>;
}
