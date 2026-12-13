import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { semana, alterarPublicacao } from "../server/publicacoes-cliente.ts";
import { janelaDjen } from "../server/djen-cliente.ts";
const db = new PGlite();
db.connect = async () => ({ query: db.query.bind(db), release() {} });
await db.exec(`
 CREATE TABLE processos(id bigint primary key,numero text,apelido text,owner_uid text);
 INSERT INTO processos VALUES (1,'08047155820238190061','Teste','a'),(2,'08047155820238190061','Outro','b');
 CREATE TABLE publicacoes(id bigint primary key,processo_id bigint,tipo_comunicacao text,tipo_documento text,nome_orgao text,nome_classe text,texto text,raw_json jsonb,lido_em timestamptz,informado_em timestamptz,prazo_dias integer,prazo_tipo text,prazo_manual date,prazo_manual_versao integer default 0,data_disponibilizacao date,anotacao text default 'privada');
 CREATE TABLE feriados(data date);
 CREATE TABLE painel_cal_propostas(regra jsonb,status text,revisado_em timestamptz);
 CREATE TABLE painel_prazo_ajustes(publicacao_id bigint,versao int,anterior date,nova date,justificativa text,calculo_automatico jsonb,autor text,ja_informada boolean);
`);
await db.query(
  "INSERT INTO publicacoes(id,processo_id,data_disponibilizacao) VALUES(1,1,$1),(2,2,$1),(3,1,$1::date-6),(4,1,$1::date-7)",
  [janelaDjen(6).fim],
);
const lista = async (query = {}) => (await semana(db, "a", query)).itens;
assert.deepEqual(
  (await lista()).map((p) => Number(p.id)),
  [1, 3],
);
assert.equal((await lista({ processo: 1 })).length, 3);
assert.equal((await lista({ processo: 2 })).length, 0);
assert.equal((await lista())[0].anotacao, undefined);
for (const acao of ["lido", "informado"]) {
  assert.equal(
    await alterarPublicacao(db, "b", { id: 1, acao, marcar: true }),
    undefined,
  );
  await alterarPublicacao(db, "a", { id: 1, acao, marcar: true });
  assert((await lista())[0][acao + "_em"]);
}
assert.equal((await lista({ naoLidas: "1" })).length, 1);
await alterarPublicacao(db, "a", { id: 1, acao: "informado", marcar: false });
assert.equal((await lista())[0].informado_em, null);
const prazo = { id: 1, acao: "prazo", dias: 5, tipo: "uteis" };
assert.equal(await alterarPublicacao(db, "b", prazo), undefined);
await alterarPublicacao(db, "a", prazo);
assert.equal((await lista())[0].prazo_dias, 5);
await assert.rejects(alterarPublicacao(db, "a", { ...prazo, dias: 366 }));
const manual = {
  id: 1,
  acao: "manual",
  ajuste: {
    data: "2027-01-22",
    versao: 0,
    justificativa: "Ajuste de teste",
    retificacaoReconhecida: false,
  },
};
await assert.rejects(alterarPublicacao(db, "b", manual));
await alterarPublicacao(db, "a", manual);
assert.equal((await lista())[0].prazo_manual, "2027-01-22");
await db.close();
console.log(
  "PASS: sete dias, histórico, isolamento, leitura, comunicação, prazo e ajuste manual",
);
const { consultarHistorico } = await import("../server/djen-cliente.ts");
const numero = "08034605720228190075",
  periodos = [];
const itens = await consultarHistorico(
  numero,
  "2026-12-13",
  async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get("numeroProcesso"), numero);
    const inicio = params.get("dataDisponibilizacaoInicio");
    periodos.push([inicio, params.get("dataDisponibilizacaoFim")]);
    return Response.json({
      items: [
        {
          numero_processo: numero,
          data_disponibilizacao: inicio,
          hash: inicio,
        },
      ],
      count: 1,
    });
  },
  async () => {},
);
assert.equal(itens.length, 3);
assert.deepEqual(periodos, [
  ["2026-11-14", "2026-12-13"],
  ["2026-10-15", "2026-11-13"],
  ["2026-09-15", "2026-10-14"],
]);
await assert.rejects(
  consultarHistorico(numero, "2026-12-13", async () =>
    Response.json({
      items: [
        {
          numero_processo: "outro",
          data_disponibilizacao: "2026-11-16",
          hash: "x",
        },
      ],
    }),
  ),
);
await assert.rejects(
  consultarHistorico(numero, "2026-12-13", async () =>
    Response.json({ items: [], count: 1 }),
  ),
);
console.log(
  "PASS: histórico de 90 dias, sem lacunas, CNJ e resposta incompleta",
);
