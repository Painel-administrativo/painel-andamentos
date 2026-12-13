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
    <footer className="border-t bg-background px-5 py-6 text-center text-sm text-muted-foreground">
      <p className="leading-relaxed">
        O <strong className="text-foreground">PRAZZO</strong> é um produto da{" "}
        <span className="font-medium text-foreground">{empresa}</span>
      </p>
      <p className="mt-1 text-xs tabular-nums">CNPJ 07.994.885/0001-30</p>
      <details className="group mx-auto mt-2 max-w-xl">
        <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2 font-medium text-primary hover:bg-muted focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
          <Building2 size={16} aria-hidden="true" />
          Dados da empresa
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
        </summary>
        <dl className="mt-3 divide-y rounded-xl border bg-card px-5 text-left">
          {dados.map(([nome, valor]) => (
            <div key={nome} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
              <dt>{nome}</dt>
              <dd className="font-medium text-card-foreground">{valor}</dd>
            </div>
          ))}
        </dl>
      </details>
    </footer>
  );
}
