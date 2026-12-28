const empresa = "Cesar Heitor Rodrigues de Faria, Editor Ltda.";

export function Documentos() {
  return (
    <nav aria-label="Documentos do PRAZZO" className="flex flex-wrap justify-center gap-x-5 gap-y-2 py-2 text-sm font-medium text-foreground">
      <a className="underline underline-offset-4" href="/privacidade.html" target="_blank" rel="noopener noreferrer">Política de Privacidade</a>
      <a className="underline underline-offset-4" href="/termos.html" target="_blank" rel="noopener noreferrer">Termos de Uso</a>
      <a className="underline underline-offset-4" href="/excluir-conta.html">Excluir minha conta</a>
    </nav>
  );
}

/** Rodapé com a identificação da empresa responsável pelo PRAZZO. */
export function Empresa() {
  return (
    <footer
      aria-label="Empresa responsável"
      className="mt-auto border-t border-border/70 bg-background/60 px-6 pt-5 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.25rem))] text-center text-xs sm:text-sm text-muted-foreground"
    >
      <p className="leading-relaxed text-balance">
        O <strong className="font-semibold text-foreground">PRAZZO</strong> é um produto da{" "}
        Editora Cesar Faria. <span className="whitespace-nowrap">CNPJ <span className="tabular-nums">07.994.885/0001-30</span></span>
      </p>
      <Documentos />
      <details className="mt-1">
        <summary className="mx-auto w-fit cursor-pointer hover:underline">
          Dados da empresa
        </summary>
        <p className="mt-1">Razão social · {empresa}</p>
      </details>
    </footer>
  );
}
