// Shared source backoff for individual updates and weekly reports.
export class DatajudTemporario extends Error {
 constructor(public esperaSegundos:number,mensagem:string){super(mensagem);this.name='DatajudTemporario';}
}
let retomarEm=0;
export async function requisitarDatajud(url:string,init:RequestInit,transport:typeof fetch=fetch){
 if(transport===fetch&&retomarEm>Date.now())throw new DatajudTemporario(Math.ceil((retomarEm-Date.now())/1000),'Consulta DataJud pausada após indisponibilidade da fonte. Aguarde antes de retomar.');
 let r:Response;
 try{r=await transport(url,init);}catch{
  if(transport===fetch)retomarEm=Date.now()+60000;
  throw new DatajudTemporario(60,'Consulta DataJud temporariamente indisponível por demora ou falha de conexão. Aguarde pelo menos 60 segundos antes de retomar.');
 }
 if(r.status===429||r.status===408||r.status>=500){
  const header=r.headers.get('retry-after');
  const valor=header?(Number.isFinite(Number(header))?Number(header):(Date.parse(header)-Date.now())/1000):60;
  const espera=Number.isFinite(valor)?Math.max(60,Math.ceil(valor)):60;
  if(transport===fetch)retomarEm=Date.now()+espera*1000;
  await r.body?.cancel();
  throw new DatajudTemporario(espera,`Consulta DataJud temporariamente indisponível (HTTP ${r.status}). Aguarde pelo menos ${espera} segundos antes de retomar; os processos restantes não foram consultados.`);
 }
 if(r.status===401||r.status===403){await r.body?.cancel();throw new DatajudTemporario(300,`Consulta DataJud recusada (HTTP ${r.status}). Verifique a configuração de acesso antes de retomar.`);}
 return r;
}
