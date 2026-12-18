import {separarAnotacao,comporAnotacao,anotacaoParaWhatsApp,type CamposAnotacao} from "@shared/anotacao-campos";
import {AjustarPrazoManual} from "./AjustarPrazoManual";
import {fimEfetivo,dataPrazoManual} from "@shared/prazo-manual";
import { alertasPrazo, montarCalendario, type RegraCalendario } from "@shared/calendario";
import { calcularDatasPrazo, calcularFimPrazo, formatarBR, diaSemanaBR } from "@shared/prazos";
import { feriadosParaTribunal } from "@/lib/calendario-forense";
import { EnviarWhatsApp } from "./EnviarWhatsApp";
import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useInfiniteQuery, useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  CheckCheck,
  Inbox,
  Copy,
  MessageSquare,
  FileText,
  Loader2,
  Check,
  X,
  Pencil,
  Search,
} from "lucide-react";
import { formatarCNJ, inferirTribunal, urlPortal } from "@/lib/cnj";
import type { PublicacaoComProcesso } from "@shared/schema";

type Filtro = "todas" | "nao_lidas";

// ============================================================
// Input compacto de prazo (dias + toggle úteis/corridos + data fim)
// ============================================================
interface InputPrazoProps {
  pub: PublicacaoComProcesso;
  inicio: Date;
  feriados: Set<string>;
  suspensoes: Set<string>;
  onSalvar: (dias: number | null, tipo: "uteis" | "corridos" | null) => void;
}

function InputPrazo({ pub, inicio, feriados, suspensoes, onSalvar }: InputPrazoProps) {
  const [dias, setDias] = useState<string>(pub.prazoDias?.toString() ?? "");
  const [tipo, setTipo] = useState<"uteis" | "corridos">(pub.prazoTipo ?? "uteis");
  const timerRef = useRef<number | null>(null);

  // Sincroniza quando a pub muda (refetch)
  useEffect(() => {
    setDias(pub.prazoDias?.toString() ?? "");
    setTipo(pub.prazoTipo ?? "uteis");
  }, [pub.id, pub.prazoDias, pub.prazoTipo]);

  const diasNum = dias === "" ? null : parseInt(dias, 10);
  const diasValido = diasNum !== null && !Number.isNaN(diasNum) && diasNum > 0 && diasNum <= 365;

  const automatico = useMemo(() => {
    if (!diasValido || diasNum === null) return null;
    return calcularFimPrazo(inicio, diasNum, tipo, feriados, suspensoes);
  }, [diasValido, diasNum, inicio, tipo, feriados, suspensoes]);

  const fim = fimEfetivo(pub.prazoManual, automatico);

  const alerta = alertasPrazo(pub.processoNumero,pub.siglaTribunal,inicio,automatico);
  // Debounce de 600ms pra salvar
  const salvarComDebounce = (novoDias: string, novoTipo: "uteis" | "corridos") => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const n = novoDias === "" ? null : parseInt(novoDias, 10);
      if (n === null) {
        onSalvar(null, null); // limpa
      } else if (!Number.isNaN(n) && n > 0 && n <= 365) {
        onSalvar(n, novoTipo);
      }
    }, 600);
  };

  return (
    <span
      className="inline-flex flex-wrap items-center gap-1.5"
      onClick={(e) => e.stopPropagation()}
      data-testid={`prazo-input-${pub.id}`}
    >
      <span className="text-muted-foreground">·</span>
      <input
        type="number"
        min={1}
        max={365}
        step={1}
        value={dias}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9]/g, "");
          setDias(v);
          salvarComDebounce(v, tipo);
        }}
        placeholder="dias"
        className="w-14 h-6 rounded border border-border bg-background px-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-primary [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        data-testid={`input-prazo-dias-${pub.id}`}
      />
      <button
        type="button"
        onClick={() => {
          const novo = tipo === "uteis" ? "corridos" : "uteis";
          setTipo(novo);
          if (diasValido) salvarComDebounce(dias, novo);
        }}
        className="h-6 rounded border border-border bg-muted/50 px-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground hover:bg-muted transition-colors"
        title={tipo === "uteis" ? "Dias úteis (clique pra mudar)" : "Dias corridos (clique pra mudar)"}
        data-testid={`toggle-prazo-tipo-${pub.id}`}
      >
        {tipo === "uteis" ? "úteis" : "corridos"}
      </button>
      {fim && (
        <span
          className="font-medium text-primary"
          title={`${pub.prazoManual ? "Data ajustada manualmente. " : ""}Termina ${diaSemanaBR(fim)} em ${formatarBR(fim)}${
            tipo === "corridos" ? " (prorrogado pra dia útil se necessário)" : ""
          }`}
          data-testid={`prazo-fim-${pub.id}`}
        >
          → termina {formatarBR(fim)} ({diaSemanaBR(fim)}) {pub.prazoManual && "· ajuste manual"}
        </span>
      )}
      {alerta && <span className="text-amber-800 dark:text-amber-300">{alerta}</span>}
      {pub.prazoManual && automatico && fim && automatico.getTime()!==fim.getTime() &&
        <span className="text-amber-800 dark:text-amber-300">Conferir ajuste · cálculo automático em {formatarBR(automatico)}</span>}
      <AjustarPrazoManual pub={pub} automatico={automatico}/>
    </span>
  );
}

// ============================================================
// Bloco de anotação (textarea persistente + botão copiar)
// ============================================================
interface AnotacaoBlocoProps {
  pub: PublicacaoComProcesso;
  feriados: Set<string>;
  calendarioDisponivel: boolean;
  suspensoes: Set<string>;
  onSalvar: (id: number, anotacao: string) => void;
  onToast: (t: { title: string; description?: string; variant?: "destructive" }) => void;
}

