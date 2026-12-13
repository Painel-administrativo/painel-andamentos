import {Panico,Alertas} from "@/components/Panico";
import {PortalCliente} from '@/components/PortalCliente';
import {Usuarios} from '@/components/Usuarios';
import {Button} from '@/components/ui/button';
import {useAuth,LogoutButton} from '@/components/AuthGate';
import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/lib/theme";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import PublicacaoPublica from "@/pages/publicacao-publica";
import { InstalarPWA } from "@/components/InstalarPWA";
import AuthGate, { LegacyEntry } from "@/components/AuthGate";

function AppRouter() {
  const {user}=useAuth();
  if(user?.role==='usuario')return <><PortalCliente/><Panico/></>;
  return (
    <>
    {user?.role==="admin" && <Alertas/>}
    <Switch>
      {user?.role==='admin' && <Route path="/minha-area">
        <div><main className="mx-auto max-w-5xl p-4 sm:p-7 space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-sm">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Minha área</h1>
              <p className="text-sm text-muted-foreground">Administrador · {user.nome}</p>
            </div>
            <div className="flex gap-2">
              <Button asChild size="sm"><a href="#/">Voltar ao painel</a></Button>
              <LogoutButton/>
            </div>
          </header>
          <Usuarios/>
        </main></div>
      </Route>}
      <Route path="/" component={Home} />
      <Route path="/pub/:idToken" component={PublicacaoPublica} />
      <Route component={NotFound} />
    </Switch></>
  );
}

function App() {
  const native = ["prazzo.app.br", "localhost", "127.0.0.1"].includes(location.hostname);
  if (!native) return <ThemeProvider><LegacyEntry /></ThemeProvider>;
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <AuthGate>
            <Router hook={useHashLocation}>
              <AppRouter />
            </Router>
            <InstalarPWA />
          </AuthGate>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
