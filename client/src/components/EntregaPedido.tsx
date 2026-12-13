import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "./ui/alert-dialog";
import { Paperclip, Download, FileText, Send } from "lucide-react";
import { cnjRelatorio } from "@shared/relatorios";
type Pedido = {
  id: string;
  nome: string;
  numero: string;
  arquivo_nome?: string;
  arquivo_bytes?: number;
  entregue?: string;
};
function tamanho(n: number) {
  return n < 1048576
    ? Math.ceil(n / 1024) + " KB"
    : (n / 1048576).toFixed(1).replace(".", ",") + " MB";
}
export function ler(f: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(Error("Falha ao ler o arquivo. Selecione novamente."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(f);
  });
}
export function EntregaPedido({
  pedido,
  cliente,
  url,
  live,
}: {
  pedido: Pedido;
  cliente: string;
  url: string;
  live: boolean;
}) {
  const [arquivo, selecionar] = useState<File | null>(null),
    [texto, escrever] = useState(""),
    [aberto, abrir] = useState(false),
    [erro, avisar] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const m = useMutation({
    mutationFn: async () => {
      const documento = arquivo
        ? { nome: arquivo.name, base64: await ler(arquivo) }
        : undefined;
      await apiRequest("POST", url, {
        acao: "entregar",
        id: pedido.id,
        resposta: texto.trim(),
        documento,
        live,
      });
    },
    onSuccess: async () => {
      abrir(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [url] }),
        queryClient.invalidateQueries({ queryKey: ["catalogo"] }),
      ]);
    },
  });
  function escolher(f?: File) {
    avisar("");
    selecionar(null);
    if (!f) return;
    if (
      !/\.(docx|pdf)$/i.test(f.name) ||
      f.name.length > 180 ||
      f.size > 3145728 ||
      !f.size
    ) {
      avisar(
        "Escolha um arquivo .docx ou .pdf de até 3 MB, com nome de até 180 caracteres.",
      );
      return;
    }
    selecionar(f);
  }
  return (
    <section className="border rounded-xl bg-muted/30 p-4 space-y-3 text-sm">
      <h4 className="font-semibold">Entrega do serviço</h4>
      <p className="text-muted-foreground">
        Anexe a minuta em Word (.docx) ou PDF de até 3 MB. Você também pode
        enviar apenas uma mensagem.
      </p>
      <input
        ref={input}
        className="hidden"
        type="file"
        accept=".docx,.pdf"
        aria-label="Documento da entrega"
        onChange={(e) => {
          escolher(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {arquivo ? (
        <div className="flex flex-wrap items-center gap-2 border rounded-lg bg-card p-3">
          <FileText className="size-5 text-primary" />
          <span className="flex-1 min-w-0 break-words">
            {arquivo.name} · {tamanho(arquivo.size)}
          </span>
          <Button size="sm" variant="ghost" onClick={() => escolher()}>
            Remover
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => input.current?.click()}>
          <Paperclip className="size-4 mr-2" />
          Anexar documento
        </Button>
      )}
      {erro && (
        <p role="alert" className="text-destructive">
          {erro}
        </p>
      )}
      <label className="block">
        Mensagem ao cliente{arquivo ? " (opcional)" : ""}
        <textarea
          value={texto}
          onChange={(e) => escrever(e.target.value)}
          className="border rounded-lg w-full p-3 bg-background mt-1"
          placeholder="Orientações sobre a entrega"
          rows={4}
          maxLength={50000}
        />
      </label>
      <Button
        disabled={!!erro || (!arquivo && !texto.trim()) || m.isPending}
        onClick={() => {
          m.reset();
          abrir(true);
        }}
      >
        Revisar entrega
      </Button>
      <AlertDialog
        open={aberto}
        onOpenChange={(v) => {
          if (!m.isPending) abrir(v);
        }}
      >
        <AlertDialogContent className="w-[94vw] rounded-xl max-h-[90dvh] overflow-y-auto grid-cols-1">
          <AlertDialogTitle>Confirmar entrega</AlertDialogTitle>
          <AlertDialogDescription>
            Confira o destinatário e o conteúdo. O pedido será concluído e a
            entrega ficará disponível na aba Pedidos do cliente.
          </AlertDialogDescription>
          <div className="p-4 rounded-xl bg-muted text-sm space-y-2 break-words">
            <p className="font-semibold">{cliente}</p>
            <p>
              {pedido.nome} · {cnjRelatorio(pedido.numero)}
            </p>
            {arquivo && (
              <p className="font-medium border-t pt-2">
                {arquivo.name} · {tamanho(arquivo.size)}
              </p>
            )}
            {texto.trim() && (
              <p className="whitespace-pre-wrap max-h-44 overflow-y-auto">
                {texto}
              </p>
            )}
          </div>
          {m.isError && (
            <p role="alert" className="text-sm text-destructive">
              {m.error.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2 justify-end">
            <AlertDialogCancel className="mt-0" disabled={m.isPending}>
              Voltar
            </AlertDialogCancel>
            <Button disabled={m.isPending} onClick={() => m.mutate()}>
              <Send className="size-4 mr-2" />
              {m.isPending ? "Enviando…" : "Entregar ao cliente"}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
export function DocumentoEntregue({
  recebido = false,
  pedido,
  url,
}: {
  pedido: Pedido;
  recebido?: boolean;
  url: string;
}) {
  const m = useMutation({
    mutationFn: async () => {
      const link =
        url +
        (url.includes("?") ? "&" : "?") +
        "documento=" +
        encodeURIComponent(pedido.id) +
        (recebido ? "&origem=cliente" : "");
      const res = await apiRequest("GET", link);
      if (!res.headers.get("Content-Disposition")?.startsWith("attachment"))
        throw Error();
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = pedido.arquivo_nome!;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  });
  return (
    <div className="border rounded-xl p-4 flex flex-wrap gap-3 items-center bg-muted/40">
      <FileText className="size-6 text-primary" />
      <div className="min-w-0 flex-auto">
        <p className="font-semibold break-words">{pedido.arquivo_nome}</p>
        <p className="text-sm text-muted-foreground">
          {tamanho(pedido.arquivo_bytes!)} ·{" "}
          {recebido
            ? "Documento enviado pelo cliente"
            : "Entregue em " +
              new Date(pedido.entregue!).toLocaleDateString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}
        </p>
      </div>
      <Button disabled={m.isPending} onClick={() => m.mutate()}>
        <Download className="size-4 mr-2" />
        {m.isPending
          ? "Baixando…"
          : recebido
            ? "Baixar anexo"
            : "Baixar documento"}
      </Button>
      {m.isError && (
        <p role="alert">
          Não foi possível baixar. Atualize a página e tente novamente.
        </p>
      )}
    </div>
  );
}
