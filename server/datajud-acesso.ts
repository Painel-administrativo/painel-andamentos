// Chave compartilhada publicada em https://datajud-wiki.cnj.jus.br/api-publica/acesso/
// DATAJUD_APIKEY permite atualizar o acesso sem alterar o código dos consumidores.
const chavePublica = "TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==";
export function autorizacaoDatajud(valor = process.env.DATAJUD_APIKEY) {
  const chave = valor?.trim().replace(/^apikey\s+/i, "").trim() || chavePublica;
  return "APIKey " + chave;
}
