import type { Pool } from "pg";
import type { Response } from "express";
import { z } from "zod";
import { PARTE, LIMITE_PDF, LIMITE_COMUM } from "../shared/chat-pdf";

const esquema = z.object({
  envio: z.string().uuid(),
  texto: z.string().trim().max(5000),
  nome: z.string().max(180).regex(/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+\.pdf$/i),
  tamanho: z.number().int().min(LIMITE_COMUM+1).max(LIMITE_PDF),
  parte: z.number().int().min(0).max(49),
  base64: z.string().max(4*Math.ceil(PARTE/3))
}).strict();

export async function receberPdf(db:Pool, res:Response, cliente:string, admin:boolean, body:unknown) {
  const {envio,texto,nome,tamanho,parte,base64}=esquema.parse(body);
  const dados=Buffer.from(base64,"base64");
  const erro=()=>res.status(400).json({error:"PDF inválido ou incompleto. Confira o arquivo e tente novamente."});
  if(!dados.length || dados.length!==Math.min(PARTE,tamanho-parte*PARTE) ||
    dados.toString("base64")!==base64 || (!parte && dados.toString("ascii",0,5)!=="%PDF-")) return erro();
  const chave=[cliente,admin,envio];
  if(!parte){
    // Um envio em andamento por remetente e conversa. Nunca substituir um PDF concluído.
    await db.query(`DELETE FROM chat_pdf.documentos WHERE mensagem IS NULL AND
      (criado<now()-interval '24 hours' OR (cliente=$1 AND admin=$2 AND envio<>$3))`,chave);
    await db.query(`INSERT INTO chat_pdf.documentos(cliente,admin,envio,nome,tamanho)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[...chave,nome,tamanho]);
  }
  const doc=(await db.query(`SELECT id,mensagem FROM chat_pdf.documentos
    WHERE cliente=$1 AND admin=$2 AND envio=$3 AND nome=$4 AND tamanho=$5`,[...chave,nome,tamanho])).rows[0];
  const interrompido=()=>res.status(409).json({error:"Envio interrompido. Selecione o PDF novamente."});
  if(!doc)return interrompido();
  if(doc.mensagem)return res.json({completo:true});
  // Partes imutáveis. Um reenvio após perda da resposta não duplica a mensagem.
  await db.query(`INSERT INTO chat_pdf.partes(documento,indice,dados) VALUES($1,$2,$3)
    ON CONFLICT DO NOTHING`,[doc.id,parte,dados]);
  if((parte+1)*PARTE<tamanho)return res.json({completo:false});
  const resumo=(await db.query(`SELECT sum(octet_length(dados)) AS total FROM chat_pdf.partes
    WHERE documento=$1`,[doc.id])).rows[0];
  if(Number(resumo.total)!==tamanho)return interrompido();
  const fim=await db.query(`SELECT substring(dados from greatest(1,octet_length(dados)-2047)) AS trecho
    FROM chat_pdf.partes WHERE documento=$1 AND indice>=$2 ORDER BY indice`,[doc.id,parte-1]);
  if(!Buffer.concat(fim.rows.map(r=>r.trecho)).subarray(-2048).includes("%%EOF"))return erro();
  // Vincular a mensagem e o documento na mesma transação SQL.
  const r=await db.query(`WITH alvo AS (
    SELECT * FROM chat_pdf.documentos WHERE id=$1 AND mensagem IS NULL FOR UPDATE
  ), nova AS (
    INSERT INTO public.painel_chat(cliente_id,administrador,envio,texto)
    SELECT cliente,admin,envio,$2 FROM alvo ON CONFLICT DO NOTHING RETURNING id
  ) UPDATE chat_pdf.documentos SET mensagem=nova.id FROM nova WHERE chat_pdf.documentos.id=$1 RETURNING mensagem`,
    [doc.id,texto||"PDF do processo"]);
  if(!r.rows.length && !(await db.query("SELECT 1 FROM chat_pdf.documentos WHERE id=$1 AND mensagem IS NOT NULL",[doc.id])).rows.length)return interrompido();
  return res.json({completo:true});
}

export async function baixarParte(db:Pool,res:Response,cliente:string,id:number,parte:number){
  const f=(await db.query(`SELECT d.nome,p.dados FROM chat_pdf.documentos d
    JOIN chat_pdf.partes p ON p.documento=d.id
    WHERE d.cliente=$1 AND d.mensagem=$2 AND p.indice=$3`,[cliente,id,parte])).rows[0];
  if(!f)return res.sendStatus(404);
  res.attachment(f.nome);
  return res.type("application/octet-stream").send(f.dados);
}
