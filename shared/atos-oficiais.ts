import type { RegraCalendario } from "./calendario";

// Apenas atos conferidos. A data de publicação só se desloca se não houver expediente.
const federal = "https://trf2.jus.br/sites/default/publico/motivo-ato/2026-02/SEI_1551034_Portaria_PRES_30.pdf";
const estadual = "https://www.tjrj.jus.br/documents/d/portal-conhecimento/suspensao-prazos-1a-e-2a-instancia_2026_seesc";
const cpc = "https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2015/lei/l13105.htm#art220";
function ato(inicio:string,fim:string,efeito:RegraCalendario["efeito"],ato:string,local:string,fonte:string):RegraCalendario{
 return {inicio,fim,efeito,ato,motivo:ato,local,fonte,alcance:"tribunal",origem:null};
}
const nacional = ato("2026-11-12","2026-11-13","suspensao_prazo","Portaria CNJ 551/2026, arts. 1º e 2º","Nacional","https://trf2.jus.br/sites/default/publico/motivo-ato/2026-11/portaria-presidencia-n-551-de-13-de-novembro-de-2026-cnj.pdf");
const atos: Record<string,RegraCalendario[]> = {
 TRF2:[
  ato("2026-10-30","2026-10-30","dia_nao_util","Portarias PRES/TRF2 30 e 31/2026 · Dia do Servidor","TRF2 e SJRJ",federal),
  ato("2026-12-07","2026-12-08","dia_nao_util","Portarias PRES/TRF2 30, 31 e 32/2026 · Ponto facultativo e Dia da Justiça","TRF2, SJRJ e SJES",federal),
  ato("2026-12-09","2026-12-11","informativo","Portaria PRES/TRF2 611/2026 · Verificar envolvimento da Caixa ou obrigações de sua atuação financeira. Suspensão condicional não aplicada automaticamente.","TRF2, SJRJ e SJES","https://trf2.jus.br/sites/default/publico/2026-12/02-sei_2172625_portaria_pres_611.pdf"),
  ato("2026-12-20","2027-01-06","dia_nao_util","Recesso da Justiça Federal · Lei 5.010/1966, art. 62, I","TRF2","https://trf2.jus.br/trf2/atendimento/prazos-suspensos-feriados"),
  ato("2026-12-20","2027-01-20","suspensao_prazo","CPC, art. 220 · prazos processuais cíveis","TRF2",cpc)
 ],
 TJRJ:[
  ato("2026-12-20","2027-01-06","dia_nao_util","Recesso forense · calendário oficial do TJRJ","TJRJ",estadual),
  ato("2026-12-08","2026-12-08","dia_nao_util","Lei estadual 10.633/2024, art. 83, I · Dia da Justiça","TJRJ",estadual),
 ],
 STJ:[
  ato("2026-12-07","2026-12-08","dia_nao_util","Portaria STJ/GDG 1.010/2025 · Ponto facultativo e Dia da Justiça","STJ","https://www.stj.jus.br/sites/portalp/Paginas/Comunicacao/Noticias/2026/2122026-Tribunal-nao-tera-expediente-nos-dias-7-e-8-de-dezembro.aspx")
 ]
};
export function atosOficiais(tribunal:string|null) {
 return [nacional,...(tribunal?atos[tribunal]??[]:[])];
}
