import { unzipSync } from "fflate";
import { z } from "zod";
const dados = z
  .object({
    id: z.string().uuid(),
    resposta: z.string().trim().max(50000).default(""),
    documento: z
      .object({
        nome: z
          .string()
          .trim()
          .min(5)
          .max(180)
          .regex(
            /^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+\.(pdf|docx)$/i,
          ),
        base64: z.string().min(4).max(4194304),
      })
      .optional(),
  })
  .refine((v) => !!v.resposta || !!v.documento);
function validarWord(bytes: Buffer) {
  try {
    let total = 0,
      entradas = 0;
    const arquivos = unzipSync(bytes, {
      filter: (f) => {
        if (++entradas > 3000 || /vbaProject\.bin$/i.test(f.name))
          throw Error();
        if (!["[Content_Types].xml", "word/document.xml"].includes(f.name))
          return false;
        total += f.originalSize;
        if (total > 16 * 1024 * 1024) throw Error();
        return true;
      },
    });
    return (
      !!arquivos["word/document.xml"]?.length &&
      Buffer.from(arquivos["[Content_Types].xml"]).includes(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
      )
    );
  } catch {
    return false;
  }
}
export function validarEntrega(body: unknown) {
  const v = dados.safeParse(body);
  if (!v.success) return null;
  const { id, resposta, documento } = v.data;
  if (!documento) return { id, resposta, nome: null, arquivo: null };
  const { nome, base64 } = documento;
  const arquivo = Buffer.from(base64, "base64");
  if (arquivo.toString("base64") !== base64 || arquivo.length > 3145728)
    return null;
  const ok = nome.toLowerCase().endsWith(".pdf")
    ? arquivo.subarray(0, 5).equals(Buffer.from("%PDF-")) &&
      arquivo.subarray(-2048).includes("%%EOF")
    : validarWord(arquivo);
  return ok ? { id, resposta, nome, arquivo } : null;
}

export function validarAnexo(id: string, documento: unknown) {
  const v = validarEntrega({ id, documento });
  if (!v?.arquivo) throw Error("anexo");
  return v;
}
