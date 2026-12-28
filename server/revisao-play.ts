import type { RequestHandler } from "express";
import { currentActor } from "./tenant-context";

// Apenas uma conta comum, autenticada, exclusiva para revisão. Nunca grava no banco.
export const revisaoPlay: RequestHandler = (req, res, next) => {
  const id = process.env.PLAY_REVIEW_UID?.trim();
  const actor = currentActor();
  if (!id || !actor || actor.uid !== id || actor.role !== "usuario") return next();
  res.set("Cache-Control", "private, no-store");
  if (req.method !== "GET") {
    res.status(403).json({ error: "Demonstração somente para leitura. Nenhuma alteração ou cobrança foi feita." });
    return;
  }
  const iso = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
  const dia = (n: number) => iso(n).slice(0, 10);
  const processos = ["Contrato de prestação de serviços", "Revisão de contrato", "Acordo trabalhista"].map((apelido, i) => ({
    id: String(i + 1), numero: "000000" + (i + 1) + "0020268190001", apelido, tribunal: "TJRJ", djen_pausado: false, falhou: false
  }));
  const path = req.path;
  if (path === "/portal/stripe") {
    res.json({ demonstracao: true, ativo: true, live: true, primeira: false, plano: { id: "demo", vigente: true, estado: "active", proxima: iso(30) }, processos, servicos: [], pedidos: [], curadoriasUsadas: [] });
    return;
  }
  if (path === "/portal/publicacoes") {
    if (req.query.calendario) { res.json({ feriados: [], regras: [] }); return; }
    const itens = processos.map((p, i) => ({ ...p, processo_id: p.id, data: dia(-i - 1), sigla: "TJRJ", nome_orgao: "Vara de demonstração", tipo_comunicacao: "Intimação", tipo_documento: "Despacho", nome_classe: "Procedimento comum", texto: "Exemplo fictício. Intime-se a parte para se manifestar sobre os documentos juntados aos autos.", prazo_manual_versao: 0, prazo_dias: 5, prazo_tipo: "uteis", lido_em: null, informado_em: null, prazo_manual: null }));
    res.json({ inicio: dia(-6), fim: dia(0), itens: itens.filter(p => !req.query.processo || req.query.processo === p.id), mais: false }); return;
  }
  if (path === "/portal/chat") {
    res.json(req.query.resumo ? [] : { mensagens: [{ id: "1", administrador: true, criado: iso(-1), texto: "Bem-vindo à demonstração do PRAZZO. Os dados são fictícios e o envio está desativado.", bytes: 0 }], mais: false }); return;
  }
  if (path === "/portal/perfil") { res.json({ nome: "Demonstração", nascimento: "", cpf: "", oab: "", whatsapp: "", revisao: 0 }); return; }
  if (path === "/portal/avisos") { res.json({ email: false, push: false }); return; }
  if (path === "/portal") { res.json({ processos: [], atualizacoes: [], solicitacoes: [], maisAtualizacoes: false, maisSolicitacoes: false }); return; }
  res.status(403).json({ error: "Indisponível na demonstração." });
};
