import { AvisoCuradorias } from "@/components/Chat";
import { VerificacaoAndamentos } from "@/components/VerificacaoAndamentos";
import {Usuarios} from '@/components/Usuarios';
import {useAuth} from '@/components/AuthGate';
import {Contatos} from "@/components/Contatos";
import {aguardarDatajud,registrarPausaDatajud,verificarPausaDatajud,intervaloRetomada} from "@/lib/datajud-pausa";
import {useAndamentosLotes,resumoLotes,retomadaTexto} from "@/hooks/use-andamentos-lotes";
import { RelatoriosEscritorios } from "@/components/RelatoriosEscritorios";
import { CalendarioSuspensoes } from "@/components/CalendarioSuspensoes";
import { HistoricoDjen } from "@/components/HistoricoDjen";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "@/lib/theme";
import { BrandMark } from "@/components/Logo";
import { LogoutButton } from "@/components/AuthGate";
import { ProcessoDialog } from "@/components/ProcessoDialog";
import { BulkAddDialog } from "@/components/BulkAddDialog";
import { Timeline } from "@/components/Timeline";
import { CardPublicacoes } from "@/components/CardPublicacoes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sun,
  Moon,
  RefreshCw,
  Plus,
  ClipboardPaste,
  Search,
  ChevronRight,
  ExternalLink,
  Download,
  Pencil,
  Trash2,
  Inbox,
  Copy,
  Mail,
  LayoutDashboard,
  Briefcase,
  Newspaper,
  History,
  CalendarDays,
  BarChart3,
  Users,
  UserCog,
  ShieldCheck,
  ArrowUpDown,
  ChevronDown,
  Clock,
} from "lucide-react";
import {
  formatarCNJ,
  normalizarNumero,
  formatarData,
  formatarDataHora,
  tempoRelativo,
  urlPortal,
  ultimaMovimentacao,
} from "@/lib/cnj";
import type { ProcessoComSnapshot } from "@shared/schema";

const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

// Regex que reconhece linhas de visita nas observações.
// Formato: [DD/MM/AAAA HH:MM] Visitado
const REGEX_VISITA = /\[(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})\]\s*Visitado/i;

