import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const {
  consultarPagamento,
  gerenciar,
  prepararPedido,
  registrarPagamento,
  painel,
} = await import(process.cwd() + "/server/servicos.ts");
const db = new PGlite();
db.connect = async () => ({ query: db.query.bind(db), release() {} });
await db.exec(`create role anon;create role authenticated;create role painel_cliente;create role painel_usuario;
create table painel_usuarios(id uuid primary key default gen_random_uuid(),user_id uuid default gen_random_uuid(),ativo boolean default true,papel text default 'usuario');
insert into painel_usuarios default values; insert into painel_usuarios default values;
create table publicacoes(processo_id bigint,data_disponibilizacao date);
create table processos(id bigserial primary key,owner_uid uuid,numero text,tribunal text,apelido text,observacoes text,unique(owner_uid,numero));`);
await db.exec(fs.readFileSync("scripts/plano-mensal.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/djen-cliente.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/servicos-condicoes.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/remover-servico.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/entrega-documento.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/anexo-cliente.sql","utf8"));
const [a, b] = (await db.query("select * from painel_usuarios")).rows;
const add = async (u) =>
  (
    await gerenciar(db, u.user_id, {
      acao: "cadastrar",
      numero: "08019854020248190061",
      apelido: "Exemplo",
    })
  ).rows[0]?.id;
const id = await add(a),
  other = await add(b);
assert.ok(id && other && id !== other);
assert.equal(await add(a), undefined);
assert.equal(
  (
    await gerenciar(db, b.user_id, {
      acao: "pausar",
      processo: id,
      pausa: true,
    })
  ).rows.length,
  0,
);
await db.query(
  "insert into painel_planos(cliente_id,estado,assinatura,proxima) values($1,'active','sub',now()+interval '1 day')",
  [a.id],
);
await assert.rejects(
  db.query("insert into painel_planos(cliente_id) values($1)", [a.id]),
  { code: "23505" },
);
assert.deepEqual(
  (await db.query("select id from painel_djen_ativos")).rows.map((p) => p.id),
  [id],
);
const {pendentesDjen,resultadoDjen,atualizarCliente,janelaDjen}=await import("../server/djen-cliente.ts");
assert.equal(janelaDjen(3,new Date("2026-12-13T02:00:00Z")).fim,"2026-12-12");
const fila=async()=> (await pendentesDjen(db,0,5,"2025-01-01")).map(p=>p.id);
assert.deepEqual(await fila(),[id]);
await resultadoDjen(db,id,true);
assert.deepEqual(await fila(),[id]);
await resultadoDjen(db,id,false);
assert.deepEqual(await fila(),[]);
const manual=uid=>atualizarCliente(db,uid,id,async()=>({inseridas:1}),async()=>({items:[]}));
assert.equal((await manual(b.user_id)).estado,"indisponivel");
assert.equal((await manual(a.user_id)).estado,"ok");
assert.equal((await manual(a.user_id)).estado,"aguarde");
await gerenciar(db, a.user_id, { acao: "pausar", processo: id, pausa: true });
assert.equal(
  (await db.query("select id from painel_djen_ativos")).rows.length,
  0,
);
assert.equal((await manual(a.user_id)).estado,"indisponivel");
const info = await painel(db, a.id, false);
assert.equal(info.processos.length, 1);
assert.equal(info.servicos.length, 4);
let created = 0,
  pi;
const stripe = {
  subscriptions: {
    retrieve: async () => ({
      status: "active",
      livemode: false,
      customer: "cus",
      default_payment_method: "pm",
    }),
  },
  paymentIntents: {
    create: async (data) => {
      created++;
      pi = {
        ...data,
        livemode: false,
        id: "pi",
        client_secret: "secret",
        status: "requires_confirmation",
      };
      return pi;
    },
    retrieve: async () => pi,
  },
};
const {anexarPedido,documentoPedido}=await import("../server/entrega.ts");
const anexo={nome:"Base.pdf",base64:Buffer.from("%PDF-1.7\n%%EOF").toString("base64")};
const args = {
  id: crypto.randomUUID(),
  servico: info.servicos[0].id,
  processo: id,
  valor: 5000,
};
const buy = (body) => prepararPedido(db, stripe, a.id, "sub", body);
await assert.rejects(buy(args), /pedido/);
await db.query("update painel_servicos set valor=5000, removido_em=now()");
await assert.rejects(buy(args), /pedido/);
await db.query("update painel_servicos set valor=5000, removido_em=null");
await assert.rejects(buy({...args,observacao:"descrição desatualizada"}), /pedido/);
await assert.rejects(buy({...args,parcelas:2}));
await assert.rejects(buy({ ...args, valor: 4999 }), /pedido/);
await assert.rejects(buy({ ...args, processo: other }), /pedido/);
await assert.rejects(buy({...args,documento:{nome:"falso.pdf",base64:"AAAA"}}),/anexo/);
assert.equal(created, 0);
assert.equal((await buy(args)).pedido, args.id);
await buy({ ...args, id: crypto.randomUUID() });
assert.equal(created, 1);
const status = () => consultarPagamento(db, stripe, a.id, args.id, false);
assert.equal(
  await consultarPagamento(db, stripe, b.id, args.id, false),
  undefined,
);
assert.equal((await status()).resultado, "aguardando");
pi.status = "requires_payment_method";
pi.last_payment_error = { code: "card_declined" };
assert.equal((await status()).resultado, "recusado");
pi.last_payment_error = { code: "expired_card" };
assert.equal((await status()).resultado, "falhou");
pi.status = "processing";
assert.equal((await status()).resultado, "processando");
pi.status = "requires_action";
assert.equal((await status()).resultado, "autenticacao");
pi.status = "succeeded";
pi.amount_received = 1;
await assert.rejects(status(), /pagamento/);
assert.equal(created, 1);

