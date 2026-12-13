import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, FileDown } from "lucide-react";
import { LIMITE_CARTEIRA } from "@shared/portal";
import { cnjRelatorio } from "@shared/relatorios";
import type { Entrada } from "@/lib/lote";
import { Button } from "./ui/button";

export function ImportarCarteira({
  processos,
  ocupado,
  enviar,
}: {
  processos: { numero: string }[];
  ocupado: boolean;
  enviar: (itens: { numero: string; apelido: string }[]) => Promise<number>;
}) {
  const [aberto, abrir] = useState(false),
    [lendo, ler] = useState(false),
    [dados, definir] = useState<Entrada[]>([]),
    [removidos, remover] = useState(new Set<number>()),
    [erro, alertar] = useState(""),
    [sucesso, avisar] = useState("");
  const vagas = Math.max(0, LIMITE_CARTEIRA - processos.length);
  const leitor = useRef<Worker | null>(null);
  useEffect(() => () => leitor.current?.terminate(), []);
  const previa = useMemo(() => {
    const existentes = new Set(
        processos.map((p) => p.numero.replace(/\D/g, "")),
      ),
      vistos = new Set<string>();
    return dados.map((item) => {
      const problema =
        item.problema ||
        (existentes.has(item.numero)
          ? "Já cadastrado"
          : vistos.has(item.numero)
            ? "Repetido no arquivo"
            : "");
      if (!problema) vistos.add(item.numero);
      return { ...item, problema };
    });
  }, [dados, processos]);
  const selecionados = previa.filter(
    (e, i) => !e.problema && !removidos.has(i),
  );
  function arquivo(file?: File) {
    definir([]);
    remover(new Set());
    alertar("");
    avisar("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024)
      return alertar(
        "Arquivo acima de 5 MB. Divida a lista e tente novamente.",
      );
    ler(true);
    try {
      const worker = new Worker(
        new URL("../lib/lote.worker.ts", import.meta.url),
        { type: "module" },
      );
      leitor.current = worker;
      const fim = () => {
        worker.terminate();
        clearTimeout(timer);
        ler(false);
      };
      const timer = setTimeout(() => {
        fim();
        alertar("Tempo de leitura excedido. Tente um arquivo menor.");
      }, 15000);
      worker.onerror = () => {
        fim();
        alertar("Não foi possível abrir o arquivo. Tente CSV ou TXT.");
      };
      worker.onmessage = ({ data }) => {
        fim();
        if (data.erro) alertar(data.erro);
        else definir(data.entradas);
      };
      worker.postMessage(file);
    } catch {
      ler(false);
      alertar("Não foi possível iniciar a leitura. Atualize a página.");
    }
  }
  async function importar() {
    alertar("");
    try {
      const n = await enviar(
        selecionados.map(({ numero, apelido }) => ({ numero, apelido })),
      );
      avisar(
        n === 0
          ? "Todos os números já estão cadastrados."
          : n === 1
            ? "1 processo cadastrado."
            : n + " processos cadastrados.",
      );
      definir([]);
      abrir(false);
    } catch (e) {
      alertar(
        e instanceof Error
          ? e.message
          : "Falha ao importar. Confira a carteira antes de tentar novamente.",
      );
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <p className="text-sm font-medium">
          {processos.length} de {LIMITE_CARTEIRA} processos ·{" "}
          {vagas === 0
            ? "Limite atingido"
            : vagas === 1
              ? "1 vaga disponível"
              : vagas + " vagas disponíveis"}
        </p>
        <Button
          variant="outline"
          disabled={ocupado || lendo || (!vagas && !aberto)}
          aria-expanded={aberto}
          onClick={() => {
            abrir(!aberto);
            avisar("");
          }}
        >
          <Upload className="mr-2 size-4" />
          {aberto ? "Fechar importação" : "Importar em lote"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Processos pausados também contam no limite.
      </p>
      {sucesso && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {sucesso}
        </p>
      )}
      {aberto && (
        <section className="space-y-4 p-4 rounded-xl border bg-card text-sm">
          <h3 className="font-semibold text-lg">Importar processos</h3>
          <p>
            Na primeira aba da planilha, use as colunas CNJ e Apelido
            (opcional). Formate o CNJ como texto para preservar os 20 dígitos.
            Em Word ou TXT, use um número por linha.
          </p>
          <a
            className="inline-flex gap-2 items-center text-primary underline"
            download="modelo-prazzo.csv"
            href="data:text/csv;charset=utf-8,%EF%BB%BFCNJ%3BApelido%0D%0A"
          >
            <FileDown size={16} />
            Baixar modelo CSV
          </a>
          <label className="block rounded-lg border border-dashed p-4 bg-muted/40">
            Excel (.xlsx ou .xls), CSV, Word (.docx) ou TXT · Até 5 MB
            <input
              type="file"
              className="block w-full min-w-0 mt-2 file:mr-2 file:rounded-md file:border-0 file:bg-primary file:text-primary-foreground file:px-3 file:py-2"
              accept=".xlsx,.xls,.csv,.docx,.txt"
              disabled={ocupado || lendo}
              onChange={(e) => {
                arquivo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-muted-foreground text-xs">
            O arquivo fica no seu dispositivo. Apenas os números e apelidos
            selecionados serão enviados após a confirmação.
          </p>
          {lendo && <p role="status">Conferindo números…</p>}
          {!!previa.length && (
            <>
              <div className="flex flex-wrap gap-3 items-center justify-between">
                <strong>
                  Prévia · {selecionados.length} selecionados ·{" "}
                  {previa.filter((i) => i.problema).length} ignorados
                </strong>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={ocupado}
                  onClick={() =>
                    remover(
                      selecionados.length
                        ? new Set(previa.map((_, i) => i))
                        : new Set(),
                    )
                  }
                >
                  {selecionados.length
                    ? "Limpar seleção"
                    : "Selecionar válidos"}
                </Button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y rounded-lg border">
                {previa.map((r, i) => (
                  <label key={i} className="flex items-start p-3 gap-3">
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={ocupado || !!r.problema}
                      checked={!r.problema && !removidos.has(i)}
                      onChange={() => {
                        const itens = new Set(removidos);
                        if (itens.has(i)) itens.delete(i);
                        else itens.add(i);
                        remover(itens);
                      }}
                    />
                    <span className="min-w-0">
                      <span className="text-xs text-muted-foreground">
                        Linha {r.linha}
                      </span>
                      <span className="block font-medium">
                        {cnjRelatorio(r.numero)}{" "}
                        {r.apelido && " · " + r.apelido}
                      </span>
                      {r.problema && (
                        <span className="text-destructive">{r.problema}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {selecionados.length > vagas && (
                <p role="alert" className="text-destructive">
                  Desmarque {selecionados.length - vagas} para respeitar o
                  limite. Nenhum processo foi enviado.
                </p>
              )}
              <Button
                disabled={
                  ocupado || !selecionados.length || selecionados.length > vagas
                }
                onClick={importar}
              >
                {ocupado
                  ? "Aguarde…"
                  : "Confirmar importação (" + selecionados.length + ")"}
              </Button>
            </>
          )}
          {erro && (
            <p role="alert" className="text-destructive">
              {erro}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