function AnotacaoBloco({ pub, feriados, suspensoes, calendarioDisponivel, onSalvar, onToast }: AnotacaoBlocoProps) {
  const [valor, setValor] = useState(pub.anotacao ?? "");
  const [campos, setCampos] = useState(()=>separarAnotacao(pub.anotacao ?? ""));
  const [salvando, setSalvando] = useState<"idle" | "pendente" | "salvo">("idle");
  const timerRef = useRef<number | null>(null);
  const ultimaEdicaoRef = useRef({id:pub.id,valor:pub.anotacao ?? ""});

  // Se a publicação mudar (por ex. refetch da lista), sincroniza.
  useEffect(() => {
    if (ultimaEdicaoRef.current.id===pub.id && ultimaEdicaoRef.current.valor===(pub.anotacao ?? "")) return;
    ultimaEdicaoRef.current={id:pub.id,valor:pub.anotacao ?? ""};
    setValor(pub.anotacao ?? "");
    setCampos(separarAnotacao(pub.anotacao ?? ""));
    setSalvando("idle");
  }, [pub.id, pub.anotacao]);

  // Salva com debounce de 800ms após parar de digitar
  const handleChange = (novo: string) => {
    ultimaEdicaoRef.current={id:pub.id,valor:novo};
    setValor(novo);
    setSalvando("pendente");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      onSalvar(pub.id, novo);
      setSalvando("salvo");
      window.setTimeout(() => setSalvando("idle"), 1500);
    }, 800);
  };

  const copiarComContexto = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!calendarioDisponivel) {
      onToast({ title: "Calendário indisponível", description: "Aguarde o carregamento dos feriados antes de copiar o aviso.", variant: "destructive" });
      return;
    }
    // Se houver debounce pendente, salva agora antes de copiar
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      onSalvar(pub.id, valor);
      setSalvando("salvo");
      window.setTimeout(() => setSalvando("idle"), 1500);
    }
    const apelido = pub.processoApelido;
    const cnj = formatarCNJ(pub.processoNumero);
    const tipoDoc = pub.tipoDocumento || "Publicação";
    const dataDisp = formatarDataPub(pub.dataDisponibilizacao);
    const datasPrazo = calcularDatasPrazo(pub.dataDisponibilizacao, feriados, suspensoes);
    const anot = (valor || "").trim();
    const textoPub = limparTexto(pub.texto);

    // Carimbo do envio: DD/MM HH:MM (24h) — momento em que apertou Copiar
    const agora = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const carimbo = `${pad(agora.getDate())}/${pad(agora.getMonth() + 1)} ${pad(
      agora.getHours()
    )}:${pad(agora.getMinutes())}`;

    // Linha do processo — negrito no apelido/CNJ
    const linhaProcesso = apelido
      ? `*${apelido} · ${cnj}*`
      : `*${cnj}*`;

    // Linha do documento processual — sem negrito, com datas do DJEN
    // Usa "disponibilizada" (fem., por Publicação implícita); se o tipo for masculino, cai bem também
    const linhaDoc = datasPrazo
      ? `${tipoDoc} · disponibilizada ${dataDisp} · publicada ${datasPrazo.publicacaoStr}`
      : `${tipoDoc} · disponibilizada ${dataDisp}`;

    // Linha do prazo — só se ele definiu
    const linhas: string[] = [];
    const grossa = "━━━━━━━━━━━━━━";
    linhas.push(grossa);
    linhas.push(`📰 *Painel · Aviso · ${carimbo}*`);
    linhas.push(grossa);
    linhas.push(linhaProcesso);
    linhas.push(linhaDoc);

    if (pub.prazoManual && dataPrazoManual(pub.prazoManual)) {
      const manual = dataPrazoManual(pub.prazoManual)!;
      linhas.push(`Prazo ajustado manualmente: termina ${formatarBR(manual)} (${diaSemanaBR(manual)})`);
    } else if (datasPrazo) {
      if (pub.prazoDias && pub.prazoTipo) {
        const fim = calcularFimPrazo(
          datasPrazo.inicio,
          pub.prazoDias,
          pub.prazoTipo,
          feriados,
          suspensoes
        );
        if (fim) {
          const fimStr = formatarBR(fim).slice(0, 5);
          const dow = diaSemanaBR(fim);
          linhas.push(
            `Prazo: ${pub.prazoDias} dias ${pub.prazoTipo} → termina ${fimStr} (${dow})`
          );
        } else {
          linhas.push(`Prazo começa: ${datasPrazo.inicioStr}`);
        }
      } else {
        linhas.push(`Prazo começa: ${datasPrazo.inicioStr}`);
      }
    }

    // Primeiro o destinatário lê o texto integral; a recomendação vem ao final.
    // Confira: texto integral da publicação em itálico (WhatsApp respeita _..._)
    if (textoPub) {
      linhas.push("");
      linhas.push("*Confira:*");
      linhas.push(`_${textoPub}_`);
    }

    if (anot) {
      linhas.push("");
      linhas.push(anotacaoParaWhatsApp(separarAnotacao(anot)));
    }

    // Link do WhatsApp removido em 16/09/2026: mesmo com token opaco, expõe
    // o domínio do backend, que estava sem autenticação. A proteção passou
    // a ser API key + rota /publica com token; o link fica disponível apenas
    // dentro do painel, para curadoria interna, e não vai mais para o cliente.
    linhas.push(grossa);

    const bloco = linhas.join("\n");
    try {
      await navigator.clipboard.writeText(bloco);
      onToast({ title: "Copiado", description: "Pronto pra colar no WhatsApp" });
    } catch {
      onToast({ title: "Não consegui copiar", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-1.5" data-testid={`bloco-anotacao-${pub.id}`}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`anotacao-${pub.id}-acao`}
          className="text-xs font-medium text-muted-foreground"
        >
          Orientações para o advogado
        </label>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <EnviarWhatsApp pub={pub} anotacao={valor} />
          <span className="text-[10px] text-muted-foreground min-w-[54px] text-right">
            {salvando === "pendente" ? "salvando…" : salvando === "salvo" ? "salvo" : ""}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={copiarComContexto}
            disabled={!calendarioDisponivel}
            data-testid={`button-copiar-anotacao-${pub.id}`}
            title="Copia um bloco pronto: Processo [Apelido] — [tipo doc · data]: [sua anotação]"
          >
            <Copy className="h-3 w-3 mr-1.5" /> Copiar pro WhatsApp
          </Button>
        </div>
      </div>
      {([
        {chave:'acao',rotulo:'Ação necessária',exemplo:'Qual providência deve ser avaliada ou realizada?'},
        {chave:'curadoria',rotulo:'Curadoria',exemplo:'Contexto e observações para o advogado responsável.'},
        {chave:'promptIa',rotulo:'Prompt para IA',exemplo:'Sugestão de pedido para o advogado usar na própria IA, com os documentos necessários.'},
      ] as const).map(c=><label key={c.chave} className="block text-xs font-medium" htmlFor={`anotacao-${pub.id}-${c.chave}`}>{c.rotulo}:
        <textarea
          id={`anotacao-${pub.id}-${c.chave}`}
          value={campos[c.chave]}
          onChange={e=>{const novos:CamposAnotacao={...campos,[c.chave]:e.target.value};setCampos(novos);handleChange(comporAnotacao(novos));}}
          onClick={e=>e.stopPropagation()}
          placeholder={c.exemplo}
          className="mt-1 w-full min-h-[64px] resize-y rounded-md border border-border bg-background px-2.5 py-1.5 text-sm font-normal text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          data-testid={`textarea-anotacao-${pub.id}-${c.chave}`}
        />
      </label>)}
      <p className="text-[10px] text-muted-foreground">Campos opcionais, salvos automaticamente. O prompt acompanha a cópia do aviso para o advogado usar na própria IA. No Twilio, ele integra o campo de curadoria e conta no limite da prévia.</p>
    </div>
  );
}

// ============================================================
// Modal "Gerar cabeçalho da petição" (2 chamadas LLM)
// ============================================================
interface GerarCabecalhoModalProps {
  pub: PublicacaoComProcesso;
  onFechar: () => void;
  onUsarComoApelido: (nome: string) => void;
  onToast: (t: { title: string; description?: string; variant?: "destructive" }) => void;
}
interface Polo {
  tipo: string;
  nome: string;
}

// Base da API (mesma lógica do queryClient): Vercel em produção, vazio em localhost.
const API_BASE_LOCAL = "";

// Chama endpoint com timeout do lado do cliente e 1 retry silencioso.
// Retorna JSON parseado; joga erro amigável se tudo falhar.
async function chamarComRetry(
  path: string,
  body: any,
  timeoutMs = 55_000
): Promise<any> {
  const url = `${API_BASE_LOCAL}${path}`;
  const tentar = async (): Promise<any> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const resp = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (resp.status === 401) window.dispatchEvent(new Event("auth-expired"));
      if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        // 5xx / 429 devolvem erro mas com mensagem detalhada do backend
        let msg = `HTTP ${resp.status}`;
        try {
          const j = JSON.parse(text);
          if (j?.erro) msg = j.erro;
        } catch {
          if (text) msg = text.slice(0, 200);
        }
        const err: any = new Error(msg);
        err.status = resp.status;
        throw err;
      }
      return await resp.json();
    } catch (e: any) {
      clearTimeout(timer);
      if (e?.name === "AbortError") {
        const err: any = new Error("A IA demorou demais para responder");
        err.retriable = true;
        throw err;
      }
      // Falha de rede
      if (e?.status === undefined && !e?.message?.startsWith("HTTP")) {
        e.retriable = true;
      }
      // 5xx e 429 são retriáveis
      if (e?.status >= 500 || e?.status === 429) {
        e.retriable = true;
      }
      throw e;
    }
  };

  try {
    return await tentar();
  } catch (e: any) {
    if (e?.retriable) {
      // 1 retry silencioso, com pequeno backoff
      await new Promise((r) => setTimeout(r, 800));
      return await tentar();
    }
    throw e;
  }
}