await registrarPagamento(db, {
  ...pi,
  status: "succeeded",
  amount_received: 42,
});
assert.equal((await painel(db, a.id, false)).pedidos[0].estado, "pendente");
await registrarPagamento(db, {
  ...pi,
  status: "succeeded",
  amount_received: 5000,
});
assert.equal((await painel(db, a.id, false)).pedidos[0].estado, "pago");
await assert.rejects(buy({ ...args, id: crypto.randomUUID() }), /pedido/);
assert.equal((await painel(db, b.id, false)).pedidos.length, 0);
console.log(
  "PASS: SQL migration, CNJ isolation, paused access, prices, repeated orders, settlement and separation",
);
await db.exec(fs.readFileSync("scripts/stripe-live.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/servicos-condicoes.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/remover-servico.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/entrega-documento.sql", "utf8"));
await db.exec(fs.readFileSync("scripts/anexo-cliente.sql","utf8"));
const live = await painel(db, a.id, false, true);
assert.equal(live.pedidos.length, 0);
assert.equal(live.plano, undefined);
assert.ok(live.servicos.every((s) => s.valor === null));
assert.equal(live.processos.length, 1);
await db.exec(fs.readFileSync("scripts/stripe-live-ativar.sql", "utf8"));
assert.equal(
  (await db.query("select * from painel_djen_ativos")).rows.length,
  0,
);
await db.query(
  "insert into stripe_live.painel_planos(cliente_id,estado,assinatura,proxima) values($1,'trialing','sub',now()+interval '1 day')",
  [a.id],
);
await db.query("update processos set djen_pausado=false where id=$1", [id]);
assert.equal(
  (await db.query("select * from painel_djen_ativos")).rows.length,
  1,
);
await db.exec(fs.readFileSync("scripts/djen-pagamento.sql","utf8"));
for(const estado of ["past_due","unpaid","incomplete","paused"]){
  await db.query("update stripe_live.painel_planos set estado=$1",[estado]);
  assert.deepEqual(await fila(),[]);
  assert.equal((await manual(a.user_id)).estado,"indisponivel");
  assert.equal((await painel(db,a.id,false,true)).processos.length,1);
}
await db.query("update stripe_live.painel_planos set estado='active',proxima=now()-interval '1 second'");
assert.equal((await manual(a.user_id)).estado,"indisponivel");
await db.query("update stripe_live.painel_planos set estado='active',proxima=now()+interval '1 day'");
assert.equal((await db.query("select * from painel_djen_ativos")).rows.length,1);
console.log("PASS: assinatura vencida ou em atraso bloqueia DJEN e preserva carteira");
await assert.rejects(
  prepararPedido(db, stripe, a.id, "sub", args, true),
  /cartao/,
);
await db.query("update stripe_live.painel_servicos set valor=5000");
stripe.subscriptions.retrieve = async () => ({
  livemode: true,
  status: "trialing",
  default_payment_method: "pm",
  customer: "cus",
});
stripe.paymentIntents.create = async (data) =>
  (pi = {
    ...data,
    id: "pi_live",
    livemode: true,
    status: "requires_confirmation",
    client_secret: "dummy",
  });
