import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {urlOficial,baixarDocumento,pdfNoVisualizador,extrairPropostas,lerPdf,linkCaderno,ErroImportacao,diagnosticoImportacao,segundosRetryAfter} from "../server/calendario-importacao";
import {regraSchema,montarCalendario,resumoPrazo,type RegraCalendario} from "../shared/calendario";
import {calcularDatasPrazo,formatarBR} from "../shared/prazos";

for(const bad of ['http://www.tjrj.jus.br/documents/a','https://www.tjrj.jus.br.evil.com/documents/a','https://127.0.0.1/documents/a','https://user:pass@www.tjrj.jus.br/documents/a','https://www.tjrj.jus.br:444/documents/a','https://www.tjrj.jus.br/admin']) assert.throws(()=>urlOficial(bad));
assert.ok(linkCaderno('2026-10-23').includes('23/10/2026'));assert.throws(()=>linkCaderno('2026-02-30'));
const source='https://www3.tjrj.jus.br/consultadje/pdf.aspx?dtPub=23/10/2026&caderno=A&pagina=-1';
assert.ok(pdfNoVisualizador('<input id="hdnPrintUrl" value="/CONSULTADJE/Handlers/DownloadPdf.ashx?guid=a&amp;pagina=-1"/>',source).includes('&pagina=-1'));
assert.throws(()=>pdfNoVisualizador('<input id="hdnPrintUrl" value="https://evil.com/pdf"/>',source));
let chamadas=0;
const b=await baixarDocumento(source,async()=>{chamadas++;return chamadas===1?new Response('<input id="hdnPrintUrl" value="/CONSULTADJE/Handlers/DownloadPdf.ashx?guid=a"/>'):new Response('%PDF-test');});
assert.equal(b.bytes.toString(),'%PDF-test');assert.equal(chamadas,2);
await assert.rejects(()=>baixarDocumento(source,async()=>new Response(null,{status:302,headers:{location:'https://evil.com/document'}})));
await assert.rejects(()=>baixarDocumento(source,async()=>new Response('Unavailable',{status:503})));
await assert.rejects(()=>baixarDocumento(source,async()=>new Response('not a PDF')));
// Court throttling must be reported distinctly (and bounded) so automation can wait and retry.
await assert.rejects(()=>baixarDocumento(source,async()=>new Response('Too many',{status:429,headers:{'retry-after':'90'}})),(e:any)=>e instanceof ErroImportacao&&e.codigo==='FONTE_HTTP_429'&&e.aguardarSegundos===90);
assert.equal(segundosRetryAfter(null),undefined);assert.equal(segundosRetryAfter('99999'),300);assert.equal(segundosRetryAfter('abc'),undefined);
assert.equal(segundosRetryAfter(new Date(1_000_000+30_000).toUTCString(),1_000_000),30);
await assert.rejects(()=>baixarDocumento(source,async()=>new Response('x',{headers:{'content-length':'8000001'}})));
// Temporary files must retain viewer session/affinity; refresh a missing file once.
const requests:{url:string;cookie:string|undefined}[]=[];
const sessionPdf=await baixarDocumento(source,async(url,init)=>{
 requests.push({url:String(url),cookie:(init?.headers as Record<string,string>)?.Cookie});
 const n=requests.length;
 if(n===1 || n===3) return new Response(`<input id="hdnPrintUrl" value="/CONSULTADJE/Handlers/DownloadPdf.ashx?guid=${n}"/>`,{headers:{"Set-Cookie":`Cookie_www3=server${n}; Secure; HttpOnly`}});
 if(n===2) return new Response(null,{status:404});
 return new Response('%PDF-session');
});
assert.equal(sessionPdf.bytes.toString(),'%PDF-session');
assert.equal(requests.length,4);
assert.equal(requests[1].cookie,'Cookie_www3=server1');
assert.equal(requests[3].cookie,'Cookie_www3=server3');
assert.equal(requests[2].url,source,'Retry must reopen the original viewer');
let retries=0;
await assert.rejects(()=>baixarDocumento(source,async()=>{
 retries++;
 return retries%2===1?new Response('<input id="hdnPrintUrl" value="/CONSULTADJE/Handlers/DownloadPdf.ashx?guid=missing"/>'):new Response(null,{status:404});
}),/HTTP 404/);
assert.equal(retries,4,'A permanent missing file must not loop or become success');
let cross=0;
await baixarDocumento(source,async(_url,init)=>{
 cross++;
 if(cross===1) return new Response(null,{status:302,headers:{location:'https://www.tjrj.jus.br/documents/test.pdf','Set-Cookie':'Cookie_www3=private; Secure'}});
 assert.equal((init?.headers as Record<string,string>).Cookie,undefined,'No session forwarded across official hosts');
 return new Response('%PDF-cross');
});
assert.equal(diagnosticoImportacao(new ErroImportacao('FONTE_HTTP_404','Fonte indisponível.')),'[FONTE_HTTP_404] Fonte indisponível.');
assert.ok(!diagnosticoImportacao(new Error('password=secret')).includes('secret'));
assert.ok(diagnosticoImportacao(new DOMException('private','TimeoutError')).includes('TEMPO_ESGOTADO'));
const propostas=extrairPropostas(['AVISO 290/2026\nResolve suspender o expediente em 30/10/2026.','Sem assuntos relacionados.']);
assert.equal(propostas.length,1);assert.equal(propostas[0].pagina,1);assert.deepEqual(propostas[0].sugestao.datas,['2026-10-30']);
assert.equal((propostas[0] as any).status,undefined,'Extraction cannot approve anything');
assert.equal(extrairPropostas(['Sem palavras candidatas.']).length,0);
const regra:RegraCalendario={ato:'AVISO TESTE',motivo:'Suspensão de teste',inicio:'2026-10-30',fim:'2026-10-30',alcance:'origem',origem:'0061',local:'Teresópolis',efeito:'dia_nao_util'};
assert.ok(regraSchema.safeParse(regra).success);
for(const patch of [{inicio:'2026-02-30'},{fim:'2026-10-29'},{origem:null},{alcance:'tribunal'},{fim:'2028-10-30'}])assert.equal(regraSchema.safeParse({...regra,...patch}).success,false);
const n='30013004420268190061',base=new Set(['2026-11-02']);
assert.ok(montarCalendario(base,[regra],n,'TJRJ').feriados.has('2026-10-30'));
assert.equal(montarCalendario(base,[regra],n,'STJ').feriados.has('2026-10-30'),false);
assert.equal(montarCalendario(base,[regra],n.slice(0,-4)+'0001','TJRJ').feriados.has('2026-10-30'),false);
const pub={numero:n,sigla:'TJRJ',disponibilizacao:'2026-10-23',dias:5,tipo:'uteis' as const};
assert.equal(resumoPrazo(pub,base,[])?.fim,'2026-11-03');assert.equal(resumoPrazo(pub,base,[regra])?.fim,'2026-11-04');
assert.equal(resumoPrazo(pub,base,[])?.fim,'2026-11-03','Revoked rules no longer affect calculation');
const pausa={...regra,inicio:'2026-10-26',fim:'2026-10-27',efeito:'suspensao_prazo' as const};
const c=montarCalendario(base,[pausa],n,'TJRJ');const datas=calcularDatasPrazo('2026-10-23',c.feriados,c.suspensoes)!;
assert.equal(formatarBR(datas.publicacao),'26/10/2026','A counting-only suspension cannot postpone the publication');assert.equal(formatarBR(datas.inicio),'28/10/2026');
assert.equal(resumoPrazo(pub,base,[{...regra,efeito:'informativo'}])?.fim,'2026-11-03');
// Optional real official PDF: no private fixture is required for CI.
if(process.env.TEST_PDF){const r=await lerPdf(readFileSync(process.env.TEST_PDF));assert.ok(r.paginas>0&&r.texto.length>50);console.log(`PDF real: ${r.paginas} páginas, ${r.propostas.length} candidatos, nenhuma aprovação.`);}
const authSource=readFileSync('server/auth.ts','utf8');assert.ok(authSource.includes('"POST /api/calendario/coletar"'));assert.ok(!authSource.includes('"POST /api/calendario/importar"'));
console.log('PASS: official URL validation, redirects/viewer, failed/oversize responses, extraction-only candidates, date/scope validation, TJRJ origin/superior separation, approval/revocation calendar effects, counting suspension vs publication date.');