function GerarCabecalhoModal({ pub, onFechar, onUsarComoApelido, onToast }: GerarCabecalhoModalProps) {
  const [etapa, setEtapa] = useState<"extraindo" | "escolha" | "gerando" | "pronto" | "erro">(
    "extraindo"
  );
  const [polos, setPolos] = useState<Polo[]>([]);
  const [observacao, setObservacao] = useState<string | null>(null);
  const [clienteEscolhido, setClienteEscolhido] = useState<string>("");
  const [cabecalho, setCabecalho] = useState<string>("");
  const [erro, setErro] = useState<string>("");
  const [ultimaAcao, setUltimaAcao] = useState<"extrair" | "gerar">("extrair");

  const extrair = async () => {
    setUltimaAcao("extrair");
    setEtapa("extraindo");
    setErro("");
    try {
      const data = await chamarComRetry(
        `/api/publicacoes/${pub.id}/extrair-partes`,
        {}
      );
      setPolos(Array.isArray(data.polos) ? data.polos : []);
      setObservacao(data.observacao || null);
      setEtapa("escolha");
    } catch (e: any) {
      setErro(e?.message || String(e));
      setEtapa("erro");
    }
  };

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setUltimaAcao("extrair");
      try {
        const data = await chamarComRetry(
          `/api/publicacoes/${pub.id}/extrair-partes`,
          {}
        );
        if (cancelado) return;
        setPolos(Array.isArray(data.polos) ? data.polos : []);
        setObservacao(data.observacao || null);
        setEtapa("escolha");
      } catch (e: any) {
        if (cancelado) return;
        setErro(e?.message || String(e));
        setEtapa("erro");
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [pub.id]);

  const gerar = async (clienteNome: string) => {
    setUltimaAcao("gerar");
    setClienteEscolhido(clienteNome);
    setEtapa("gerando");
    setErro("");
    try {
      const data = await chamarComRetry(
        `/api/publicacoes/${pub.id}/gerar-cabecalho`,
        { clienteNome, polos }
      );
      setCabecalho(data.cabecalho || "");
      setEtapa("pronto");
    } catch (e: any) {
      setErro(e?.message || String(e));
      setEtapa("erro");
    }
  };

  const tentarDeNovo = () => {
    if (ultimaAcao === "gerar" && clienteEscolhido) {
      gerar(clienteEscolhido);
    } else {
      extrair();
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(cabecalho);
      onToast({ title: "Cabeçalho copiado", description: "Cole no Word." });
    } catch {
      onToast({ title: "Não consegui copiar", variant: "destructive" });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onFechar}
    >
      <div
        className="bg-background border border-border rounded-lg shadow-lg max-w-2xl w-full max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="font-semibold text-foreground">Gerar cabeçalho da petição</h3>
          <button
            onClick={onFechar}
            className="text-muted-foreground hover:text-foreground"
            data-testid="button-fechar-modal-cabecalho"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {etapa === "extraindo" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Lendo a publicação e extraindo partes...
            </div>
          )}

          {etapa === "escolha" && (
            <div className="space-y-3">
              {polos.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    A IA não conseguiu identificar partes na publicação. Digite o nome do cliente manualmente:
                  </p>
                  {observacao && (
                    <p className="text-xs text-muted-foreground italic">{observacao}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-foreground font-medium">
                    Qual dessas partes é o cliente do subscritor?
                  </p>
                  <ul className="space-y-1.5">
                    {polos.map((p, i) => (
                      <li key={i}>
                        <button
                          onClick={() => gerar(p.nome)}
                          className="w-full text-left px-3 py-2 rounded-md border border-border hover:bg-muted transition-colors"
                          data-testid={`button-escolher-polo-${i}`}
                        >
                          <span className="text-xs uppercase text-muted-foreground mr-2">
                            {p.tipo}
                          </span>
                          <span className="text-sm text-foreground">{p.nome}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ManualClienteInput onConfirmar={gerar} />
            </div>
          )}

          {etapa === "gerando" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Montando o cabeçalho...
            </div>
          )}

          {etapa === "pronto" && (
            <div className="space-y-3">
              <div className="text-xs text-muted-foreground">
                Cliente: <span className="font-medium text-foreground">{clienteEscolhido}</span>
              </div>
              <textarea
                readOnly
                value={cabecalho}
                className="w-full min-h-[220px] resize-y rounded-md border border-border bg-muted/30 px-3 py-2 text-sm font-mono text-foreground focus:outline-none"
                data-testid="textarea-cabecalho-gerado"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <Button size="sm" onClick={copiar} data-testid="button-copiar-cabecalho">
                  <Copy className="h-3 w-3 mr-1.5" /> Copiar cabeçalho
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onUsarComoApelido(clienteEscolhido);
                    onFechar();
                  }}
                  data-testid="button-usar-apelido"
                >
                  <Pencil className="h-3 w-3 mr-1.5" /> Usar como apelido
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEtapa("escolha")} data-testid="button-voltar-escolha">
                  Voltar
                </Button>
              </div>
            </div>
          )}

          {etapa === "erro" && (
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="text-sm text-destructive font-medium">
                  Não consegui gerar dessa vez.
                </p>
                <p className="text-xs text-muted-foreground">
                  {erro}. Pode ser lentidão da IA — tentar de novo costuma resolver.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={tentarDeNovo} data-testid="button-tentar-de-novo">
                  Tentar de novo
                </Button>
                <Button size="sm" variant="outline" onClick={onFechar}>
                  Fechar
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ManualClienteInput({ onConfirmar }: { onConfirmar: (nome: string) => void }) {
  const [valor, setValor] = useState("");
  return (
    <div className="flex gap-2 pt-2 border-t border-border">
      <input
        type="text"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="Ou digite o nome do cliente"
        className="flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        data-testid="input-cliente-manual"
      />
      <Button size="sm" disabled={!valor.trim()} onClick={() => onConfirmar(valor.trim())} data-testid="button-confirmar-cliente-manual">
        Gerar
      </Button>
    </div>
  );
}

// ============================================================
// Editor inline de apelido do processo
// ============================================================
interface EditorApelidoProps {
  processoId: number;
  apelidoAtual: string | null;
  valorInicial?: string;
  onSalvar: (apelido: string) => Promise<void>;
  onCancelar: () => void;
}

function EditorApelido({ processoId, apelidoAtual, valorInicial, onSalvar, onCancelar }: EditorApelidoProps) {
  const [valor, setValor] = useState(valorInicial || apelidoAtual || "");
  const [salvando, setSalvando] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const salvar = async () => {
    setSalvando(true);
    try {
      await onSalvar(valor.trim());
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <input
        ref={inputRef}
        type="text"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") salvar();
          if (e.key === "Escape") onCancelar();
        }}
        disabled={salvando}
        className="flex-1 min-w-[240px] rounded-md border border-primary bg-background px-2 py-1 text-sm text-foreground focus:outline-none"
        data-testid={`input-apelido-${processoId}`}
      />
      <button
        onClick={salvar}
        disabled={salvando}
        className="text-primary hover:opacity-80 disabled:opacity-50"
        title="Salvar (Enter)"
        data-testid={`button-salvar-apelido-${processoId}`}
      >
        {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </button>
      <button
        onClick={onCancelar}
        disabled={salvando}
        className="text-muted-foreground hover:text-foreground disabled:opacity-50"
        title="Cancelar (Esc)"
        data-testid={`button-cancelar-apelido-${processoId}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

interface RespListagem {
  items: PublicacaoComProcesso[];
  proximoCursor: string | null;
}

// ============================================================
// Utilidades locais
// ============================================================
function formatarDataPub(iso: string): string {
  // dataDisponibilizacao vem como "YYYY-MM-DDT00:00:00.000Z" ou "YYYY-MM-DD".
  // Só nos importa a parte da data.
  const s = iso.slice(0, 10);
  const [ano, mes, dia] = s.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

// Mapa case-sensitive de entidades HTML nomeadas que aparecem em textos de publicações.
// A case IMPORTA: &Ecirc; = Ê, &ecirc; = ê.
const ENTIDADES_HTML: Record<string, string> = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  // Minúsculas com acento agudo
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", yacute: "ý",
  // Maiúsculas com acento agudo
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Yacute: "Ý",
  // Minúsculas com til
  atilde: "ã", otilde: "õ", ntilde: "ñ",
  // Maiúsculas com til
  Atilde: "Ã", Otilde: "Õ", Ntilde: "Ñ",
  // Minúsculas com circunflexo
  acirc: "â", ecirc: "ê", icirc: "î", ocirc: "ô", ucirc: "û",
  // Maiúsculas com circunflexo
  Acirc: "Â", Ecirc: "Ê", Icirc: "Î", Ocirc: "Ô", Ucirc: "Û",
  // Minúsculas com grave
  agrave: "à", egrave: "è", igrave: "ì", ograve: "ò", ugrave: "ù",
  // Maiúsculas com grave
  Agrave: "À", Egrave: "È", Igrave: "Ì", Ograve: "Ò", Ugrave: "Ù",
  // Trema
  auml: "ä", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü",
  Auml: "Ä", Euml: "Ë", Iuml: "Ï", Ouml: "Ö", Uuml: "Ü",
  // Cedilha e outros comuns em português/latim
  ccedil: "ç", Ccedil: "Ç", oslash: "ø", Oslash: "Ø",
  aring: "å", Aring: "Å", aelig: "æ", AElig: "Æ",
  szlig: "ß", ordm: "º", ordf: "ª",
  // Pontuação e símbolos
  hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", sbquo: "‚", bdquo: "„",
  para: "¶", sect: "§", copy: "©", reg: "®", trade: "™",
  deg: "°", middot: "·", bull: "•", times: "×", divide: "÷",
  euro: "€", pound: "£", yen: "¥", cent: "¢",
};

function decodificarEntidades(s: string): string {
  return s
    // Entidades numéricas decimais: &#233;
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    // Entidades numéricas hexadecimais: &#xE9;
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    // Entidades nomeadas (case-sensitive)
    .replace(/&([A-Za-z]+);/g, (raw, nome: string) => {
      return Object.prototype.hasOwnProperty.call(ENTIDADES_HTML, nome)
        ? ENTIDADES_HTML[nome]
        : raw; // preserva desconhecidas em vez de apagar
    });
}

function limparTexto(t: string | null): string {
  if (!t) return "";
  // Alguns tribunais entregam o texto da publicação em HTML (com <br>, <p>, &Ecirc;, etc).
  const semTags = t
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*p\s*>/gi, "\n\n")
    .replace(/<\s*\/?\s*(div|li|tr|h[1-6])\s*[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const semEntidades = decodificarEntidades(semTags);
  // Colapsa espaços por linha, mas preserva quebras
  return semEntidades
    .split("\n")
    .map((linha) => linha.replace(/[\t ]+/g, " ").trim())
    .filter((linha, i, arr) => !(linha === "" && arr[i - 1] === ""))
    .join("\n")
    .trim();
}

// Retorna a data no formato DD/MM/AAAA a partir de um objeto Date.
// Retorna DD/MM/AAAA a partir de um ISO 8601 (timestamptz).
// Usa fuso local do navegador para exibir a data que o usuário percebe.
function formatarISOLocalBR(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const ano = d.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

// ============================================================
// Componente principal
// ============================================================
export function CardPublicacoes() {
  const { toast } = useToast();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [expandidas, setExpandidas] = useState<Set<number>>(new Set());
  const sentinelaRef = useRef<HTMLDivElement | null>(null);

  // Busca por apelido/número. Debounce de 300ms pra não disparar query a cada tecla.
  const [buscaInput, setBuscaInput] = useState("");
  const [buscaAtiva, setBuscaAtiva] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setBuscaAtiva(buscaInput.trim()), 300);
    return () => clearTimeout(t);
  }, [buscaInput]);

  // Estado do modal de gerar cabeçalho + editor de apelido
  const [modalCabecalhoPub, setModalCabecalhoPub] = useState<PublicacaoComProcesso | null>(null);
  const [editandoApelido, setEditandoApelido] = useState<{ processoId: number; sugestao?: string } | null>(null);

  const salvarApelidoMut = useMutation({
    mutationFn: async ({ processoId, apelido }: { processoId: number; apelido: string }) => {
      const resp = await apiRequest("PATCH", `/api/processos/${processoId}`, { apelido });
      return resp.json();
    },
    onSuccess: (_data, vars) => {
      queryClient.setQueriesData<{ pages: RespListagem[] }>(
        { queryKey: ["/api/publicacoes"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((p) =>
                p.processoId === vars.processoId ? { ...p, processoApelido: vars.apelido || null } : p
              ),
            })),
          };
        }
      );
      queryClient.invalidateQueries({ queryKey: ["/api/processos"] });
      toast({ title: "Apelido atualizado" });
      setEditandoApelido(null);
    },
    onError: (e: any) => {
      toast({
        title: "Não consegui salvar o apelido",
        description: e?.message || String(e),
        variant: "destructive",
      });
    },
  });

  // -------- Contador de não lidas (badge) --------
  const { data: countData } = useQuery<{ naoLidas: number }>({
    queryKey: ["/api/publicacoes/nao-lidas-count"],
    refetchInterval: 60_000, // a cada minuto (baratíssimo — só COUNT)
  });
  const naoLidasTotal = countData?.naoLidas ?? 0;

  // -------- Feriados (para cálculo de dias úteis) --------
  const { data: feriadosData, isError: erroCalendario, refetch: recarregarCalendario } = useQuery<{ items: { data: string; descricao: string; ambito: string }[] }>({
    queryKey: ["/api/feriados"],
    staleTime: 24 * 60 * 60 * 1000, // 24h — feriados não mudam com frequência
  });
  const regrasCalendario = useQuery<{items: RegraCalendario[]}>({queryKey:["/api/calendario/regras"],staleTime:60_000,refetchInterval:60_000});
  const calendarioDisponivel = feriadosData !== undefined && regrasCalendario.data !== undefined;
  const feriadosBase = useMemo(
    () => new Set((feriadosData?.items ?? []).map((f) => f.data)),
    [feriadosData]
  );

  // -------- Mutation: salvar prazo --------
  const salvarPrazoMut = useMutation({
    mutationFn: async (vars: {
      id: number;
      prazoDias: number | null;
      prazoTipo: "uteis" | "corridos" | null;
    }) => {
      const resp = await apiRequest("PATCH", `/api/publicacoes/${vars.id}/prazo`, {
        prazoDias: vars.prazoDias,
        prazoTipo: vars.prazoTipo,
      });
      return resp.json();
    },
    onMutate: async (vars) => {
      // Update otimista: reflete imediatamente na lista.
      queryClient.setQueriesData<{ pages: RespListagem[] }>(
        { queryKey: ["/api/publicacoes"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((p) =>
                p.id === vars.id
                  ? { ...p, prazoDias: vars.prazoDias, prazoTipo: vars.prazoTipo }
                  : p
              ),
            })),
          };
        }
      );
    },
    onError: (e: any) => {
      toast({
        title: "Não consegui salvar o prazo",
        description: e?.message || String(e),
        variant: "destructive",
      });
      // Recarrega pra desfazer o otimista
      queryClient.invalidateQueries({ queryKey: ["/api/publicacoes"] });
    },
  });

  // -------- Listagem paginada por cursor --------
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useInfiniteQuery<RespListagem>({
    queryKey: ["/api/publicacoes", filtro, buscaAtiva],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ limite: "30" });
      if (filtro === "nao_lidas") params.set("naoLidas", "true");
      if (buscaAtiva) params.set("busca", buscaAtiva);
      if (pageParam) params.set("antesDe", String(pageParam));
      const resp = await apiRequest("GET", `/api/publicacoes?${params.toString()}`);
      return resp.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.proximoCursor,
  });

  const publicacoes: PublicacaoComProcesso[] = useMemo(() => {
    return data?.pages.flatMap((p) => p.items) ?? [];
  }, [data]);

  // -------- Scroll infinito com IntersectionObserver --------
  useEffect(() => {
    if (!sentinelaRef.current) return;
    if (!hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(sentinelaRef.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // -------- Marcar como lida (ao expandir) --------
  // Otimistic update: seta lidoEm=agora na cache antes da resposta chegar.
  const marcarLidaMut = useMutation({
    mutationFn: async (id: number) => {
      const resp = await apiRequest("POST", `/api/publicacoes/${id}/marcar-lida`);
      return resp.json();
    },
    onMutate: async (id: number) => {
      const agora = new Date().toISOString();
      queryClient.setQueriesData<{ pages: RespListagem[] }>(
        { queryKey: ["/api/publicacoes"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((p) =>
                p.id === id && p.lidoEm === null ? { ...p, lidoEm: agora } : p
              ),
            })),
          };
        }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/publicacoes/nao-lidas-count"] });
    },
  });

  // -------- Toggle informado --------
  // Otimistic update também — alterna entre null e now() na cache.
  const alternarInformadaMut = useMutation({
    mutationFn: async (id: number) => {
      const resp = await apiRequest(
        "POST",
        `/api/publicacoes/${id}/alternar-informada`
      );
      return resp.json() as Promise<{ informadoEm: string | null }>;
    },
    onMutate: async (id: number) => {
      const agora = new Date().toISOString();
      queryClient.setQueriesData<{ pages: RespListagem[] }>(
        { queryKey: ["/api/publicacoes"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((p) =>
                p.id === id
                  ? { ...p, informadoEm: p.informadoEm === null ? agora : null }
                  : p
              ),
            })),
          };
        }
      );
    },
    onSuccess: (data, id) => {
      // Sincroniza com o valor real do servidor (pode diferir por milissegundos).
      queryClient.setQueriesData<{ pages: RespListagem[] }>(
        { queryKey: ["/api/publicacoes"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((p) =>
                p.id === id ? { ...p, informadoEm: data.informadoEm } : p
              ),
            })),
          };
        }
      );
    },
  });

  // -------- Salvar anotação --------
  // Otimista local: atualizamos a cache imediatamente ao digitar; o servidor
  // é chamado com debounce (via useDebouncedCallback logo abaixo).
  const salvarAnotacaoMut = useMutation({
    mutationFn: async ({ id, anotacao }: { id: number; anotacao: string }) => {
      const resp = await apiRequest(
        "PATCH",
        `/api/publicacoes/${id}/anotacao`,
        { anotacao }
      );
      return resp.json() as Promise<{ anotacao: string | null }>;
    },
  });

  // -------- Marcar todas como lidas --------
  const marcarTodasMut = useMutation({
    mutationFn: async () => {
      const resp = await apiRequest("POST", "/api/publicacoes/marcar-todas-lidas");
      return resp.json();
    },
    onSuccess: (d) => {
      queryClient.invalidateQueries({ queryKey: ["/api/publicacoes/nao-lidas-count"] });
      queryClient.invalidateQueries({ queryKey: ["/api/publicacoes"] });
      toast({
        title: `${d.marcadas} publicação(ões) marcadas como lidas`,
      });
    },
  });

  const handleToggle = useCallback(
    (id: number, jaLida: boolean) => {
      setExpandidas((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
          // Ao expandir uma não lida, marca como lida no back
          if (!jaLida) {
            marcarLidaMut.mutate(id);
          }
        }
        return next;
      });
    },
    [marcarLidaMut]
  );

  return (
    <div className="rounded-lg border border-border bg-card">
      {/* Cabeçalho do card */}
      <div className="flex flex-col gap-3 px-4 py-3 border-b border-border sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">Publicações DJEN</h2>
          {naoLidasTotal > 0 && (
            <Badge
              variant="default"
              className="h-5 px-1.5 text-[10px]"
              data-testid="badge-nao-lidas"
            >
              {naoLidasTotal} não lida{naoLidasTotal === 1 ? "" : "s"}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] sm:min-w-[220px]">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={buscaInput}
              onChange={(e) => setBuscaInput(e.target.value)}
              placeholder="Buscar por apelido ou número"
              className="h-8 w-full rounded-md border border-border bg-background pl-7 pr-7 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              data-testid="input-buscar-publicacoes"
            />
            {buscaInput && (
              <button
                type="button"
                onClick={() => setBuscaInput("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground"
                data-testid="button-limpar-busca"
                title="Limpar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
            <TabsList className="h-8">
              <TabsTrigger
                value="todas"
                className="h-7 text-xs px-3"
                data-testid="tab-pub-todas"
              >
                Todas
              </TabsTrigger>
              <TabsTrigger
                value="nao_lidas"
                className="h-7 text-xs px-3"
                data-testid="tab-pub-nao-lidas"
              >
                Não lidas
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {naoLidasTotal > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => marcarTodasMut.mutate()}
              disabled={marcarTodasMut.isPending}
              data-testid="button-marcar-todas-lidas"
              title="Marcar todas como lidas"
            >
              <CheckCheck className="h-4 w-4 mr-1.5" />
              <span className="hidden sm:inline">Marcar todas</span>
            </Button>
          )}
        </div>
      </div>

      {/* Lista */}
      {isLoading ? (
        <div className="p-4 space-y-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : publicacoes.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">
          <Inbox className="h-8 w-8 mx-auto mb-2 opacity-50" />
          {buscaAtiva
            ? `Nenhuma publicação para “${buscaAtiva}”.`
            : filtro === "nao_lidas"
            ? "Nenhuma publicação não lida."
            : "Ainda não há publicações registradas. Aguardando o próximo cron do DJEN (5h Brasília)."}
        </div>
      ) : (
        <ul className="divide-y divide-border" role="list">
          {publicacoes.map((pub) => {
            const base = feriadosParaTribunal(feriadosBase, pub.siglaTribunal || inferirTribunal(pub.processoNumero));
            const {feriados,suspensoes,aplicaveis} = montarCalendario(base,regrasCalendario.data?.items??[],pub.processoNumero,pub.siglaTribunal,pub.dataDisponibilizacao);
            const expandida = expandidas.has(pub.id);
            const naoLida = pub.lidoEm === null;
            return (
              <li key={pub.id} data-testid={`pub-${pub.id}`}>
                {/* Linha compacta (sempre visível) */}
                <button
                  onClick={() => handleToggle(pub.id, !naoLida)}
                  className="w-full text-left px-4 py-2.5 hover:bg-muted/40 transition-colors flex items-start gap-3"
                  data-testid={`button-pub-toggle-${pub.id}`}
                >
                  {/* Bolinha de não lida */}
                  <span
                    className={`mt-1.5 flex-shrink-0 h-2 w-2 rounded-full ${
                      naoLida ? "bg-primary" : "bg-transparent"
                    }`}
                    aria-label={naoLida ? "Não lida" : "Lida"}
                  />

                  {/* Ícone chevron */}
                  <span className="mt-0.5 flex-shrink-0 text-muted-foreground">
                    {expandida ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </span>

                  {/* Conteúdo compacto */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-xs font-mono text-muted-foreground">
                        {formatarDataPub(pub.dataDisponibilizacao)}
                      </span>
                      {pub.siglaTribunal && (() => {
                        const superior = pub.siglaTribunal === "STJ" || pub.siglaTribunal === "STF";
                        return (
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                              superior
                                ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700"
                                : "bg-muted text-muted-foreground border-transparent"
                            }`}
                            title={superior ? `Publicação em tribunal superior (${pub.siglaTribunal})` : `Tribunal: ${pub.siglaTribunal}`}
                            data-testid={`badge-tribunal-${pub.id}`}
                          >
                            {pub.siglaTribunal}
                          </span>
                        );
                      })()}
                      {pub.tipoDocumento && (
                        <span className={`text-sm ${naoLida ? "font-semibold text-foreground" : "text-foreground/80"}`}>
                          {pub.tipoDocumento}
                        </span>
                      )}
                      {editandoApelido?.processoId === pub.processoId ? (
                        <EditorApelido
                          processoId={pub.processoId}
                          apelidoAtual={pub.processoApelido}
                          valorInicial={editandoApelido.sugestao}
                          onSalvar={async (apelido) => {
                            await salvarApelidoMut.mutateAsync({
                              processoId: pub.processoId,
                              apelido,
                            });
                          }}
                          onCancelar={() => setEditandoApelido(null)}
                        />
                      ) : (
                        <span
                          className="text-xs text-primary truncate max-w-[240px] inline-flex items-center gap-1"
                          title={pub.processoApelido || formatarCNJ(pub.processoNumero)}
                        >
                          · {pub.processoApelido || formatarCNJ(pub.processoNumero)}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditandoApelido({ processoId: pub.processoId });
                            }}
                            className="text-muted-foreground hover:text-foreground opacity-60 hover:opacity-100"
                            title="Editar apelido do processo"
                            data-testid={`button-editar-apelido-${pub.processoId}`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </span>
                      )}
                    </div>
                    {pub.nomeOrgao && (
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        {pub.nomeOrgao}
                      </div>
                    )}
                  </div>
                </button>

                {/* Bloco expandido */}
                {expandida && (
                  <div className="px-4 pb-4 pl-11 space-y-3 bg-muted/20">
                    {pub.tipoComunicacao && pub.tipoComunicacao !== pub.tipoDocumento && (
                      <div className="text-xs text-muted-foreground">
                        <span className="font-medium">Tipo:</span> {pub.tipoComunicacao}
                      </div>
                    )}
                    {pub.nomeClasse && (
                      <div className="text-xs text-muted-foreground">
                        <span className="font-medium">Classe:</span> {pub.nomeClasse}
                      </div>
                    )}
                    {/* Datas de prazo + status de leitura/comunicação */}
                    {(() => {
                      const datas = calendarioDisponivel ? calcularDatasPrazo(pub.dataDisponibilizacao, feriados, suspensoes) : null;
                      return (
                        <div
                          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                          data-testid={`datas-prazo-${pub.id}`}
                        >
                          <span className="text-muted-foreground">
                            <span className="font-medium">Disponibilizado:</span>{" "}
                            {formatarDataPub(pub.dataDisponibilizacao)}
                          </span>
                          {!calendarioDisponivel && (
                            <span role="status">
                              {(erroCalendario || regrasCalendario.isError) ? "Calendário indisponível — prazo ainda não calculado." : "Aguardando calendário de feriados — prazo ainda não calculado."}
                              {(erroCalendario || regrasCalendario.isError) && <button type="button" className="ml-2 underline" onClick={() => {void recarregarCalendario();void regrasCalendario.refetch();}}>Tentar novamente</button>}
                            </span>
                          )}
                          {datas && (
                            <>
                              <span className="text-muted-foreground">
                                <span className="font-medium">Publicado:</span>{" "}
                                {datas.publicacaoStr}
                              </span>
                              <span
                                className="font-medium text-primary"
                                title="1º dia útil após a publicação, considerando o calendário cadastrado e as suspensões confirmadas para o tribunal."
                              >
                                Prazo começa: {datas.inicioStr}
                              </span>
                              <InputPrazo
                                pub={pub}
                                inicio={datas.inicio}
                                feriados={feriados}
                                suspensoes={suspensoes}
                                onSalvar={(dias, tipo) =>
                                  salvarPrazoMut.mutate({
                                    id: pub.id,
                                    prazoDias: dias,
                                    prazoTipo: tipo,
                                  })
                                }
                              />
                            </>
                          )}
                          {!datas && <><span className="font-medium">{pub.prazoManual ? `Prazo manual: ${formatarBR(dataPrazoManual(pub.prazoManual)!)}` : ""}</span><AjustarPrazoManual pub={pub} automatico={null}/></>}
                          {pub.lidoEm && (
                            <span
                              className="text-muted-foreground"
                              title={`Lido em ${new Date(pub.lidoEm).toLocaleString("pt-BR")}`}
                            >
                              <span className="font-medium">Lido em:</span>{" "}
                              {formatarISOLocalBR(pub.lidoEm)}
                            </span>
                          )}
                          {pub.informadoEm ? (
                            <span
                              className="text-muted-foreground inline-flex items-center gap-1"
                              title={`Informado em ${new Date(pub.informadoEm).toLocaleString("pt-BR")} · clique no botão para desmarcar`}
                            >
                              <span className="font-medium">Informado em:</span>{" "}
                              {formatarISOLocalBR(pub.informadoEm)}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  alternarInformadaMut.mutate(pub.id);
                                }}
                                className="ml-1 text-primary hover:underline"
                                data-testid={`button-desmarcar-informada-${pub.id}`}
                                title="Desmarcar informado"
                              >
                                (desmarcar)
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                alternarInformadaMut.mutate(pub.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-muted transition-colors"
                              data-testid={`button-marcar-informada-${pub.id}`}
                              title="Marcar como informado ao cliente (bate a data de hoje)"
                            >
                              <MessageSquare className="h-3 w-3" /> Marcar informado
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    <div
                      className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed"
                      data-testid={`texto-publicacao-${pub.id}`}
                    >
                      {limparTexto(pub.texto) || <em className="text-muted-foreground">Sem texto disponível.</em>}
                    </div>
                    {aplicaveis.length>0 && <details className="text-xs border rounded p-2"><summary>Atos do calendário ({aplicaveis.length} atos)</summary>{aplicaveis.map((r,i)=><p key={r.id||i} className="mt-1">{r.inicio} a {r.fim} · {r.ato} · {r.local} · {r.efeito === "dia_nao_util" ? "Dias não úteis" : r.efeito === "suspensao_prazo" ? "Suspensão da contagem" : "Apenas informativo"} {r.fonte&&<a href={r.fonte} target="_blank" rel="noreferrer" className="underline">Fonte</a>}</p>)}</details>}
                    <AnotacaoBloco
                      suspensoes={suspensoes}
                      calendarioDisponivel={calendarioDisponivel}
                      pub={pub}
                      feriados={feriados}
                      onSalvar={(id, anotacao) => {
                        // Otimista: atualiza cache local
                        queryClient.setQueriesData<{ pages: RespListagem[] }>(
                          { queryKey: ["/api/publicacoes"] },
                          (old) => {
                            if (!old) return old;
                            return {
                              ...old,
                              pages: old.pages.map((page) => ({
                                ...page,
                                items: page.items.map((p) =>
                                  p.id === id ? { ...p, anotacao: anotacao || null } : p
                                ),
                              })),
                            };
                          }
                        );
                        salvarAnotacaoMut.mutate({ id, anotacao });
                      }}
                      onToast={(t) => toast(t)}
                    />
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      {pub.link && (
                        <a
                          href={pub.link}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          data-testid={`link-pub-${pub.id}`}
                        >
                          <ExternalLink className="h-3 w-3" /> Abrir documento
                        </a>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        data-testid={`button-gerar-cabecalho-${pub.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setModalCabecalhoPub(pub);
                        }}
                        title="Gerar cabeçalho da petição com IA (extrai partes e monta endereçamento)"
                      >
                        <FileText className="h-3 w-3 mr-1.5" /> Gerar cabeçalho
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        data-testid={`button-copiar-cnj-${pub.id}`}
                        onClick={async (e) => {
                          e.stopPropagation();
                          const cnj = formatarCNJ(pub.processoNumero);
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
                        <Copy className="h-3 w-3 mr-1.5" /> Copiar número
                      </Button>
                      {(() => {
                        const tribunalDetectado = inferirTribunal(pub.processoNumero);
                        const abrirPortal = async (e: React.MouseEvent, url: string) => {
                          e.stopPropagation();
                          // Nenhum portal aceita deep-link com o número preenchido,
                          // então copiamos o CNJ pro clipboard antes de abrir. O usuário
                          // cola (Ctrl+V) no campo "Nº Processo" após carregar / logar.
                          const cnj = formatarCNJ(pub.processoNumero);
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

                        // TRT1, TJRS e TJSP: dois botões (1º e 2º grau)
                        if (tribunalDetectado === "TRT1" || tribunalDetectado === "TJRS" || tribunalDetectado === "TJSP") {
                          const label = tribunalDetectado === "TRT1" ? "PJe" : "e-Proc";
                          return (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                data-testid={`button-portal-1g-${pub.id}`}
                                onClick={(e) => abrirPortal(e, urlPortal(tribunalDetectado, pub.processoNumero, "1g"))}
                                title={`Abrir ${label} ${tribunalDetectado} 1º grau (copia o número antes)`}
                              >
                                <ExternalLink className="h-3 w-3 mr-1.5" /> {label} 1º grau
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                data-testid={`button-portal-2g-${pub.id}`}
                                onClick={(e) => abrirPortal(e, urlPortal(tribunalDetectado, pub.processoNumero, "2g"))}
                                title={`Abrir ${label} ${tribunalDetectado} 2º grau (copia o número antes)`}
                              >
                                <ExternalLink className="h-3 w-3 mr-1.5" /> {label} 2º grau
                              </Button>
                            </>
                          );
                        }

                        return (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            data-testid={`button-portal-${pub.id}`}
                            onClick={(e) => abrirPortal(e, urlPortal(tribunalDetectado ?? "TJRJ", pub.processoNumero))}
                            title="Abrir portal do tribunal (copia o número antes)"
                          >
                            <ExternalLink className="h-3 w-3 mr-1.5" /> Abrir portal
                          </Button>
                        );
                      })()}
                      <span className="text-xs text-muted-foreground font-mono ml-auto">
                        {formatarCNJ(pub.processoNumero)}
                      </span>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Sentinela pro scroll infinito */}
      {hasNextPage && (
        <div ref={sentinelaRef} className="p-4 text-center text-xs text-muted-foreground">
          {isFetchingNextPage ? "Carregando mais..." : "Rolar para carregar mais"}
        </div>
      )}

      {/* Modal de gerar cabeçalho */}
      {modalCabecalhoPub && (
        <GerarCabecalhoModal
          pub={modalCabecalhoPub}
          onFechar={() => setModalCabecalhoPub(null)}
          onUsarComoApelido={(nome) => {
            const base = modalCabecalhoPub.processoApelido || "";
            const sugestao = base ? `${base} - ${nome}` : nome;
            setEditandoApelido({
              processoId: modalCabecalhoPub.processoId,
              sugestao,
            });
          }}
          onToast={(t) => toast(t)}
        />
      )}
    </div>
  );
}