await prepararPedido(
  db,
  stripe,
  a.id,
  "sub",
  { ...args, documento:anexo,servico: live.servicos[0].id },
  true,
);
assert.equal(await documentoPedido(db,true,a.id,args.id,true),undefined);
await assert.rejects(prepararPedido(db,stripe,a.id,"sub",{...args,servico:live.servicos[0].id,documento:{...anexo,nome:"Outro.pdf"}},true),/pedido/);
const paid = { ...pi, status: "succeeded", amount_received: 5000 };
await registrarPagamento(db, { ...paid, livemode: false }, true);
assert.equal(
  (await painel(db, a.id, false, true)).pedidos[0].estado,
  "pendente",
);
stripe.paymentIntents.retrieve = async () => paid;
assert.equal(
  (await consultarPagamento(db, stripe, a.id, args.id, true)).resultado,
  "pago",
);
await registrarPagamento(db, paid, true);
assert.equal((await painel(db, a.id, false, true)).pedidos[0].estado, "pago");
const {entregar,validarEntrega}=await import("../server/entrega.ts");
const {zipSync,strToU8}=await import("fflate");
const bytes=Buffer.from(zipSync({
  "[Content_Types].xml":strToU8('<Types>application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml</Types>'),
  "word/document.xml":strToU8("<document>Minuta de teste</document>"),
}));
const entrega={id:args.id, documento:{nome:"Minuta de ação.docx",base64:bytes.toString("base64")}};
assert.equal(validarEntrega({id:args.id,resposta:" "}),null);
assert.equal(validarEntrega({...entrega,documento:{...entrega.documento,nome:"minuta.pdf"}}),null);
assert.equal(validarEntrega({...entrega,documento:{...entrega.documento,base64:"A".repeat(4194308)}}),null);
assert.ok(validarEntrega({id:args.id,documento:{nome:"documento.pdf",base64:Buffer.from("%PDF-1.7\n%%EOF").toString("base64")}}));
assert.equal(await anexarPedido(db,false,b.id,args.id,anexo),false);
assert.equal(await anexarPedido(db,false,a.id,args.id,anexo),true);
assert.equal(await anexarPedido(db,false,a.id,args.id,anexo),false);
assert.equal(await documentoPedido(db,true,b.id,args.id,true),undefined);
assert.equal(await entregar(db,true,b.id,entrega),409);
assert.equal(await entregar(db,true,a.id,entrega),200);
assert.equal(await entregar(db,true,a.id,{id:args.id,resposta:"substituir"}),409);
assert.equal(await documentoPedido(db,true,b.id,args.id),undefined);
assert.equal(await documentoPedido(db,false,a.id,args.id),undefined);
assert.deepEqual(Buffer.from((await documentoPedido(db,true,a.id,args.id)).arquivo),bytes);
const recebido=(await painel(db,a.id,false,true)).pedidos[0];
assert.equal(recebido.anexo_nome,anexo.nome);
assert.equal(recebido.anexo,undefined);
assert.equal(Buffer.from((await documentoPedido(db,true,a.id,args.id,true)).arquivo).toString("base64"),anexo.base64);
assert.equal(recebido.arquivo_nome,entrega.documento.nome);
assert.equal(recebido.arquivo_bytes,bytes.length);
assert.equal(recebido.arquivo,undefined);
assert.equal(await entregar(db,false,a.id,{id:args.id,resposta:"Mensagem sem anexo"}),200);
console.log("PASS: entrega com e sem documento, isolamento, download íntegro e bloqueio de substituição");
const { lerLinhas } = await import(process.cwd() + "/client/src/lib/lote.ts");
const cnj = (i) => {
  const ordem = String(i).padStart(7, "0");
  const parte = "20248190061";
  const dv = String(98 - Number(BigInt(ordem + parte + "00") % 97n)).padStart(
    2,
    "0",
  );
  return ordem + dv + parte;
};
const itens = Array.from({ length: 500 }, (_, i) => ({
  numero: cnj(i + 1),
  apelido: "Caso " + i,
}));
assert.equal(
  lerLinhas(
    [
      ["Apelido", "CNJ"],
      ["Ana", cnj(1)],
    ],
    true,
  )[0].apelido,
  "Ana",
);
assert.equal(
  lerLinhas([["Proc. " + cnj(1) + " e " + cnj(2)]], false).length,
  2,
);
assert.equal(
  lerLinhas([["0801985-40.2024.8.19.0061"]], false)[0].numero,
  "08019854020248190061",
);
const importar = (itens) =>
  gerenciar(db, a.user_id, { acao: "importar", itens });
await assert.rejects(importar([...itens, itens[0]]));
await assert.rejects(importar([itens[0], { numero: "123" }]), /cnj/);
assert.equal(
  (await importar([itens[0], itens[0], { numero: "08019854020248190061" }]))
    .rows.length,
  1,
);
assert.equal((await importar(itens.slice(1, 497))).rows.length, 496);
await gerenciar(db, a.user_id, { acao: "pausar", processo: id, pausa: true });
await assert.rejects(importar(itens.slice(497)), /limite/);
assert.equal((await painel(db, a.id, false)).processos.length, 498);
assert.equal((await importar(itens.slice(497, 499))).rows.length, 2);
await assert.rejects(
  gerenciar(db, a.user_id, { acao: "cadastrar", numero: cnj(500) }),
  /limite/,
);
assert.equal((await importar(itens.slice(0, 10))).rows.length, 0);
assert.equal((await painel(db, a.id, false)).processos.length, 500);
assert.equal(
  (await gerenciar(db, b.user_id, { acao: "importar", itens: [itens[0]] })).rows
    .length,
  1,
);
console.log("PASS: 500, pausados, duplicatas, isolamento e rejeição integral");

await db.query("UPDATE painel_servicos SET removido_em=now() WHERE id=$1",[args.servico]);
const depois = await painel(db,a.id,false);
assert(!depois.servicos.some(s=>s.id===args.servico));
assert(depois.pedidos.some(o=>o.id===args.id));
console.log("PASS: remoção preserva pedidos e bloqueia compras");
await db.close();
