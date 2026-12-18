import { atosOficiais, regrasAnuais } from "./atos-oficiais";
import { z } from "zod";
import { calcularDatasPrazo, calcularFimPrazo } from "./prazos";
export function dataValida(s: string) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s; }
export const regraSchema = z.object({
  tribunal: z.enum(["TJRJ","TRF2"]).optional(),
  ato: z.string().trim().min(3).max(160).transform(s=>s.toUpperCase()),
  motivo: z.string().trim().min(5).max(1500),
  inicio: z.string().refine(dataValida), fim: z.string().refine(dataValida),
  alcance: z.enum(["tribunal","origem"]), origem: z.string().regex(/^\d{4}$/).nullable(),
  local: z.string().trim().min(3).max(150),
  efeito: z.enum(["dia_nao_util","suspensao_prazo","informativo"]),
}).strict().superRefine((v,ctx)=>{
  if(v.fim<v.inicio || Date.parse(v.fim)-Date.parse(v.inicio)>366*86400000) ctx.addIssue({code:"custom",message:"Intervalo inválido ou superior a 367 dias."});
  if((v.alcance==="origem") !== (v.origem!==null)) ctx.addIssue({code:"custom",message:"Informe o código CNJ de origem para alcance local."});
});
export type RegraCalendario = z.infer<typeof regraSchema> & {id?:string; fonte?:string};
export function tribunalDaPublicacao(numero:string,sigla?:string|null) {
  const codigo=sigla?.toUpperCase().replace(/[ ._\-]/g,"");
  if(codigo) return ["JFRJ","SJRJ","JFES","SJES"].includes(codigo)?"TRF2":codigo;
  const n=numero.replace(/\D/g,"");return n.length===20 ? ({"819":"TJRJ","402":"TRF2","501":"TRT1","826":"TJSP","821":"TJRS"} as Record<string,string>)[n.slice(13,16)]??null:null;
}
export function regrasAplicaveis(regras:RegraCalendario[],numero:string,sigla?:string|null) {
  const n=numero.replace(/\D/g,"");
  const tribunal=tribunalDaPublicacao(numero,sigla);
  // Registros legados sem tribunal são exclusivamente do TJRJ.
  return regras.filter(r=>(r.tribunal??"TJRJ")===tribunal && (r.alcance==="tribunal" || (n.length===20 && n.slice(-4)===r.origem)));
}
export function montarCalendario(base:Set<string>,regras:RegraCalendario[],numero:string,sigla?:string|null, data=new Date().toISOString().slice(0,10)) {
  const feriados=new Set(base),suspensoes=new Set<string>();
  const cadastradas=[...regrasAplicaveis(regras,numero,sigla),...atosOficiais(tribunalDaPublicacao(numero,sigla))];
  const anuais=regrasAnuais(tribunalDaPublicacao(numero,sigla),numero,data);
  // Exibe a janela correspondente à publicação sem repetir atos já confirmados.
  const ano=Number(data.slice(0,4));
  const janela=ano-(data.slice(5,10)<="01-20"?1:0);
  const aplicaveis=[...cadastradas,...anuais.filter(r=>Number(r.inicio.slice(0,4))===janela &&
    !cadastradas.some(a=>a.efeito===r.efeito && a.inicio<=r.inicio && a.fim>=r.fim))];
  for(const r of [...cadastradas,...anuais]) {
    if(r.efeito==="informativo") continue;
    for(let d=new Date(r.inicio+"T00:00:00Z");d.toISOString().slice(0,10)<=r.fim;d.setUTCDate(d.getUTCDate()+1)) {
      (r.efeito==="dia_nao_util"?feriados:suspensoes).add(d.toISOString().slice(0,10));
    }
  }
  return {feriados,suspensoes,aplicaveis};
}
export function resumoPrazo(pub:{numero:string;sigla?:string|null;disponibilizacao:string;dias:number;tipo:"uteis"|"corridos"},base:Set<string>,regras:RegraCalendario[]) {
  const c=montarCalendario(base,regras,pub.numero,pub.sigla,pub.disponibilizacao);
  const datas=calcularDatasPrazo(pub.disponibilizacao,c.feriados,c.suspensoes);
  if(!datas) return null;
  const fim=calcularFimPrazo(datas.inicio,pub.dias,pub.tipo,c.feriados,c.suspensoes);
  return {publicacao:datas.publicacao.toISOString().slice(0,10),inicio:datas.inicio.toISOString().slice(0,10),fim:fim?.toISOString().slice(0,10)??null};
}

// Exceções que dependem dos autos não modificam datas sem revisão.
export function alertasPrazo(numero:string,sigla:string|null|undefined,inicio:Date,fim:Date|null){
  const tribunal=tribunalDaPublicacao(numero,sigla);
  const de=inicio.toISOString().slice(0,10);
  const ate=(fim??inicio).toISOString().slice(0,10);
  const avisos:string[]=[];
  if(!tribunal || !["TJRJ","TRF2","STJ"].includes(tribunal) || ate>"2027-01-20" || (tribunal==="STJ" && ate>="2026-12-20")){
    avisos.push("Cobertura parcial do calendário. Confira os atos locais antes de informar o prazo.");
  }
  for(const regra of atosOficiais(tribunal)){
    if(regra.efeito==="informativo" && de<=regra.fim && ate>=regra.inicio){
      avisos.push("09 a 11/12/2026 · "+regra.ato);
    }
  }
  if(regrasAnuais(tribunal,numero,de).some(r=>r.efeito==="suspensao_prazo" && de<=r.fim && ate>=r.inicio))
    avisos.push("Contagem suspensa de 20/12 a 20/01, inclusive. Confira regimes especiais e exceções.");
  return avisos.join(" ");
}
