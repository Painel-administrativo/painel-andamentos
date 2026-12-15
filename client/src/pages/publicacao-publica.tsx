import {dataPrazoManual} from "@shared/prazo-manual";
import {calcularDatasPrazo, calcularFimPrazo, formatarBR as formatarPrazoBR, diaSemanaBR as diaPrazoBR} from "@shared/prazos";
// Página pública isolada de uma publicação — usada nos links do WhatsApp.
// Rota: /#/pub/:idToken   (ex.: /#/pub/1234-abc123)
//
// Design deliberadamente minimalista:
// - Não mostra sidebar, lista de outros processos, ou qualquer link pro painel.
// - Não revela existência de outras publicações.
// - Se token inválido ou id inexistente: 404 amigável, sem pista.

import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { formatarCNJ } from "@/lib/cnj";

const API_BASE = "";

interface PublicacaoPublica {
  calendario?: {feriados:string[],suspensoes:string[]}|null;
  id: number;
  processoApelido: string | null;
  processoNumero: string;
  tipoDocumento: string | null;
  nomeOrgao: string | null;
  dataDisponibilizacao: string;
  texto: string | null;
  anotacao: string | null;
  prazoManual?: string | null;
  prazoDias: number | null;
  prazoTipo: "uteis" | "corridos" | null;
}

function formatarData(iso: string): string {
  const s = iso.slice(0, 10);
  const [ano, mes, dia] = s.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function limparTexto(t: string | null): string {
  if (!t) return "";
  return t
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&([a-zA-Z]+);/g, (m) => m) // deixa as demais como estão
    .trim();
}

// ---------- página ----------

export default function PublicacaoPublica() {
  const [, params] = useRoute<{ idToken: string }>("/pub/:idToken");
  const [pub, setPub] = useState<PublicacaoPublica | null>(null);

  const [estado, setEstado] = useState<"carregando" | "ok" | "nao_encontrada" | "erro">(
    "carregando"
  );

  useEffect(() => {
    const raw = params?.idToken || "";
    const sep = raw.lastIndexOf("-");
    if (sep < 1 || sep === raw.length - 1) {
      setEstado("nao_encontrada");
      return;
    }
    const idStr = raw.slice(0, sep);
    const token = raw.slice(sep + 1);
    const id = parseInt(idStr, 10);
    if (!Number.isFinite(id) || id <= 0 || !token) {
      setEstado("nao_encontrada");
      return;
    }

    (async () => {
      try {
        const respPub = await fetch(`${API_BASE}/api/publicacoes/${id}/publica?token=${encodeURIComponent(token)}`);
        if (respPub.status === 404) {
          setEstado("nao_encontrada");
          return;
        }
        if (!respPub.ok) {
          setEstado("erro");
          return;
        }
        const dados = (await respPub.json()) as PublicacaoPublica;
        setPub(dados);
        setEstado("ok");
      } catch {
        setEstado("erro");
      }
    })();
  }, [params?.idToken]);

  // ---------- render ----------

  if (estado === "carregando") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-sm text-muted-foreground">Carregando…</div>
      </div>
    );
  }

  if (estado === "nao_encontrada") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-2">
          <div className="text-lg font-medium text-foreground">Publicação não encontrada</div>
          <div className="text-sm text-muted-foreground">
            O link pode estar incorreto ou ter expirado.
          </div>
        </div>
      </div>
    );
  }

  if (estado === "erro" || !pub) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-2">
          <div className="text-lg font-medium text-foreground">Não foi possível carregar</div>
          <div className="text-sm text-muted-foreground">Tente novamente em alguns instantes.</div>
        </div>
      </div>
    );
  }

  const feriados = new Set(pub.calendario?.feriados);
  const suspensoes = new Set(pub.calendario?.suspensoes);
  const datasPrazo = pub.calendario ? calcularDatasPrazo(pub.dataDisponibilizacao, feriados, suspensoes) : null;
  const cnj = formatarCNJ(pub.processoNumero);
  const texto = limparTexto(pub.texto);
  const anotacao = (pub.anotacao || "").trim();

  let fimPrazoStr: string | null = null;
  if (datasPrazo && pub.prazoDias && pub.prazoTipo) {
    const fim = calcularFimPrazo(datasPrazo.inicio, pub.prazoDias, pub.prazoTipo, feriados, suspensoes);
    if (fim) {
      fimPrazoStr = `${formatarPrazoBR(fim)} (${diaPrazoBR(fim)})`;
    }
  }

  const manual = dataPrazoManual(pub.prazoManual);
  if (manual) fimPrazoStr = `${formatarPrazoBR(manual)} (${diaPrazoBR(manual)})`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-2xl mx-auto px-4 py-8 md:py-12 space-y-6">
        {/* Cabeçalho: apelido em destaque, CNJ como legenda */}
        <header className="space-y-1 border-b border-border pb-4">
          <h1 className="text-xl md:text-2xl font-semibold leading-tight">
            {pub.processoApelido || cnj}
          </h1>
          {pub.processoApelido && (
            <div className="text-xs font-mono text-muted-foreground">{cnj}</div>
          )}
        </header>

        {/* Metadados do documento */}
        <section className="space-y-1 text-sm">
          <div>
            <span className="text-muted-foreground">Documento: </span>
            <span className="font-medium">{pub.tipoDocumento || "Publicação"}</span>
          </div>
          {pub.nomeOrgao && (
            <div>
              <span className="text-muted-foreground">Órgão: </span>
              <span>{pub.nomeOrgao}</span>
            </div>
          )}
          <div>
            <span className="text-muted-foreground">Disponibilizada em: </span>
            <span>{formatarData(pub.dataDisponibilizacao)}</span>
          </div>
          {!datasPrazo && <p>Não foi possível calcular o prazo automático. Confira o calendário do tribunal.</p>}
          {datasPrazo && (
            <>
              <div>
                <span className="text-muted-foreground">Publicada em: </span>
                <span>{formatarData(datasPrazo.publicacao.toISOString())}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Prazo começa em: </span>
                <span className="font-medium">
                  {formatarData(datasPrazo.inicio.toISOString())} ({diaPrazoBR(datasPrazo.inicio)})
                </span>
              </div>
            </>
          )}
          {fimPrazoStr && (
            <div>
              <span className="text-muted-foreground">Prazo termina em: </span>
              <span className="font-medium">{fimPrazoStr}</span>
              <span className="text-muted-foreground text-xs ml-1">
                {manual ? "(ajuste manual)" : `(${pub.prazoDias} dias ${pub.prazoTipo})`}
              </span>
            </div>
          )}
        </section>

        {/* Anotação (curadoria do escritório) */}
        {anotacao && (
          <section className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Observações do escritório
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed p-3 rounded-md bg-muted/40 border border-border">
              {anotacao}
            </div>
          </section>
        )}

        {/* Texto integral */}
        {texto && (
          <section className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Texto integral da publicação
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed font-serif text-foreground/90">
              {texto}
            </div>
          </section>
        )}

        <footer className="pt-6 text-center text-xs text-muted-foreground border-t border-border">
          Painel de Andamentos · {new Date().getFullYear()}
        </footer>
      </div>
    </div>
  );
}
