import type { Pool } from "pg";
import { validarEntrega, validarAnexo } from "./documento";
export { validarEntrega } from "./documento";
import { z } from "zod";
import { billingSchema } from "./servicos";

export async function entregar(
  db: Pool,
  live: boolean,
  cliente: string,
  body: unknown,
) {
  const v = validarEntrega(body);
  if (!v) return 400;
  const r = await db.query(
    `UPDATE ${billingSchema(live)}.painel_pedidos
 SET resposta=$3,arquivo_nome=$4,arquivo=$5,estado='entregue',entregue=now()
 WHERE id=$1 AND cliente_id=$2 AND estado='pago' RETURNING id`,
    [v.id, cliente, v.resposta, v.nome, v.arquivo],
  );
  return r.rows.length ? 200 : 409;
}
export async function documentoPedido(
  db: Pool,
  live: boolean,
  cliente: string,
  id: unknown,
  anexo = false,
) {
  const pedido = z.string().uuid().safeParse(id);
  if (!pedido.success) return;
  return (
    await db.query(
      anexo
        ? `SELECT anexo_nome AS arquivo_nome,anexo AS arquivo FROM ${billingSchema(live)}.painel_pedidos
 WHERE id=$1 AND cliente_id=$2 AND estado IN ('pago','entregue') AND anexo IS NOT NULL AND anexo_nome IS NOT NULL`
        : `SELECT arquivo_nome,arquivo FROM ${billingSchema(live)}.painel_pedidos
 WHERE id=$1 AND cliente_id=$2 AND estado='entregue' AND arquivo IS NOT NULL AND arquivo_nome IS NOT NULL`,
      [pedido.data, cliente],
    )
  ).rows[0];
}

export async function anexarPedido(
  db: Pool,
  live: boolean,
  cliente: string,
  id: string,
  documento: unknown,
) {
  const v = validarAnexo(id, documento);
  const r = await db.query(
    `UPDATE ${billingSchema(live)}.painel_pedidos SET anexo_nome=$3,anexo=$4
 WHERE id=$1 AND cliente_id=$2 AND estado='pago' AND anexo IS NULL RETURNING id`,
    [v.id, cliente, v.nome, v.arquivo],
  );
  return !!r.rows.length;
}
