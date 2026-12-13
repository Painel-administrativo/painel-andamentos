import { numeroPortal, tribunalPortal } from "@shared/portal";

export type Entrada = {
  linha: number;
  numero: string;
  apelido: string;
  problema?: string;
};
const padrao =
  /(?<!\d)\d{7}\s*[-–—]?\s*\d{2}\s*\.?\s*\d{4}\s*\.?\s*\d\s*\.?\s*\d{2}\s*\.?\s*\d{4}(?!\d)/g;
export function lerLinhas(linhas: string[][], planilha: boolean) {
  const entradas: Entrada[] = [];
  let coluna = -1;
  let colunaNome = -1;
  for (let i = 0; i < linhas.length; i++) {
    const celulas = linhas[i].map((v) => String(v ?? "").trim());
    if (!celulas.some(Boolean)) continue;
    const header = celulas.map((c) =>
      c
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase(),
    );
    const indice = header.findIndex((c) =>
      /^(numero( do)?( processo)?( cnj)?|processo( cnj)?|cnj|n[.º°o]* (do )?processo)$/.test(
        c,
      ),
    );
    if (planilha && indice >= 0 && !celulas.some((c) => /\d{7}/.test(c))) {
      coluna = indice;
      colunaNome = header.findIndex((c) =>
        /^(apelido|nome|identificacao)$/.test(c),
      );
      continue;
    }
    const texto = coluna >= 0 ? celulas[coluna] || "" : celulas.join(" | ");
    const encontrados = texto.match(padrao) || [];
    if (!encontrados.length) {
      if (planilha || /\d{5}/.test(texto))
        entradas.push({
          linha: i + 1,
          numero: texto.slice(0, 45),
          apelido: "",
          problema: "CNJ ausente ou incompleto",
        });
      continue;
    }
    for (const valor of encontrados) {
      const n = numeroPortal(valor);
      const apelido =
        colunaNome >= 0
          ? celulas[colunaNome] || ""
          : planilha &&
              coluna < 0 &&
              celulas.length === 2 &&
              celulas[0].includes(valor)
            ? celulas[1]
            : !planilha && encontrados.length === 1 && texto.startsWith(valor)
              ? texto.slice(valor.length).match(/^\s*[;\t|]\s*(.+)$/)?.[1] || ""
              : "";
      const problema = !n
        ? "CNJ inválido"
        : !tribunalPortal(n)
          ? "Tribunal não atendido"
          : apelido.length > 200
            ? "Apelido acima de 200 caracteres"
            : undefined;
      entradas.push({ linha: i + 1, numero: n || valor, apelido, problema });
      if (entradas.length > 5000)
        throw Error("Divida a lista em arquivos de até 5.000 registros.");
    }
  }
  if (!entradas.length)
    throw Error("Nenhum número CNJ encontrado. Confira o conteúdo do arquivo.");
  return entradas;
}
