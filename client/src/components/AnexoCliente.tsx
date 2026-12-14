import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Paperclip } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "./ui/button";
import { ler } from "./EntregaPedido";

export function erroAnexo(f: File | null) {
  if (!f) return "";
  if (
    !/\.(docx|pdf)$/i.test(f.name) ||
    f.name.length > 180 ||
    !f.size ||
    f.size > 3145728
  )
    return "Selecione um Word (.docx) ou PDF de até 3 MB, com nome de até 180 caracteres.";
  return "";
}
export function AnexoCliente({
  arquivo,
  orcamento = false,
  selecionar,
}: {
  arquivo: File | null;
  orcamento?: boolean;
  selecionar: (f: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-dashed bg-muted/30 p-4 space-y-2 text-sm">
      <p className="font-medium">Documento para o atendimento</p>
      <p className="text-muted-foreground">
        Opcional · Um arquivo Word (.docx) ou PDF de até 3 MB.{" "}
        {orcamento
          ? "Ao solicitar um orçamento, o arquivo será enviado no chat para avaliação. Na compra com preço fixo, ele será liberado após o pagamento."
          : "Disponível para o atendimento após o pagamento."}
      </p>
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label="Documento para o atendimento"
        accept=".pdf,.docx"
        onChange={(e) => {
          selecionar(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {arquivo ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-words min-w-0">
            {arquivo.name} · {Math.ceil(arquivo.size / 1024)} KB
          </span>
          <Button size="sm" variant="outline" onClick={() => selecionar(null)}>
            Remover
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => input.current?.click()}>
          <Paperclip className="size-4 mr-2" />
          Anexar documento
        </Button>
      )}
      {erroAnexo(arquivo) && (
        <p role="alert" className="text-destructive">
          {erroAnexo(arquivo)}
        </p>
      )}
    </div>
  );
}
export function ComplementarPedido({
  id,
  url,
  live,
}: {
  id: string;
  url: string;
  live: boolean;
}) {
  const [arquivo, selecionar] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: async () => {
      if (!arquivo) throw Error("Selecione um arquivo.");
      await apiRequest("POST", url, {
        acao: "anexar-pedido",
        live,
        id,
        documento: { nome: arquivo.name, base64: await ler(arquivo) },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [url] }),
  });
  return (
    <details className="py-2 space-y-3 text-sm">
      <summary className="font-medium text-primary cursor-pointer">
        Enviar documento ao atendimento
      </summary>
      <fieldset
        disabled={m.isPending || m.isSuccess}
        className="min-w-0 space-y-2"
      >
        <AnexoCliente
          arquivo={arquivo}
          selecionar={(f) => {
            selecionar(f);
            m.reset();
          }}
        />
        {arquivo && !erroAnexo(arquivo) && (
          <>
            <p>
              Confira o arquivo antes de enviar. Ele ficará vinculado a este
              pedido e não poderá ser substituído.
            </p>
            <Button onClick={() => m.mutate()}>
              {m.isPending ? "Enviando…" : "Enviar documento"}
            </Button>
          </>
        )}
      </fieldset>
      {m.isError && (
        <p role="alert" className="text-destructive">
          {m.error.message}
        </p>
      )}
      {m.isSuccess && <p role="status">Documento enviado.</p>}
    </details>
  );
}
