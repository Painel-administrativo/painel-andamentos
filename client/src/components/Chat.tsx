import { play } from "@/lib/play";
import { cnjRelatorio } from "@shared/relatorios";
import { PARTE, LIMITE_COMUM, LIMITE_PDF } from "@shared/chat-pdf";
import { Proposta, type Orcamento } from "./Proposta";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useInfiniteQuery } from "@tanstack/react-query";
import {
  MessageCircle,
  ClipboardCheck,
  ArrowLeft,
  Mic,
  Square,
  Send,
  Paperclip,
  Download,
  X,
  CheckCheck,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ler } from "./EntregaPedido";
type Cliente = { id: string; nome: string; email: string; ativo: boolean };
type Resumo = { cliente_id?: string; ultima?: string; novas: number; curadorias?: number };
type Msg = {
  orcamento?: Orcamento;
  id: string;
  administrador: boolean;
  urgente?: boolean;
  vaga_curadoria?: number;
  processo_curadoria?: string;
  confirmado_em?: string;
  texto: string;
  criado: string;
  lido?: string;
  nome?: string;
  tipo?: string;
  bytes: number;
};
type Pagina = { mensagens: Msg[]; mais: boolean };
const api = "/api/portal/chat";
const tipos =
  ".jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.docx,.mp3,.m4a,.wav,.ogg,.webm,.opus,.oga,.mp4";
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
const kb = (n: number) => n >= 1048576 ? (n/1048576).toFixed(1).replace(".",",")+" MB" : Math.ceil(n / 1024) + " KB";
function useResumo(admin:boolean,aberto=false){
  return useQuery<Resumo[]>({
    queryKey: ["chat-resumo", admin],
    queryFn: async () => (await apiRequest("GET", api + "?resumo=1")).json(),
    refetchInterval: aberto ? 7000 : 25000,
    staleTime: 0,
  });
}
function contarCuradorias(dados:Resumo[]=[]){
  return dados.reduce((n,r)=>n+(r.curadorias??0),0);
}
function titulo(n:number){
  return n===1?"1 curadoria gratuita não lida":n+" curadorias gratuitas não lidas";
}