// Quinze dias úteis após 23/11. O primeiro dia é 24/11 e o dia 14/12 é o 13º.
const federal={numero:"00000000020204025115",disponibilizacao:"2026-11-19",dias:15,tipo:"uteis" as const};
const nov=new Set(["2026-11-20"]);
assert.deepEqual(resumoPrazo(federal,nov,[]),{publicacao:"2026-11-23",inicio:"2026-11-24",fim:"2026-12-16"});
assert.equal(resumoPrazo({...federal,sigla:"TRF-2"},nov,[])?.fim,"2026-12-16");
assert.equal(resumoPrazo({...federal,sigla:"TJRJ"},nov,[])?.fim,"2026-12-15");
assert.equal(resumoPrazo({...federal,sigla:"STJ"},nov,[])?.fim,"2026-12-16");
assert.equal(resumoPrazo({...federal,sigla:"TJSP"},nov,[])?.fim,"2026-12-14");
assert.equal(resumoPrazo({...federal,disponibilizacao:"2026-12-04",dias:1},nov,[])?.fim,"2026-12-10");
assert.equal(calcularDatasPrazo("2026-02-30",nov),null);
const extra={...regra,tribunal:"TRF2" as const,alcance:"tribunal" as const,origem:null,inicio:"2026-12-07",fim:"2026-12-09"};
assert.equal(resumoPrazo(federal,nov,[extra,extra])?.fim,"2026-12-17");
assert.equal(resumoPrazo({...federal,sigla:"STJ"},nov,[extra])?.fim,"2026-12-16");
assert.ok(urlOficial('https://trf2.jus.br/sites/default/publico/2026/ato.pdf'));
assert.throws(()=>urlOficial('https://trf2.jus.br.example.org/sites/default/publico/ato.pdf'));

