import type {ProcessoComSnapshot} from "./schema";

export const categorias = {
  erro:"Erros",
  pendente:"Sem consulta",
  nao_encontrado:"Não encontrados",
  "2o_grau":"2º grau manual",
  ok:"Com sucesso",
};
export type Categoria = keyof typeof categorias;

export function diagnostico(erro?:string|null) {
  if (/401|403|recusada/i.test(erro??"")) return "Acesso recusado pelo DataJud";
  if (/429|limite de requisi/i.test(erro??"")) return "Limite de consultas";
  if (/HTTP 5\d\d|indispon|demora|conexão|tempo previsto/i.test(erro??"")) return "Fonte indisponível ou lenta";
  if (/inválida|incompatível/i.test(erro??"")) return "Resposta inválida";
  return "Consulta inconclusiva";
}

export function verificarAndamentos(processos:ProcessoComSnapshot[]){
  const totais:Record<Categoria,number>={erro:0,pendente:0,nao_encontrado:0,"2o_grau":0,ok:0};
  const itens=processos.map(p=>{
    const s=p.snapshot;
    const categoria:Categoria=!s?"pendente":Object.hasOwn(categorias,s.status)?s.status as Categoria:"erro";
    totais[categoria]++;
    const historico=s?[{em:s.consultadoEm,status:s.status,erro:s.erro},...(s.consultasAnteriores??[])]:[];
    return {p,categoria,historico,recuperado:categoria==="ok" && historico[1]?.status==="erro"};
  });
  return {totais,itens};
}