export function AvisoCuradorias({ver}:{ver:()=>void}){
  const pedidos=contarCuradorias(useResumo(true).data);
  if(!pedidos)return null;
  return <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-950">
    <ClipboardCheck size={20} aria-hidden="true"/>
    {titulo(pedidos)}
    <Button size="sm" className="ml-auto" onClick={ver}>Ir ao atendimento</Button>
  </div>;
}
export function Chat({ clientes }: { clientes?: Cliente[] }) {
  const admin = clientes !== undefined;
  const [aberto, abrir] = useState(false),
    [id, escolher] = useState(""),
    [busca, buscar] = useState("");
  const resumo = useResumo(admin,aberto);
  const pedidos = contarCuradorias(resumo.data);
  const mapa = new Map((resumo.data ?? []).map((r) => [r.cliente_id, r]));
  const total = resumo.data?.reduce((s, r) => s + r.novas, 0) ?? 0;
  const lista = clientes
    ?.filter((c) =>
      (c.nome + " " + c.email)
        .toLowerCase()
        .includes(busca.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(!!mapa.get(b.id)?.curadorias)-Number(!!mapa.get(a.id)?.curadorias) ||
        (mapa.get(b.id)?.ultima ?? "").localeCompare(
          mapa.get(a.id)?.ultima ?? "",
        ) || a.nome.localeCompare(b.nome, "pt-BR"),
    );
  const cliente = clientes?.find((c) => c.id === id);
  const contatos = admin && !cliente;
  return (
    <Dialog open={aberto} onOpenChange={abrir}>
      <Button
        variant={admin ? "secondary" : "default"}
        onClick={() => {
          escolher("");
          buscar("");
          abrir(true);
        }}
        className="shrink-0 gap-2"
        size="sm"
      >
        <MessageCircle size={17} />
        Chat
        {pedidos>0 && <span role="status" aria-label={titulo(pedidos)} className="rounded-full bg-teal-100 text-teal-950 px-2 py-0.5 font-semibold text-xs">
          {pedidos} {pedidos===1?"curadoria grátis":"curadorias grátis"}
        </span>}
        {total > 0 && (
          <span className="bg-amber-300 text-slate-950 rounded-full px-2 font-bold">
            {total}
          </span>
        )}
      </Button>
      <DialogContent
        aria-describedby="chat-info"
        className="grid grid-rows-[auto_minmax(0,1fr)] grid-cols-[minmax(0,1fr)] w-[96vw] h-[min(88dvh,740px)] max-w-2xl p-0 rounded-2xl sm:rounded-2xl overflow-hidden gap-0 [&>button]:text-white"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <header className="flex items-center gap-3 bg-gradient-to-r from-slate-900 to-cyan-900 text-white pl-4 pr-12 py-4">
          {cliente ? (
            <button
              aria-label="Voltar aos clientes"
              onClick={() => escolher("")}
            >
              <ArrowLeft size={21} />
            </button>
          ) : (
            <MessageCircle className="text-teal-200 shrink-0" />
          )}
          <div className="min-w-0">
            <DialogTitle className="truncate">
              {contatos
                ? "Conversas"
                : (cliente?.nome ?? "Atendimento · PRAZZO")}
            </DialogTitle>
            <DialogDescription
              id="chat-info"
              className="text-cyan-100 text-xs mt-1 truncate"
            >
              {contatos
                ? "Escolha um cliente para conversar"
                : (cliente?.email ?? "Conversa privada com Cesar")}
            </DialogDescription>
          </div>
        </header>
        {contatos ? (
          <div className="flex flex-col min-h-0">
            <div className="p-4">
              <Input
                aria-label="Buscar cliente"
                placeholder="Buscar cliente por nome ou e-mail"
                value={busca}
                onChange={(e) => buscar(e.target.value)}
              />
            </div>
            <div className="overflow-y-auto divide-y px-3">
              {resumo.isError && (
                <p role="alert">
                  Não foi possível conferir as mensagens recentes.
                </p>
              )}
              {!lista?.length && (
                <p className="p-4 text-sm">Nenhum cliente encontrado.</p>
              )}
              {lista?.map((c) => {
                const r = mapa.get(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => escolher(c.id)}
                    className="text-left hover:bg-muted rounded-lg flex items-center gap-3 w-full p-3"
                  >
                    <span className="rounded-full bg-teal-100 text-teal-900 font-semibold size-10 shrink-0 grid place-items-center">
                      {c.nome.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block text-sm truncate">
                        {c.nome}
                      </strong>
                      {!!r?.curadorias && <span className="my-1 inline-flex items-center gap-1 rounded-md bg-teal-100 text-teal-950 px-2 py-1 text-xs font-semibold">
                        <ClipboardCheck size={14} aria-hidden="true"/>{titulo(r.curadorias)}
                      </span>}
                      <span className="block text-xs truncate text-muted-foreground">
                        {c.email}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {!c.ativo
                          ? "Acesso bloqueado"
                          : r?.ultima
                            ? quando(r.ultima)
                            : "Iniciar conversa"}
                      </span>
                    </span>
                    {!!r?.novas && (
                      <span className="text-xs rounded-full bg-primary text-primary-foreground px-2 py-1">
                        {r.novas}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <Conversa key={cliente?.id ?? "cliente"} cliente={cliente} />
        )}
      </DialogContent>
    </Dialog>
  );
}
export function Conversa({ cliente }: { cliente?: Cliente }) {
  const url = api + (cliente ? "?cliente=" + cliente.id : "");
  const sep = cliente ? "&" : "?";
  const lista = useRef<HTMLDivElement>(null);
  const fundo = useRef(true);
  const q = useInfiniteQuery({
    queryKey: ["chat", url],
    initialPageParam: "",
    queryFn: async ({ pageParam, signal }): Promise<Pagina> =>
      (
        await apiRequest(
          "GET",
          url + (pageParam ? sep + "antes=" + pageParam : ""),
          undefined,
          signal,
        )
      ).json(),
    getNextPageParam: (p) => (p.mais ? p.mensagens[0]?.id : undefined),
    refetchInterval: 5000,
    staleTime: 0,
    gcTime: 0,
  });
  const mensagens =
    q.data?.pages
      .slice()
      .reverse()
      .flatMap((p) => p.mensagens) ?? [];
  const ultima = mensagens.at(-1)?.id;
  const pendente = mensagens
    .filter((m) => m.administrador !== !!cliente && !m.lido)
    .at(-1)?.id;
  const [abaixo, mostrar] = useState(false);
  const [visivel, ver] = useState(!document.hidden);
  useEffect(() => {
    const atualizar = () => ver(!document.hidden);
    document.addEventListener("visibilitychange", atualizar);
    return () => document.removeEventListener("visibilitychange", atualizar);
  }, []);
  function descer() {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
    fundo.current = true;
    mostrar(false);
  }
  useEffect(() => {
    if (fundo.current) descer();
    else mostrar(true);
  }, [ultima]);
  const leitura = useRef("");
  useEffect(() => {
    if (
      !visivel ||
      abaixo ||
      !pendente ||
      !fundo.current ||
      leitura.current === pendente
    )
      return;
    leitura.current = pendente;
    void apiRequest("POST", url, { lido: pendente })
      .then(() => queryClient.invalidateQueries({ queryKey: ["chat-resumo"] }))
      .catch(() => {
        leitura.current = "";
      });
  }, [visivel, pendente, abaixo, url, q.dataUpdatedAt]);
  return (
    <div className="flex flex-col min-h-0 bg-slate-100 dark:bg-slate-950">
      <div
        ref={lista}
        role="log"
        aria-label="Mensagens"
        onScroll={(e) => {
          const el = e.currentTarget;
          fundo.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
          mostrar(!fundo.current);
        }}
        className="min-h-0 flex-1 overflow-y-auto space-y-3 p-3 sm:p-5"
      >
        {q.hasNextPage && (
          <button
            className="block mx-auto text-xs underline"
            disabled={q.isFetching}
            onClick={async () => {
              const el = lista.current;
              if (!el) return;
              const pos = el.scrollHeight - el.scrollTop;
              await q.fetchNextPage();
              requestAnimationFrame(() => {
                el.scrollTop = el.scrollHeight - pos;
              });
            }}
          >
            Ver mensagens anteriores
          </button>
        )}
        {q.isError ? (
          <p role="alert">
            Falha ao atualizar o chat.{" "}
            <button className="underline" onClick={() => q.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : q.isLoading ? (
          <p>Carregando conversa…</p>
        ) : (
          !mensagens.length && (
            <p className="text-center text-sm text-muted-foreground pt-10">
              Escreva a primeira mensagem, anexe um arquivo ou grave um áudio.
            </p>
          )
        )}
        {mensagens.map((m) => {
          const minha = m.administrador === !!cliente;
          return (
            <article
              key={m.id}
              className={
                "rounded-2xl px-4 py-3 shadow-sm w-fit max-w-[91%] text-sm space-y-2 " +
                (m.vaga_curadoria
                  ? "border border-teal-400 border-l-4 bg-teal-50 text-teal-950 dark:bg-teal-950 dark:text-teal-50 "+(minha?"ml-auto rounded-br-sm":"rounded-bl-sm")
                  : minha
                  ? "ml-auto bg-cyan-900 text-white rounded-br-sm"
                  : "bg-card rounded-bl-sm border")
              }
            >
              {m.urgente && (
                <p className="mb-2 text-xs font-semibold bg-rose-100 text-rose-950 px-2 py-1 rounded">
                  {m.confirmado_em
                    ? "Recebimento confirmado em " + quando(m.confirmado_em)
                    : "Alerta pendente de confirmação"}
                </p>
              )}
              {m.vaga_curadoria && m.processo_curadoria ? (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-2 font-bold text-base">
                    <ClipboardCheck size={20} className="shrink-0" aria-hidden="true"/>
                    Curadoria gratuita solicitada
                  </h3>
                  <p className="text-xs font-semibold">Benefício {m.vaga_curadoria} de 2 · Sem cobrança</p>
                  <p className="rounded-lg bg-white/80 px-3 py-2 text-teal-950 font-semibold tabular-nums [overflow-wrap:anywhere]">
                    <span className="block text-xs font-normal">Processo</span>
                    {cnjRelatorio(m.processo_curadoria)}
                  </p>
                  {m.texto.includes("\n\n") && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                    <strong className="block text-xs">Instruções do cliente</strong>
                    {m.texto.slice(m.texto.indexOf("\n\n")+2)}
                  </p>}
                </div>
              ) : play && m.orcamento ? <p>Registro de atendimento</p> : m.texto && (
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {m.texto}
                </p>
              )}
              {!play && m.orcamento && (
                <Proposta o={m.orcamento} cliente={cliente?.id} />
              )}
              {m.nome && <Arquivo m={m} url={url + sep + "arquivo=" + m.id} />}
              <div className="flex gap-1 items-center justify-end opacity-80 text-[11px]">
                {quando(m.criado)}
                {minha && m.lido && (
                  <span title={"Lida em " + quando(m.lido)} aria-label="Lida">
                    <CheckCheck size={15} />
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {abaixo && (
        <button className="text-xs text-primary bg-card p-1" onClick={descer}>
          Ir para a última mensagem ↓
        </button>
      )}
      <Compor
        url={url}
        enviado={async () => {
          fundo.current = true;
          await Promise.all([
            q.refetch(),
            queryClient.invalidateQueries({ queryKey: ["chat-resumo"] }),
          ]);
          descer();
        }}
      />
    </div>
  );
}
function Arquivo({ m, url }: { m: Msg; url: string }) {
  const [src, set] = useState("");
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  const abrir = useMutation({
    mutationFn: async (baixar: boolean) => {
      const grande=m.tipo==="application/pdf" && m.bytes>LIMITE_COMUM;
      const partes:Blob[]=[];
      for(let i=0;i<(grande?Math.ceil(m.bytes/PARTE):1);i++){
        const r=await apiRequest("GET",grande?url+"&parte="+i:url);
        if(!r.headers.get("content-disposition")?.startsWith("attachment"))throw Error();
        const blob=await r.blob();
        if(grande&&blob.size!==Math.min(PARTE,m.bytes-i*PARTE))throw Error();
        partes.push(blob);
      }
      const link=URL.createObjectURL(grande?new Blob(partes,{type:"application/pdf"}):partes[0]);
      if (!baixar) {
        set(link);
        return;
      }
      const a = document.createElement("a");
      a.href = link;
      a.download = m.nome!;
      a.click();
      setTimeout(() => URL.revokeObjectURL(link), 60000);
    },
  });
  const imagem = m.tipo?.startsWith("image/"),
    audio = m.tipo?.startsWith("audio/");
  return (
    <div className="space-y-2 max-w-full">
      <p className="[overflow-wrap:anywhere] font-medium">
        {m.nome} · {kb(m.bytes)}
      </p>
      {src &&
        (imagem ? (
          <img src={src} alt={m.nome} className="rounded-lg max-h-72" />
        ) : (
          <audio controls src={src} className="w-72 max-w-full" />
        ))}
      <div className="flex gap-3 flex-wrap text-xs">
        {!src && (imagem || audio) && (
          <button
            className="underline"
            disabled={abrir.isPending}
            onClick={() => abrir.mutate(false)}
          >
            {imagem ? "Ver imagem" : "Ouvir áudio"}
          </button>
        )}
        <button
          className="flex items-center gap-1 underline"
          disabled={abrir.isPending}
          onClick={() => abrir.mutate(true)}
        >
          <Download size={14} />
          Baixar
        </button>
      </div>
      {abrir.isError && (
        <p role="alert">Arquivo indisponível. Tente novamente.</p>
      )}
    </div>
  );
}
function Compor({
  url,
  enviado,
}: {
  url: string;
  enviado: () => Promise<void>;
}) {
  const [texto, T] = useState(""),
    [progresso, atualizar] = useState(0),
    [arquivo, F] = useState<File | null>(null),
    [erro, E] = useState(""),
    [gravando, G] = useState(false),
    [segundos, S] = useState(0),
    [previa, P] = useState("");
  const input = useRef<HTMLInputElement>(null),
    gravador = useRef<MediaRecorder | null>(null),
    ativo = useRef(true),
    chave = useRef("");
  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
      const r = gravador.current;
      if (r) {
        r.onstop = null;
        if (r.state !== "inactive") r.stop();
        r.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);
  useEffect(() => {
    if (!gravando) return;
    const timer = setInterval(() => S((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [gravando]);
  useEffect(() => {
    if (segundos >= 180 && gravador.current?.state === "recording")
      gravador.current.stop();
  }, [segundos]);
  useEffect(() => {
    if (!arquivo?.type.startsWith("audio/")) {
      P("");
      return;
    }
    const p = URL.createObjectURL(arquivo);
    P(p);
    return () => URL.revokeObjectURL(p);
  }, [arquivo]);
  function escolher(f: File | null) {
    chave.current = "";
    E("");
    F(null);
    if(!f)return;
    const nome=f.name.toLowerCase();
    const pdf=nome.endsWith(".pdf");
    if(!f.size)return E("O arquivo está vazio.");
    if(!tipos.split(",").some(ext=>nome.endsWith(ext)))return E("Formato não aceito. Escolha PDF, imagem, TXT, DOCX ou áudio.");
    if(f.size>(pdf?LIMITE_PDF:LIMITE_COMUM))return E(pdf?"O PDF ultrapassa 100 MB. Divida os autos em volumes menores.":"Este anexo ultrapassa 3 MB.");
    if(f.name.length>180){
      if(!pdf)return E("Encurte o nome do arquivo para até 180 caracteres.");
      f=new File([f],Array.from(f.name).slice(0,86).join("")+".pdf",{type:"application/pdf"});
    }
    F(f);
  }
  async function gravar() {
    E("");
    S(0);
    G(true);
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!ativo.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw Error();
      const r = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 64000,
      });
      gravador.current = r;
      const partes: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) partes.push(e.data);
      };
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop());
        gravador.current = null;
        G(false);
        const ext = mimeType.includes("webm")
          ? "webm"
          : mimeType.includes("ogg")
            ? "ogg"
            : "m4a";
        escolher(
          new File(partes, "Audio-" + Date.now() + "." + ext, {
            type: mimeType,
          }),
        );
      };
      r.start();
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      G(false);
      E(
        "Não foi possível gravar. Confira a permissão do microfone ou anexe um áudio.",
      );
    }
  }
  const envio = useMutation({
    mutationFn: async () => {
      chave.current ||= crypto.randomUUID();
      if(arquivo && arquivo.size>LIMITE_COMUM){
        atualizar(0);
        const envio=chave.current;
        const tamanho=arquivo.size;
        for(let parte=0;parte*PARTE<tamanho;parte++){
          const bloco=arquivo.slice(parte*PARTE,(parte+1)*PARTE);
          const base64=await ler(new File([bloco],"parte.bin"));
          const resposta=await apiRequest("POST",url,{envio,texto,nome:arquivo.name,tamanho,parte,base64});
          const {completo}=await resposta.json();
          atualizar(Math.min(100,Math.floor((parte+1)*PARTE*100/tamanho)));
          if(completo)return;
        }
        throw Error("Envio incompleto. Tente novamente.");
      }
      const anexo = arquivo
        ? { nome: arquivo.name, base64: await ler(arquivo) }
        : undefined;
      await apiRequest("POST", url, { envio: chave.current, texto, anexo });
    },
    onSuccess: async () => {
      T("");
      escolher(null);
      await enviado();
    },
  });
  const pode = !gravando && !envio.isPending && !!(texto.trim() || arquivo);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pode) envio.mutate();
      }}
      className="border-t bg-card p-3 space-y-2 text-sm"
    >
      {(erro || envio.isError) && (
        <p role="alert" className="text-destructive">
          {erro || envio.error?.message}
        </p>
      )}
      {arquivo && (
        <div className="rounded-lg bg-muted p-2 space-y-1">
          <div className="flex gap-2 items-center">
            <span className="truncate flex-1">
              {arquivo.name} · {kb(arquivo.size)}
            </span>
            <button
              type="button"
              aria-label="Remover anexo"
              disabled={envio.isPending}
              onClick={() => escolher(null)}
            >
              <X size={18} />
            </button>
          </div>
          {envio.isPending && arquivo.size>LIMITE_COMUM && <progress className="w-full" aria-label="Envio do PDF" max={100} value={progresso}/>}
          {previa && <audio controls className="w-full h-10" src={previa} />}
        </div>
      )}
      {gravando && (
        <div className="flex items-center justify-between text-red-700">
          Microfone · {segundos}s / 180s
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (gravador.current?.state === "recording")
                gravador.current.stop();
            }}
          >
            <Square className="size-4 mr-1" />
            Parar
          </Button>
        </div>
      )}
      <div className="flex gap-1 items-center">
        <input
          type="file"
          className="hidden"
          ref={input}
          aria-label="Arquivo do chat"
          accept={tipos}
          onChange={(e) => {
            escolher(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <Button
          size="icon"
          variant="ghost"
          type="button"
          aria-label="Anexar arquivo"
          disabled={gravando || envio.isPending}
          onClick={() => input.current?.click()}
        >
          <Paperclip size={18} />
        </Button>
        <textarea
          className="resize-none border rounded-xl bg-background px-3 py-2 flex-1 min-w-0"
          placeholder="Mensagem"
          aria-label="Mensagem"
          rows={2}
          maxLength={5000}
          value={texto}
          disabled={envio.isPending}
          onChange={(e) => {
            chave.current = "";
            T(e.target.value);
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (pode) envio.mutate();
            }
          }}
        />
        <Button
          size="icon"
          type="button"
          variant="ghost"
          aria-label="Gravar áudio"
          disabled={gravando || envio.isPending || !!arquivo}
          onClick={gravar}
        >
          <Mic size={19} />
        </Button>
        <Button
          size="icon"
          type="submit"
          aria-label="Enviar mensagem"
          disabled={!pode}
        >
          <Send size={17} />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {envio.isPending
          ? arquivo && arquivo.size>LIMITE_COMUM ? "Enviando PDF · "+progresso+"%" : "Enviando…"
          : "PDF até 100 MB · Imagem, TXT, Word (.docx) ou áudio até 3 MB"}
      </p>
    </form>
  );
}