// Recesso sem depender de importação, ano do servidor ou aprovação local.
const virada={...federal,disponibilizacao:"2026-12-17",dias:5};
for (const sigla of ["TRF2","SJRJ","TJRJ","TJSP","TRT1"]) {
  assert.deepEqual(resumoPrazo({...virada,sigla},new Set(),[]),
    {publicacao:"2026-12-18",inicio:"2027-01-21",fim:"2027-01-27"});
}
const trabalho={...virada,disponibilizacao:"2026-12-18",sigla:"TRT1",dias:8};
assert.deepEqual(resumoPrazo(trabalho,new Set(),[]),
  {publicacao:"2027-01-07",inicio:"2027-01-21",fim:"2027-02-01"});
assert.equal(resumoPrazo({...trabalho,sigla:"STJ",dias:1},new Set(),[])?.fim,"2027-02-01");
const saldo={...pub,disponibilizacao:"2026-12-11",dias:5};
const repetida={...pausa,inicio:"2026-12-20",fim:"2027-01-20",alcance:"tribunal" as const,origem:null};
assert.equal(resumoPrazo(saldo,new Set(),[repetida])?.fim,"2027-01-21");
assert.equal(resumoPrazo({...saldo,dias:4},new Set(),[])?.fim,"2026-12-18");
assert.equal(resumoPrazo({...saldo,tipo:"corridos",dias:7},new Set(),[])?.fim,"2027-01-22");
assert.equal(resumoPrazo({...saldo,dias:5},new Set(["2027-01-21"]),[])?.fim,"2027-01-22");
assert.deepEqual(resumoPrazo({...virada,disponibilizacao:"2028-01-10",dias:1},new Set(),[]),
 {publicacao:"2028-01-11",inicio:"2028-01-21",fim:"2028-01-21"});
assert.equal(resumoPrazo({...virada,disponibilizacao:"2027-01-20",dias:1},new Set(),[])?.inicio,"2027-01-22");
console.log("PASS: art. 220 CPC, CLT 775-A, STJ, saldo, sobreposição, ano seguinte e expediente");
// Saldo após o art. 220 chega à segunda de Carnaval. A sexta não é presumida.
const fev={...pub,disponibilizacao:"2026-12-15",dias:15};
assert.equal(resumoPrazo(fev,new Set(),[])?.fim,"2027-02-11");
assert.equal(resumoPrazo({...fev,dias:14},new Set(),[])?.fim,"2027-02-05");
