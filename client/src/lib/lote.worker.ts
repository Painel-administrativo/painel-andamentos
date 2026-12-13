import { read, utils } from "@e965/xlsx";
import { unzipSync, strFromU8 } from "fflate";
import { lerLinhas } from "./lote";

self.onmessage = async ({ data: file }: { data: File }) => {
  try {
    const tipo = file.name.split(".").pop()?.toLowerCase();
    const bytes = new Uint8Array(await file.arrayBuffer());
    let linhas: string[][] = [];
    const planilha = tipo === "xlsx" || tipo === "xls" || tipo === "csv";
    let texto = "";
    if (tipo === "docx" || tipo === "xlsx") {
      let total = 0;
      const parts = unzipSync(bytes, {
        filter(f) {
          total += f.originalSize;
          if (total > 24000000)
            throw Error(
              "Documento muito grande. Exporte uma cópia em CSV ou TXT.",
            );
          return tipo === "docx" && f.name === "word/document.xml";
        },
      });
      if (tipo === "docx") {
        if (!parts["word/document.xml"])
          throw Error("Documento Word inválido.");
        texto = strFromU8(parts["word/document.xml"])
          .replace(/<w:(tab|br)\b[^>]*\/>/g, "\t")
          .replace(/<\/w:p>/g, "\n")
          .replace(/<[^>]+>/g, "")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
      }
    } else if (tipo === "csv" || tipo === "txt") {
      try {
        texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        texto = new TextDecoder("windows-1252").decode(bytes);
      }
    } else if (tipo !== "xls")
      throw Error("Formato não aceito. Use XLSX, XLS, CSV, DOCX ou TXT.");
    if (planilha) {
      const livro = read(tipo === "csv" ? texto : bytes, {
        type: tipo === "csv" ? "string" : "array",
        raw: true,
        sheets: 0,
        sheetRows: 5001,
        cellFormula: false,
        cellHTML: false,
      });
      const aba = livro.Sheets[livro.SheetNames[0]];
      if (!aba?.["!ref"]) throw Error("A primeira aba está vazia.");
      const area = utils.decode_range(aba["!fullref"] || aba["!ref"]);
      if (area.e.r >= 5000 || area.e.c >= 100)
        throw Error("Use uma planilha com até 5.000 linhas e 100 colunas.");
      linhas = utils.sheet_to_json<string[]>(aba, {
        header: 1,
        raw: false,
        defval: "",
        blankrows: true,
        range: 0,
      });
    } else linhas = texto.split(/\r\n?|\n/).map((l) => [l]);
    if (linhas.length > 5000)
      throw Error("Divida o documento em arquivos de até 5.000 linhas.");
    self.postMessage({ entradas: lerLinhas(linhas, planilha) });
  } catch (e) {
    self.postMessage({
      erro:
        e instanceof Error &&
        /^(Divida|Documento|Nenhum|Use uma|Formato|A primeira)/.test(e.message)
          ? e.message
          : "Não foi possível ler o arquivo. Confira o formato ou exporte como CSV ou TXT.",
    });
  }
};
