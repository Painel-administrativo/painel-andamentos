const empresa = "Cesar Heitor Rodrigues de Faria, Editor Ltda.";

/** Rodapé com a identificação da empresa responsável pelo PRAZZO. */
export function Empresa() {
  return (
    <footer
      aria-label="Empresa responsável"
      className="mt-auto border-t border-border/70 bg-background/60 px-4 py-5 text-center text-xs text-muted-foreground"
    >
      <p className="leading-relaxed text-balance">
        <strong className="font-semibold text-foreground">PRAZZO</strong> é um produto da{" "}
        {empresa} · CNPJ <span className="tabular-nums">07.994.885/0001-30</span>
      </p>
    </footer>
  );
}
