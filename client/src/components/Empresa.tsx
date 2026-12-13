import { Building2, ChevronDown } from "lucide-react";

const empresa = "Cesar Heitor Rodrigues de Faria, Editor Ltda.";
const dados = [
  ["Razão social", empresa],
  ["CNPJ", "07.994.885/0001-30"],
  ["Situação cadastral", "Ativa"],
  ["Data de abertura", "20/04/2006"],
  ["Natureza jurídica", "Sociedade Simples Limitada"],
];

export function Empresa() {
  return (
    <aside
      aria-label="Empresa responsável"
      className="border-b bg-card/70 px-3 py-1.5 text-center text-xs sm:text-sm text-muted-foreground backdrop-blur"
    >
      <details className="group">
        <summary className="flex flex-col items-center justify-center gap-1 lg:flex-row lg:gap-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span className="leading-snug text-balance">
            O <strong className="text-foreground">PRAZZO</strong> é um produto
            da <span className="font-medium text-foreground">{empresa}</span>
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            CNPJ 07.994.885/0001-30
          </span>
          <span className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-full px-3 py-0.5 font-medium text-primary hover:bg-accent transition-colors focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
            <Building2 size={16} aria-hidden="true" />
            Dados da empresa
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="transition-transform group-open:rotate-180"
            />
          </span>
        </summary>
        <dl className="mt-3 mx-auto max-w-xl mb-2 divide-y rounded-xl border bg-card px-5 text-left text-sm shadow-md">
          {dados.map(([nome, valor]) => (
            <div
              key={nome}
              className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]"
            >
              <dt className="text-muted-foreground">{nome}</dt>
              <dd className="font-medium text-card-foreground">{valor}</dd>
            </div>
          ))}
        </dl>
      </details>
    </aside>
  );
}