export default function Home() {
  const isAdmin=useAuth().user?.role==='admin';

  const { toast } = useToast();
  const { theme, toggle } = useTheme();

  const [aba, setAba] = useState<"painel" | "processos" | "publicacoes" | "logs" | "calendario" | "relatorios" | "contatos" | "usuarios">("painel");
  const [busca, setBusca] = useState("");
  const [filtroTribunal, setFiltroTribunal] = useState<"Todos" | "TJRJ" | "TRF2" | "TRT1" | "TJSP" | "TJRS">("Todos");
  const [soRecentes, setSoRecentes] = useState(false);
  const [soNaoLidos, setSoNaoLidos] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editando, setEditando] = useState<ProcessoComSnapshot | null>(null);
  const [expandido, setExpandido] = useState<number | null>(null);
  const [confirmarDelete, setConfirmarDelete] = useState<ProcessoComSnapshot | null>(null);

  const lotes=useAndamentosLotes(()=>{rebaseNaoLidos();queryClient.invalidateQueries({queryKey:["/api/processos"]});});
  const atualizando=lotes.executando;
  const progresso=lotes.plano?resumoLotes(lotes.plano):"Preparando atualização…";
  const ultimaAtualizacao=lotes.plano?.cursor===lotes.plano?.ids.length?lotes.plano?.atualizadaEm:null;
  const [atualizandoIds, setAtualizandoIds] = useState<Set<number>>(new Set());
  // Modo de atualização: 'todos' (padrão), 'pendentes' (erro/nao_encontrado/sem
  // snapshot) ou '2ograu' (só os marcados como acompanhamento manual).
  const [modoAtualizar, setModoAtualizar] = useState<"todos" | "pendentes" | "2ograu">("todos");
  const soPendentes = modoAtualizar === "pendentes";
  const so2oGrau = modoAtualizar === "2ograu";

  const pararIndividual=useRef(false);
  const individualAtiva=useRef(false);
  const [avisoIndividual,setAvisoIndividual]=useState("");
  useEffect(()=>()=>{pararIndividual.current=true;},[]);
  async function handleAtualizarEste(id: number, apelido: string) {
    if(atualizando){toast({title:"Atualização em lotes em andamento",description:"Aguarde ou pause a sequência antes de consultar individualmente."});return;}
    if(individualAtiva.current){toast({title:"Aguarde a consulta atual ou cancele a espera."});return;}
    individualAtiva.current=true;
    pararIndividual.current=false;
    setAtualizandoIds((prev) => new Set(prev).add(id));
    try {
      let data;
      for(let tentativa=1; ;tentativa++){
        verificarPausaDatajud();
        const resp = await apiRequest("POST", `/api/processos/${id}/atualizar`, {},AbortSignal.timeout(57000));
        data = await resp.json();
        queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
        const pausa=data?.resultado?.esperaSegundos;
        if(!pausa || pararIndividual.current)break;
        registrarPausaDatajud(pausa);
        const motivo=data.resultado.erro||"";
        const segundos=intervaloRetomada(tentativa,pausa,motivo);
        if(segundos===null)break;
        if(!await aguardarDatajud(segundos,()=>pararIndividual.current,
          n=>setAvisoIndividual(n?retomadaTexto(motivo,n,tentativa):"")))return;
      }
      const status = data?.resultado?.status;
      if (status === "ok") {
        toast({ title: "Atualizado", description: apelido });
      } else if (status === "2o_grau") {
        toast({
          title: "2º grau — acompanhamento manual",
          description: `${apelido} — sem cobertura no Datajud. Acompanhe pelo Portal de Serviços (botão "Abrir no portal").`,
        });
      } else if (status === "nao_encontrado") {
        toast({
          title: "Não encontrado no Datajud",
          description: `${apelido} — tentei 3 vezes. Verifique o número ou tente mais tarde.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Erro na consulta",
          description: data?.resultado?.erro || "Falha ao consultar",
          variant: "destructive",
        });
      }
    } catch (e: any) {
      toast({ title: "Falha ao atualizar", description: e?.message, variant: "destructive" });
    } finally {
      individualAtiva.current=false;
      setAtualizandoIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  const { data: processos = [], isLoading, error: erroProcessos, refetch: recarregarProcessos, isFetching: recarregandoProcessos } = useQuery<ProcessoComSnapshot[]>({
    queryKey: ["/api/processos"],
  });

  // Conta processos pendentes (erro / não encontrado / sem snapshot)
  const totalPendentes = useMemo(
    () =>
      processos.filter((p) => {
        const s = p.snapshot?.status;
        return !s || s === "erro" || s === "nao_encontrado";
      }).length,
    [processos],
  );

  // Conta processos marcados como 2º grau (acompanhamento manual)
  const total2oGrau = useMemo(
    () => processos.filter((p) => p.snapshot?.status === "2o_grau").length,
    [processos],
  );

  async function handleAtualizar() {
    if(atualizandoIds.size>0)return;
    if(lotes.pendente){await lotes.executar();return;}
    const ids=processos.filter(p=>soPendentes?(!p.snapshot?.status||["erro","nao_encontrado"].includes(p.snapshot.status)):so2oGrau?p.snapshot?.status==="2o_grau":true).map(p=>Number(p.id));
    if(!ids.length){toast({title:"Nenhum processo para consultar neste modo"});return;}
    await lotes.executar(ids,modoAtualizar);
  }

  async function handleDelete() {
    if (!confirmarDelete) return;
    try {
      await apiRequest("DELETE", `/api/processos/${confirmarDelete.id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
      toast({ title: "Processo removido" });
    } catch (e: any) {
      toast({ title: "Erro ao remover", description: e?.message, variant: "destructive" });
    } finally {
      setConfirmarDelete(null);
    }
  }

  // Função pura para calcular "não lido" a partir dos dados vivos
  function calcularNaoLido(p: ProcessoComSnapshot): boolean {
    const um = ultimaMovimentacao(p.dados);
    return !!um.data && (
      !p.vistoAte || new Date(um.data).getTime() > new Date(p.vistoAte).getTime()
    );
  }

  function ultimaVisita(observacoes: string | null): { texto: string; timestamp: number } | null {
    if (!observacoes) return null;
    let melhor: { texto: string; timestamp: number } | null = null;
    for (const linha of observacoes.split(/\r?\n/)) {
      const m = linha.match(REGEX_VISITA);
      if (!m) continue;
      const [, dd, mm, yyyy, hh, mi] = m;
      const t = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(mi)
      ).getTime();
      if (!melhor || t > melhor.timestamp) {
        melhor = { texto: linha.trim(), timestamp: t };
      }
    }
    return melhor;
  }

  // Insere uma linha 'Visitado agora' no topo das observações.
  async function anotarVisita(id: number, observacoesAtuais: string | null) {
    const agora = new Date();
    const dd = String(agora.getDate()).padStart(2, "0");
    const mm = String(agora.getMonth() + 1).padStart(2, "0");
    const yyyy = agora.getFullYear();
    const hh = String(agora.getHours()).padStart(2, "0");
    const mi = String(agora.getMinutes()).padStart(2, "0");
    const linha = `[${dd}/${mm}/${yyyy} ${hh}:${mi}] Visitado`;
    const novo = observacoesAtuais && observacoesAtuais.trim()
      ? `${linha}\n${observacoesAtuais}`
      : linha;
    try {
      await apiRequest("PATCH", `/api/processos/${id}`, { observacoes: novo });
      queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
      toast({ title: "Visita anotada", description: linha });
    } catch (e: any) {
      toast({
        title: "Erro ao anotar visita",
        description: e?.message,
        variant: "destructive",
      });
    }
  }

  // Ordem congelada enquanto um card está expandido — evita que a linha
  // "pule" pra outra posição ao marcar como lido. A ordem é recalculada
  // quando o card fecha.
  const [ordemCongelada, setOrdemCongelada] = useState<Map<number, number> | null>(null);

  // Função pra rebasear manualmente (não usada mais, mas mantida por segurança)
  function rebaseNaoLidos() {
    setOrdemCongelada(null);
  }

  const [ordenacao, setOrdenacao] = useState<"andamentos" | "alfabetica">("andamentos");

  // Enriquecimento + ordenação + filtros
  const enriquecidos = useMemo(() => {
    const agora = Date.now();
    const alfabeto = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
    return processos
      .map((p) => {
        const um = ultimaMovimentacao(p.dados);
        const classe = p.dados?.classe?.nome ?? null;
        const orgao = p.dados?.orgaoJulgador?.nome ?? null;
        const recente = um.data ? agora - new Date(um.data).getTime() <= TRINTA_DIAS : false;
        const status = p.snapshot?.status ?? "pendente";
        // "Não lido" é sempre calculado dos dados vivos (etiqueta some assim que
        // o backend confirma). O que congela é só a **ordem** da lista.
        const naoLido = calcularNaoLido(p);
        const ultVisita = ultimaVisita(p.observacoes);
        return {
          ...p,
          _ultimaData: um.data,
          _ultimoNome: um.nome,
          _classe: classe,
          _orgao: orgao,
          _recente: recente,
          _naoLido: naoLido,
          _status: status,
          _ultimaVisita: ultVisita,
        };
      })
      .sort((a, b) => {
        // Se há ordem congelada (card expandido), usa ela
        if (ordemCongelada) {
          const oa = ordemCongelada.get(a.id) ?? Number.MAX_SAFE_INTEGER;
          const ob = ordemCongelada.get(b.id) ?? Number.MAX_SAFE_INTEGER;
          if (oa !== ob) return oa - ob;
        }
        if (ordenacao === "alfabetica") {
          const nomeA = a.apelido?.trim() || "";
          const nomeB = b.apelido?.trim() || "";
          if (!!nomeA !== !!nomeB) return nomeA ? -1 : 1;
          return alfabeto.compare(nomeA, nomeB) || alfabeto.compare(a.numero, b.numero);
        }
        // Ordem natural: não lidos primeiro, depois por data desc
        if (a._naoLido !== b._naoLido) return a._naoLido ? -1 : 1;
        const ta = a._ultimaData ? new Date(a._ultimaData).getTime() : 0;
        const tb = b._ultimaData ? new Date(b._ultimaData).getTime() : 0;
        return tb - ta;
      });
  }, [processos, ordemCongelada, ordenacao]);

  // Total de não lidos (pra chip no filtro)
  const totalNaoLidos = useMemo(
    () => enriquecidos.filter((p) => p._naoLido).length,
    [enriquecidos],
  );

  // Remove acentos e caixa para busca. Ex.: 'Teresópolis' e 'TERESOPOLIS'
  // viram ambos 'teresopolis', então a busca acha os dois casos.
  const normalizar = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    return enriquecidos.filter((p) => {
      if (filtroTribunal !== "Todos" && p.tribunal !== filtroTribunal) return false;
      if (soRecentes && !p._recente) return false;
      if (soNaoLidos && !p._naoLido) return false;
      if (q) {
        const alvo = normalizar(
          [
            p.apelido ?? "",
            p.numero,
            formatarCNJ(p.numero),
            p._classe ?? "",
            p._orgao ?? "",
          ].join(" ")
        );
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [enriquecidos, busca, filtroTribunal, soRecentes, soNaoLidos]);

  // Guard pra evitar PATCHes duplicados (React re-render, clique duplo)
  const marcandoLidoRef = useRef<Set<number>>(new Set());

  // Marca processo como lido no backend + invalida query pra etiqueta sumir.
  // A ordem é congelada externamente por handleToggle antes de chamar.
  async function marcarComoLido(id: number) {
    if (marcandoLidoRef.current.has(id)) return;
    marcandoLidoRef.current.add(id);
    try {
      await apiRequest("PATCH", `/api/processos/${id}/visto`, {});
      queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
    } catch {
      // silencioso
    } finally {
      marcandoLidoRef.current.delete(id);
    }
  }

  // Marca processo como não lido (botão explícito no card expandido)
  async function marcarComoNaoLido(id: number) {
    try {
      await apiRequest("PATCH", `/api/processos/${id}/visto`, { vistoAte: null });
      queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
      toast({ title: "Marcado como não lido" });
    } catch (e: any) {
      toast({ title: "Falha ao marcar", description: e?.message, variant: "destructive" });
    }
  }

  // Toggle expandir/recolher com congelamento de ordem.
  // Ao expandir: congela a ordem atual (snapshot dos IDs em posição)
  // Ao recolher: descongela (lista reordena naturalmente)
  function handleToggleExpandido(id: number) {
    if (expandido === id) {
      // Recolhendo: libera a ordem
      setExpandido(null);
      setOrdemCongelada(null);
    } else {
      // Expandindo: congela a ordem atual antes de tudo
      const ordem = new Map<number, number>();
      filtrados.forEach((p, idx) => ordem.set(p.id, idx));
      setOrdemCongelada(ordem);
      setExpandido(id);
    }
  }

  const semProcessos = !isLoading && !erroProcessos && processos.length === 0;

  return (
    <div className="text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <BrandMark size={36} />
            <div className="leading-tight">
              <h1 className="text-base font-bold tracking-tight text-foreground">
                Painel de Andamentos
              </h1>
              <p className="text-xs text-muted-foreground hidden sm:block">
                Acompanhamento processual · TJRJ, TRF2, TRT1, TJSP e TJRS
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && <Button asChild size="sm" variant="secondary" data-testid="minha-area">
              <a href="#/minha-area"><ShieldCheck className="h-4 w-4" /> Minha área</a>
            </Button>}
            <LogoutButton />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              aria-label="Alternar tema"
              data-testid="button-tema"
              className="rounded-full"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        <div className="mx-auto max-w-[1280px] px-2 sm:px-4 mt-2">
          <Tabs className="min-w-0 w-full" value={aba} onValueChange={(v) => setAba(v as any)}>
            <TabsList className="nav-tabs h-auto justify-start rounded-none bg-transparent p-0">
              <TabsTrigger className="nav-tab" value="painel" data-testid="tab-painel">
                <LayoutDashboard className="h-4 w-4" /> Painel de andamentos
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="processos" data-testid="tab-processos">
                <Briefcase className="h-4 w-4" /> Meus processos
                {processos.length > 0 && (
                  <span className="nav-tab-count">{processos.length}</span>
                )}
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="publicacoes" data-testid="tab-publicacoes">
                <Newspaper className="h-4 w-4" /> Publicações
                <BadgeNaoLidas />
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="logs" data-testid="tab-logs">
                <History className="h-4 w-4" /> Histórico DJEN
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="calendario">
                <CalendarDays className="h-4 w-4" /> Calendário e suspensões
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="relatorios">
                <BarChart3 className="h-4 w-4" /> Relatórios
              </TabsTrigger>
              <TabsTrigger className="nav-tab" value="contatos">
                <Users className="h-4 w-4" /> Contatos
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger className="nav-tab" value="usuarios">
                  <UserCog className="h-4 w-4" /> Usuários
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 sm:px-6 py-6">
        {isAdmin && aba!=="usuarios" && <AvisoCuradorias ver={()=>setAba("usuarios")} />}
        {/* Barra de ações */}
        <div className={["contatos","usuarios"].includes(aba) ? "hidden" : "mb-5 flex flex-wrap items-center justify-between gap-3"}>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="radiogroup"
              aria-label="Quais processos atualizar"
              className="segmented"
            >
              {([
                ["todos", "Todos", null, "Atualiza todos os processos", "checkbox-todos"],
                ["pendentes", "Pendentes", totalPendentes, "Atualiza apenas processos com erro, não encontrado ou sem consulta", "checkbox-so-pendentes"],
                ["2ograu", "2º grau", total2oGrau, "Reverifica se os processos em 2º grau ganharam cobertura no Datajud", "checkbox-so-2ograu"],
              ] as const).map(([modo, rotulo, qtd, dica, testid]) => (
                <button
                  key={modo}
                  type="button"
                  role="radio"
                  aria-checked={modoAtualizar === modo}
                  data-state={modoAtualizar === modo ? "on" : "off"}
                  title={dica}
                  disabled={atualizando || lotes.pendente}
                  onClick={() => setModoAtualizar(modo)}
                  data-testid={testid}
                  className="segmented-item"
                >
                  {rotulo}
                  {qtd ? <span className="segmented-count">{qtd}</span> : null}
                </button>
              ))}
            </div>
            <Button
              onClick={handleAtualizar}
              disabled={
                atualizando || atualizandoIds.size>0 ||
                (!lotes.pendente && (processos.length === 0 ||
                (soPendentes && totalPendentes === 0) ||
                (so2oGrau && total2oGrau === 0)))
              }
              data-testid="button-atualizar"
            >
              <RefreshCw className={`h-4 w-4 ${atualizando ? "animate-spin" : ""}`} />
              {lotes.pendente ? "Retomar atualização" : soPendentes
                ? "Atualizar pendentes"
                : so2oGrau
                  ? "Reverificar 2º grau"
                  : "Atualizar andamentos"}
            </Button>
            {atualizando&&<Button variant="outline" onClick={lotes.pausar}>Pausar após este lote</Button>}
            {!atualizando&&lotes.pendente&&<Button variant="outline" onClick={lotes.encerrar}>Encerrar acompanhamento</Button>}
            {!atualizando&&!atualizandoIds.size&&!lotes.pendente&&!!lotes.plano?.falhas.length&&<Button variant="outline" onClick={()=>lotes.executar(lotes.plano!.falhas,"falhas")}>Reconsultar erros ({lotes.plano.falhas.length})</Button>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setBulkOpen(true)}
              data-testid="button-adicionar-lote"
            >
              <ClipboardPaste className="h-4 w-4" /> Adicionar em lote
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setEditando(null);
                setAddOpen(true);
              }}
              data-testid="button-adicionar"
            >
              <Plus className="h-4 w-4" /> Adicionar processo
            </Button>
          </div>
        </div>
        {lotes.plano&&<div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-sm" role="status" aria-live="polite">
          <p>{atualizando?"Atualizando em lotes de até 3 processos":lotes.pendente?"Atualização pausada — retome neste navegador":lotes.plano.erro?"Consulta encerrada com falhas — confira os erros":"Consulta encerrada"} · {resumoLotes(lotes.plano)}</p>
          <p className="text-muted-foreground">Seleção fixada no início ({lotes.plano.modo}). Mantenha a página aberta durante a consulta. Os resultados de cada lote são gravados; pausar ou encerrar não os apaga.</p>
        </div>}
        {(lotes.aviso||avisoIndividual)&&<div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <span>{lotes.aviso||avisoIndividual}</span>
          <Button variant="outline" size="sm" onClick={()=>{if(avisoIndividual)pararIndividual.current=true;else lotes.pausar();}}>Cancelar espera</Button>
        </div>}
        {lotes.erro&&<p className="mb-4 text-sm text-destructive" role="alert">{lotes.erro}</p>}

        {aba==="painel" && !erroProcessos && !isLoading && processos.length>0 &&
          <VerificacaoAndamentos processos={processos}
            bloqueado={atualizando || atualizandoIds.size>0 || recarregandoProcessos}
            pendente={lotes.pendente}
            consultar={(ids,modo)=>lotes.executar(ids,modo)}
            recarregar={()=>void recarregarProcessos()}/>}
        <div hidden={aba !== "logs"}><HistoricoDjen /></div>

        {/* Aba "Publicações" — substitui a tabela toda */}
        {aba === "usuarios" && isAdmin ? <Usuarios /> : aba === "contatos" ? <Contatos /> : aba === "relatorios" ? <RelatoriosEscritorios /> : aba === "calendario" ? <CalendarioSuspensoes /> : aba === "logs" ? null : aba === "publicacoes" ? (
          <CardPublicacoes />
        ) : semProcessos ? (
          <EmptyState onAdd={() => setAddOpen(true)} onBulk={() => setBulkOpen(true)} />
        ) : (
          <>
            {/* Filtros */}
            <div className="mb-4 rounded-xl border bg-card shadow-sm">
              <div className="flex flex-col gap-2.5 p-2.5 lg:flex-row lg:items-center">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por apelido, número, classe ou órgão"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    className="pl-9 h-9 border-transparent bg-muted/60 shadow-none focus-visible:bg-card"
                    data-testid="input-busca"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="segmented" role="group" aria-label="Filtrar por tribunal">
                    {(["Todos", "TJRJ", "TRF2", "TRT1", "TJSP", "TJRS"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setFiltroTribunal(t)}
                        aria-pressed={filtroTribunal === t}
                        data-state={filtroTribunal === t ? "on" : "off"}
                        data-testid={`filtro-tribunal-${t}`}
                        className="segmented-item"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <label className="relative flex items-center">
                    <span className="sr-only">Ordenar por</span>
                    <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <select
                      className="h-9 appearance-none rounded-lg border bg-card pl-8 pr-8 text-sm font-medium shadow-xs focus:outline-none focus:ring-2 focus:ring-ring/40"
                      value={ordenacao}
                      onChange={e => {
                        setOrdenacao(e.target.value === "alfabetica" ? "alfabetica" : "andamentos");
                        setOrdemCongelada(null);
                      }}
                    >
                      <option value="andamentos">Não lidos primeiro</option>
                      <option value="alfabetica">Ordem alfabética (A–Z)</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2 rounded-b-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={soNaoLidos}
                    data-state={soNaoLidos ? "on" : "off"}
                    onClick={() => setSoNaoLidos(!soNaoLidos)}
                    data-testid="switch-nao-lidos"
                  >
                    <span className="chip-dot" /> Só não lidos
                    {totalNaoLidos > 0 && <span className="chip-count">{totalNaoLidos}</span>}
                  </button>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={soRecentes}
                    data-state={soRecentes ? "on" : "off"}
                    onClick={() => setSoRecentes(!soRecentes)}
                    data-testid="switch-recentes"
                  >
                    <Clock className="h-3.5 w-3.5" /> Movimentação nos últimos 30 dias
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-2 flex-wrap" data-testid="text-contagem">
                    <span className="tabular-nums">
                      <strong className="font-semibold text-foreground">{filtrados.length}</strong> de {processos.length} processo(s)
                    </span>
                    {(() => {
                      const total2oGrau = enriquecidos.filter((p) => p._status === "2o_grau").length;
                      if (total2oGrau === 0) return null;
                      return (
                        <span
                          className="inline-flex items-center rounded-full border border-blue-400/40 bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-blue-700 dark:text-blue-300"
                          title="Processos de 2º grau do TJRJ — acompanhamento manual pelo portal"
                          data-testid="badge-total-2grau"
                        >
                          {total2oGrau} de 2º grau · manual
                        </span>
                      );
                    })()}
                  </span>
                  {atualizando ? (
                    <span className="text-primary font-medium" data-testid="text-progresso">
                      {progresso}
                    </span>
                  ) : (
                    ultimaAtualizacao && (
                      <span className="flex items-center gap-1" data-testid="text-ultima-atualizacao">
                        <RefreshCw className="h-3 w-3" />
                        Consulta {tempoRelativo(ultimaAtualizacao)}{lotes.plano?.erro ? " · com falhas" : ""}
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>

            {erroProcessos && <div role="alert" className="rounded-lg border border-destructive p-4 mb-3 space-y-2"><p className="text-sm">{erroProcessos.message}</p><Button variant="outline" disabled={recarregandoProcessos} onClick={()=>void recarregarProcessos()}>{recarregandoProcessos?'Carregando…':'Tentar carregar processos novamente'}</Button></div>}
            {/* Tabela */}
            {isLoading ? (
              <TabelaSkeleton />
            ) : erroProcessos && processos.length === 0 ? null : filtrados.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card/60 p-12 text-center text-sm text-muted-foreground">
                <Search className="mx-auto mb-3 h-6 w-6 opacity-60" />
                Nenhum processo corresponde aos filtros.
              </div>
            ) : (
              <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm">
                {/* Cabeçalho da tabela (desktop) */}
                <div className="hidden lg:grid grid-cols-[minmax(0,2.5fr)_88px_minmax(0,1.6fr)_minmax(0,2fr)_128px_40px] gap-3 px-4 py-3 border-b border-border bg-muted/50 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <span>Processo</span>
                  <span>Tribunal</span>
                  <span>Classe</span>
                  <span>Última movimentação</span>
                  <span>Data</span>
                  <span></span>
                </div>
                <ul className="divide-y divide-border" role="list">
                  {filtrados.map((p) => (
                    <LinhaProcesso
                      key={p.id}
                      p={p}
                      aba={aba==='painel'?'painel':'processos'}
                      expandido={expandido === p.id}
                      onToggle={() => handleToggleExpandido(p.id)}
                      onEdit={() => {
                        setEditando(p);
                        setAddOpen(true);
                      }}
                      onDelete={() => setConfirmarDelete(p)}
                      onAtualizarEste={() =>
                        handleAtualizarEste(p.id, p.apelido || formatarCNJ(p.numero))
                      }
                      onMarcarLido={() => marcarComoLido(p.id)}
                      onMarcarNaoLido={() => marcarComoNaoLido(p.id)}
                      onAnotarVisita={() => anotarVisita(p.id, p.observacoes)}
                      toast={toast}
                      atualizandoEste={atualizandoIds.has(p.id)}
                    />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </main>

      <ProcessoDialog open={addOpen} onOpenChange={setAddOpen} processo={editando} />
      <BulkAddDialog open={bulkOpen} onOpenChange={setBulkOpen} />

      <AlertDialog open={!!confirmarDelete} onOpenChange={(v) => !v && setConfirmarDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover processo?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmarDelete?.apelido || formatarCNJ(confirmarDelete?.numero ?? "")} será removido
              do painel. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-delete-cancelar">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              data-testid="button-delete-confirmar"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LinhaProcesso({
  p,
  aba,
  expandido,
  onToggle,
  onEdit,
  onDelete,
  onAtualizarEste,
  onMarcarLido,
  onMarcarNaoLido,
  onAnotarVisita,
  atualizandoEste,
  toast,
}: {
  p: any;
  aba: "painel" | "processos";
  expandido: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAtualizarEste: () => void;
  onMarcarLido: () => void;
  onMarcarNaoLido: () => void;
  onAnotarVisita: () => void;
  atualizandoEste: boolean;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const titulo = p.apelido || formatarCNJ(p.numero);
  const naoEncontrado = p._status === "nao_encontrado";
  const erro = p._status === "erro";
  const segundoGrau = p._status === "2o_grau";

  return (
    <li
      className={`relative text-sm transition-colors ${expandido ? "bg-muted/30" : ""} ${
        p._naoLido && !naoEncontrado && !erro && !segundoGrau
          ? "before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px] before:bg-primary"
          : ""
      }`}
      data-testid={`row-processo-${p.id}`}
    >
      <div
        className="grid grid-cols-1 lg:grid-cols-[minmax(0,2.5fr)_88px_minmax(0,1.6fr)_minmax(0,2fr)_128px_40px] gap-x-3 gap-y-1 px-4 py-3.5 hover:bg-muted/50 transition-colors cursor-pointer items-center"
        onClick={() => {
          // Ao expandir um processo não lido, marca como lido automaticamente
          if (!expandido && p._naoLido) {
            onMarcarLido();
          }
          onToggle();
        }}
      >
        {/* Processo */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expandido ? "rotate-90" : ""}`}
            />
            <span className={`text-foreground truncate ${p._naoLido ? "font-semibold" : "font-medium"}`}>{titulo}</span>
            {p._naoLido && !naoEncontrado && !erro && !segundoGrau && (
              <Badge className="bg-primary text-primary-foreground shrink-0 rounded-full" data-testid={`badge-nao-lido-${p.id}`}>
                Não lido
              </Badge>
            )}
            {p._recente && !p._naoLido && !naoEncontrado && !erro && !segundoGrau && (
              <Badge
                variant="outline"
                className="text-blue-700 dark:text-blue-300 border-blue-400/50 bg-blue-50 dark:bg-blue-950/30 shrink-0"
                data-testid={`badge-recente-${p.id}`}
                title="Movimentação processual nos últimos 30 dias"
              >
                Recente
              </Badge>
            )}
            {segundoGrau && (
              <Badge
                variant="outline"
                className="text-blue-700 dark:text-blue-300 border-blue-400/50 bg-blue-50 dark:bg-blue-950/40 shrink-0"
                data-testid={`badge-2grau-${p.id}`}
              >
                2º grau · manual
              </Badge>
            )}
            {naoEncontrado && (
              <Badge variant="outline" className="text-destructive border-destructive/40 shrink-0">
                Não encontrado
              </Badge>
            )}
            {erro && (
              <Badge variant="outline" className="text-destructive border-destructive/40 shrink-0">
                Erro
              </Badge>
            )}
            {p._ultimaVisita && (
              <Badge
                variant="outline"
                className="text-amber-800 dark:text-amber-200 border-amber-400/60 bg-amber-100 dark:bg-amber-950/40 shrink-0"
                data-testid={`badge-visitado-${p.id}`}
                title={`Última visita anotada: ${p._ultimaVisita.texto}`}
              >
                👁 {p._ultimaVisita.texto.match(REGEX_VISITA)?.[0]?.replace(/\[|\]/g, "").replace(" Visitado", "") ?? "Visitado"}
              </Badge>
            )}
          </div>
          {p.apelido && (
            <span className="ml-6 font-mono text-xs text-muted-foreground block truncate">
              {formatarCNJ(p.numero)}
            </span>
          )}
        </div>

        {/* Tribunal */}
        <div className="ml-6 lg:ml-0">
          <Badge variant="secondary" className="rounded-md font-semibold tracking-wide">{p.tribunal}</Badge>
        </div>

        {/* Classe */}
        <span className="ml-6 lg:ml-0 text-muted-foreground truncate">
          {p._classe || <span className="text-muted-foreground/60">—</span>}
        </span>

        {/* Última movimentação */}
        <span className="ml-6 lg:ml-0 text-foreground truncate">
          {segundoGrau ? (
            <span className="text-muted-foreground italic">Consultar diretamente no portal do TJRJ</span>
          ) : (
            p._ultimoNome || <span className="text-muted-foreground/60">Sem dados — atualize</span>
          )}
        </span>

        {/* Data */}
        <span className="ml-6 lg:ml-0 font-mono text-xs text-muted-foreground tabular-nums">
          {p._ultimaData ? formatarData(p._ultimaData) : "—"}
        </span>

        {/* Ações */}
        <div className="ml-6 lg:ml-0 flex justify-end">
          <span className="hidden lg:inline-flex gap-1">
            {!segundoGrau && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={(e) => {
                  e.stopPropagation();
                  onAtualizarEste();
                }}
                disabled={atualizandoEste}
                aria-label="Atualizar este processo"
                title="Atualizar este processo"
                data-testid={`button-atualizar-${p.id}`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${atualizandoEste ? "animate-spin" : ""}`} />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={async (e) => {
                e.stopPropagation();
                const cnj = formatarCNJ(p.numero);
                try {
                  await navigator.clipboard.writeText(cnj);
                  toast({ title: "Número copiado", description: cnj });
                } catch {
                  toast({
                    title: "Não consegui copiar",
                    description: cnj,
                    variant: "destructive",
                  });
                }
              }}
              aria-label="Copiar número CNJ"
              title="Copiar número CNJ"
              data-testid={`button-copiar-inline-${p.id}`}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              aria-label="Editar"
              data-testid={`button-editar-${p.id}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </span>
        </div>
      </div>

      {/* Expandido */}
      {expandido && (
        <div className="px-4 pb-5 pt-1 bg-muted/30 border-t border-border" data-testid={`detalhe-${p.id}`}>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3 mb-4 ml-6 mt-3 rounded-xl border bg-card p-4 text-sm shadow-xs">
            <InfoItem label="Número CNJ" value={formatarCNJ(p.numero)} mono />
            <InfoItem label="Órgão julgador" value={p._orgao || "—"} />
            <InfoItem label="Classe" value={p._classe || "—"} />
            <InfoItem label="Formato" value={p.dados?.formato?.nome || "—"} />
            <InfoItem
              label="Ajuizamento"
              value={
                p.dados?.dataAjuizamento
                  ? formatarData(
                      `${p.dados.dataAjuizamento.slice(0, 4)}-${p.dados.dataAjuizamento.slice(4, 6)}-${p.dados.dataAjuizamento.slice(6, 8)}`
                    )
                  : "—"
              }
            />
            <InfoItem label="Grau" value={p.dados?.grau || "—"} />
          </div>

          {p.observacoes && (
            <div className="mb-4 pl-6 text-sm">
              <span className="text-xs uppercase tracking-wide text-muted-foreground">Observações</span>
              <div className="mt-0.5 text-foreground space-y-0.5">
                {p.observacoes.split(/\r?\n/).map((linha: string, i: number) => {
                  const isVisita = REGEX_VISITA.test(linha);
                  return (
                    <p
                      key={i}
                      className={
                        isVisita
                          ? "bg-amber-100 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 px-2 py-0.5 rounded font-medium"
                          : ""
                      }
                    >
                      {linha || "\u00a0"}
                    </p>
                  );
                })}
              </div>
            </div>
          )}

          {erro && p.snapshot?.erro && (
            <p className="mb-4 pl-6 text-sm text-destructive">Erro na consulta: {p.snapshot.erro}</p>
          )}

          {segundoGrau && (
            <div className="mb-4 pl-6 text-sm">
              <div className="rounded-md border border-blue-400/40 bg-blue-50 dark:bg-blue-950/30 p-3 text-blue-900 dark:text-blue-200">
                <p className="font-medium mb-1">Processo de 2º grau do TJRJ</p>
                <p className="text-xs leading-relaxed">
                  O TJRJ não disponibiliza processos de 2º grau na base pública do Datajud (CNJ). Este processo
                  precisa ser acompanhado manualmente pelo portal do tribunal. O painel não tentará mais
                  consultá-lo automaticamente.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pl-6 mb-4">
            <Button
              variant="outline"
              size="sm"
              data-testid={`button-copiar-${p.id}`}
              onClick={async () => {
                const cnj = formatarCNJ(p.numero);
                try {
                  await navigator.clipboard.writeText(cnj);
                  toast({
                    title: "Número copiado",
                    description: cnj,
                  });
                } catch {
                  toast({
                    title: "Não consegui copiar",
                    description: cnj,
                    variant: "destructive",
                  });
                }
              }}
              title="Copiar o número CNJ formatado"
            >
              <Copy className="h-3.5 w-3.5 mr-1.5" /> Copiar número
            </Button>
            {(() => {
              // Helper compartilhado: copia CNJ pro clipboard e abre URL em nova aba
              const abrirPortal = async (url: string) => {
                const numero = normalizarNumero(p.numero);
                if (p.tribunal === "TJRJ" && /^\d{13}819\d{4}$/.test(numero)) {
                  const aviso = new CustomEvent("prazzo:abrir-processo-tjrj", {
                    detail: numero,
                    cancelable: true,
                  });
                  if (!window.dispatchEvent(aviso)) return;
                }

                const cnj = formatarCNJ(p.numero);
                try {
                  await navigator.clipboard.writeText(cnj);
                  toast({
                    title: "Número copiado",
                    description: `${cnj} · cole no portal após carregar`,
                  });
                } catch {
                  // Se clipboard falhar (contexto não-seguro), só abre
                }
                window.open(url, "_blank", "noopener,noreferrer");
              };

              // TRT1, TJRS e TJSP: dois botões (1º e 2º grau) porque esses portais têm
              // endereços distintos por instância. Os demais mantêm botão único.
              if (p.tribunal === "TRT1" || p.tribunal === "TJRS" || p.tribunal === "TJSP") {
                const label = p.tribunal === "TRT1" ? "PJe" : "e-Proc";
                return (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid={`button-portal-1g-${p.id}`}
                      onClick={() => abrirPortal(urlPortal(p.tribunal, p.numero, "1g"))}
                    >
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> {label} 1º grau
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid={`button-portal-2g-${p.id}`}
                      onClick={() => abrirPortal(urlPortal(p.tribunal, p.numero, "2g"))}
                    >
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> {label} 2º grau
                    </Button>
                  </>
                );
              }

              return (
                <Button
                  variant={segundoGrau ? "default" : "outline"}
                  size="sm"
                  data-testid={`button-portal-${p.id}`}
                  onClick={() => abrirPortal(urlPortal(p.tribunal, p.numero))}
                >
                  <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Abrir no portal
                </Button>
              );
            })()}
            {p.tribunal === "TJRJ" && /^\d{13}819\d{4}$/.test(normalizarNumero(p.numero)) && (
              <Button
                variant="outline"
                size="sm"
                data-testid={`button-baixar-autos-${p.id}`}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("prazzo:baixar-autos-tjrj", {
                    detail: normalizarNumero(p.numero),
                  }));
                  toast({
                    title: "Download solicitado",
                    description: "Se o Portal não abrir, confira se a extensão do PRAZZO está ativa neste Chrome.",
                  });
                }}
              >
                <Download className="h-3.5 w-3.5 mr-1.5" /> Baixar autos
              </Button>
            )}
            {!segundoGrau && (
              <Button
                variant="outline"
                size="sm"
                onClick={onAtualizarEste}
                disabled={atualizandoEste}
                data-testid={`button-atualizar-exp-${p.id}`}
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${atualizandoEste ? "animate-spin" : ""}`} />{" "}
                {atualizandoEste ? "Atualizando..." : "Atualizar este"}
              </Button>
            )}
            {!segundoGrau && !p._naoLido && p._ultimaData && (
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onMarcarNaoLido}
                  data-testid={`button-marcar-nao-lido-${p.id}`}
                  title="Voltar este processo para a fila de não lidos"
                >
                  <Mail className="h-3.5 w-3.5 mr-1.5" /> Marcar como não lido
                </Button>
                {p.vistoClicadoEm && (
                  <span
                    className="text-xs text-muted-foreground"
                    title="Data em que você marcou como visto"
                    data-testid={`text-visto-em-${p.id}`}
                  >
                    Visto em {formatarDataHora(p.vistoClicadoEm)}
                  </span>
                )}
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={onAnotarVisita}
              data-testid={`button-anotar-visita-${p.id}`}
              title="Registrar que você examinou o processo agora (insere uma linha nas observações)"
            >
              👁 Anotar visita agora
            </Button>
            <Button variant="ghost" size="sm" onClick={onEdit} data-testid={`button-editar-exp-${p.id}`}>
              <Pencil className="h-3.5 w-3.5 mr-1.5" /> Editar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onDelete}
              className="text-destructive hover:text-destructive"
              data-testid={`button-excluir-${p.id}`}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Remover
            </Button>
          </div>

          <div className="pl-6">
            <h4 className="text-xs uppercase tracking-wide text-muted-foreground mb-3">
              Linha do tempo de movimentações
            </h4>
            <Timeline movimentos={p.dados?.movimentos ?? []} />
          </div>
        </div>
      )}
    </li>
  );
}

function InfoItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <p className={`mt-0.5 text-foreground ${mono ? "font-mono text-sm" : "font-medium"}`}>{value}</p>
    </div>
  );
}

function EmptyState({ onAdd, onBulk }: { onAdd: () => void; onBulk: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/70 py-20 px-6 text-center shadow-sm" data-testid="empty-state">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-primary ring-8 ring-accent/40">
        <Inbox className="h-7 w-7" />
      </div>
      <h2 className="text-lg font-bold text-foreground">Nenhum processo cadastrado</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
        Cadastre seu primeiro processo ou cole a lista da sua planilha de controle. Depois clique em
        “Atualizar andamentos” para consultar o Datajud do CNJ.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Button onClick={onBulk} data-testid="button-empty-lote">
          <ClipboardPaste className="h-4 w-4 mr-1.5" /> Colar lista da planilha
        </Button>
        <Button variant="outline" onClick={onAdd} data-testid="button-empty-add">
          <Plus className="h-4 w-4 mr-1.5" /> Adicionar um processo
        </Button>
      </div>
    </div>
  );
}

function TabelaSkeleton() {
  return (
    <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm" data-testid="skeleton">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5 border-b border-border last:border-0">
          <Skeleton className="h-4 w-4 rounded-full" />
          <Skeleton className="h-4 flex-1 max-w-[240px]" />
          <Skeleton className="h-5 w-14 rounded-full" />
          <Skeleton className="h-4 w-28 hidden lg:block" />
          <Skeleton className="h-4 w-40 hidden lg:block" />
          <Skeleton className="h-4 w-20 ml-auto" />
        </div>
      ))}
    </div>
  );
}

// Badge do contador de publicações não lidas, mostrado dentro da aba "Publicações".
function BadgeNaoLidas() {
  const { data } = useQuery<{ naoLidas: number }>({
    queryKey: ["/api/publicacoes/nao-lidas-count"],
    refetchInterval: 60_000,
  });
  const n = data?.naoLidas ?? 0;
  if (n === 0) return null;
  return (
    <span
      className="rounded-full bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 leading-none tabular-nums shadow-sm"
      data-testid="tab-badge-nao-lidas"
    >
      {n}
    </span>
  );
}
