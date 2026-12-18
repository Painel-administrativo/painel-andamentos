import {montarCalendario,tribunalDaPublicacao,type RegraCalendario} from '../shared/calendario';
import {feriadosParaTribunal} from '../client/src/lib/calendario-forense';
export async function calendarioPublicacao(db:{query:(sql:string)=>Promise<any>},n:string,origem?:string|null,data?:string|Date){
 const sigla=tribunalDaPublicacao(n,origem);
 const baseRows=await db.query("SELECT to_char(data,'YYYY-MM-DD') AS data FROM public.feriados");
 const regras=(await db.query("SELECT regra FROM public.painel_cal_propostas WHERE status='aprovada' ORDER BY revisado_em")).rows.map((r:any)=>r.regra) as RegraCalendario[];
 return montarCalendario(feriadosParaTribunal(new Set<string>(baseRows.rows.map((r:any)=>r.data)),sigla),regras,n,sigla,data instanceof Date ? data.toISOString().slice(0,10) : data);
}
