import { Empresa } from "./Empresa";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginInput, signupInput } from "@shared/auth-schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { LockKeyhole, LogOut } from "lucide-react";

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
  return <main className="min-h-screen grid place-items-center p-6 bg-background text-foreground">
    <div className="max-w-md space-y-5 text-center">
      <div className="flex justify-center text-primary"><Logo /></div>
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
  const [cadastro, setCadastro] = useState(false);
  const [aviso, setAviso] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const epoch = useRef(0);
  const identity=useRef<string|null>(null);
  const form = useForm({ resolver: zodResolver(loginInput), defaultValues: { email: "", password: "" } });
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
        if(identity.current!==data.uid){void queryClient.cancelQueries();queryClient.clear();}
        identity.current=data.uid;setSession(data);
      }
      else clear();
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
    if (result === "email") setAviso("Entre com seu e-mail e senha para concluir o acesso.");
    if (result === "email-failed") setError("O link de confirmação é inválido ou expirou. Tente novamente.");
    if (result === "failed") setError("Não foi possível concluir o acesso. Tente novamente com o Google. Se sua conta estiver bloqueada, procure a administração.");
    if (location.search) history.replaceState(null, "", location.pathname + (location.hash || "#/"));
    void check();
    const expired = () => { clear(); setError("Sua sessão terminou. Entre novamente."); setLoading(false); };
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
    setBusy(true); setError("");
    try {
      if (cadastro) {
        const dados=signupInput.safeParse(value);
        if(!dados.success){setError("A senha deve ter entre 10 e 256 caracteres.");return;}
        if(confirmacao!==value.password){setError("As senhas não coincidem.");return;}
        await apiRequest("POST","/api/auth/signup",dados.data);
        setCadastro(false);
        setAviso("Se o endereço estiver disponível, você receberá um link de confirmação. Confira também o spam. Depois, entre com sua senha. Se já tiver conta, use o método de acesso original.");
        return;
      }
      const result = await (await apiRequest("POST", "/api/auth/password", value)).json();
      clear(); identity.current=result.uid;setSession(result); form.reset();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); form.setValue("password", ""); setConfirmacao(""); }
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
    try { await apiRequest("POST", "/api/auth/logout", {}); clear(); setError(""); }
    catch { setError("Não foi possível sair. Tente novamente antes de deixar o dispositivo."); }
    finally { setBusy(false); }
  }
  if (loading) return <main className="min-h-screen grid place-items-center text-muted-foreground" role="status">Conferindo acesso…</main>;
  if (session) return <AuthContext.Provider value={{ logout, busy,user:session }} key={session.uid}>
    {error && <div role="alert" className="bg-destructive text-destructive-foreground p-3 text-center">{error}</div>}
    <Empresa />
    {children}
  </AuthContext.Provider>;
  return <div className="flex min-h-screen flex-col"><Empresa /><main className="flex-1 grid place-items-center bg-background text-foreground p-5">
    <section className="w-full max-w-md rounded-xl border bg-card p-7 shadow-sm space-y-6">
      <div className="flex gap-3 items-center text-primary"><Logo /><h1 className="text-xl font-semibold">Painel de Andamentos</h1></div>
      <div><h2 className="text-lg font-semibold flex gap-2 items-center"><LockKeyhole className="h-5 w-5" /> Acesse o PRAZZO</h2>
        <p className="text-sm text-muted-foreground mt-2">Crie sua conta gratuitamente com o Google ou com e-mail e senha. A assinatura é contratada separadamente.</p></div>
      <Button className="w-full" disabled={busy} onClick={googleLogin} data-testid="button-google">Entrar ou cadastrar-se com Google</Button>
      <div className="grid grid-cols-2 rounded-lg bg-muted p-1 gap-1" role="group" aria-label="Acesso com e-mail">
        {[false,true].map(novo=><Button key={String(novo)} type="button" variant={cadastro===novo?"outline":"ghost"} aria-pressed={cadastro===novo} disabled={busy}
          onClick={()=>{setCadastro(novo);setError("");setAviso("");setConfirmacao("");form.reset({email:form.getValues("email"),password:""});}}>
          {novo?"Criar conta":"Entrar"}
        </Button>)}
      </div>
      {aviso&&<p role="status" className="rounded-lg border p-3 text-sm">{aviso}</p>}
      <Form {...form}><form onSubmit={form.handleSubmit(passwordLogin)} className="space-y-4">
        <FormField control={form.control} name="email" render={({ field }) => <FormItem><FormLabel>E-mail</FormLabel><FormControl><Input {...field} type="email" autoComplete="username" data-testid="input-email" /></FormControl><FormMessage /></FormItem>} />
        <FormField control={form.control} name="password" render={({ field }) => <FormItem><FormLabel>Senha do aplicativo</FormLabel><FormControl><Input {...field} type="password" autoComplete={cadastro?"new-password":"current-password"} data-testid="input-password" /></FormControl><FormMessage /></FormItem>} />
        {cadastro&&<div className="space-y-2">
          <p className="text-xs text-muted-foreground">Use pelo menos 10 caracteres. Confirme o e-mail antes de entrar.</p>
          <label className="block text-sm font-medium" htmlFor="confirmar-senha">Confirme a senha</label>
          <Input id="confirmar-senha" type="password" autoComplete="new-password" required value={confirmacao} onChange={e=>setConfirmacao(e.target.value)}/>
        </div>}
        <Button className="w-full" variant="outline" type="submit" disabled={busy} data-testid="button-login">{busy ? "Aguarde…" : cadastro ? "Cadastrar com e-mail" : "Entrar com senha"}</Button>
      </form></Form>
      {error && <p className="text-sm text-destructive" role="alert" data-testid="text-error">{error}</p>}
      <p className="text-xs text-muted-foreground leading-relaxed">Se você usa o Google, não precisa preencher os campos de senha. Sessão de até 8 horas; utilize Sair ao terminar.</p>
    </section>
  </main></div>;
}
