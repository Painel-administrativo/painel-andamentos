const intervalo = 350;
const aguardar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const normalizar = (texto) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function controle(texto) {
  const rotulo = normalizar(texto);
  return Array.from(document.querySelectorAll("button, a, [role='button'], [title], [aria-label]"))
    .filter((elemento) => !elemento.disabled && elemento.getClientRects().length > 0)
    .find((elemento) => [elemento.textContent, elemento.title, elemento.getAttribute("aria-label")]
      .some((valor) => valor && normalizar(valor) === rotulo));
}

async function esperar(obter, tentativas = 35) {
  for (let tentativa = 0; tentativa < tentativas; tentativa++) {
    const resultado = await obter();
    if (resultado) return resultado;
    await aguardar(intervalo);
  }
  return null;
}

function preencher(campo, valor) {
  campo.focus();
  const definirValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  definirValor.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
  campo.dispatchEvent(new Event("change", { bubbles: true }));
  campo.blur();
}

function numeroNaTela(numero) {
  const numeros = document.body.innerText.match(/\b\d{7}-\d{2}\.\d{4}\.8\.19\.\d{4}\b/g) ?? [];
  return numeros.some((valor) => valor.replace(/\D/g, "") === numero);
}

async function abrirVisualizador(numero) {
  const pesquisar = await esperar(() => controle("Pesquisar"));
  if (!pesquisar) return;
  const campos = Array.from(document.querySelectorAll("input:not([type]), input[type='text'], input[type='tel']"))
    .filter((campo) => !campo.disabled && campo.getClientRects().length > 0);
  // Em Consulta Por Número, o Portal insere ".8.19." entre dois campos.
  if (campos.length !== 2 || !document.body.innerText.includes(".8.19.")) return;
  preencher(campos[0], `${numero.slice(0, 7)}-${numero.slice(7, 9)}.${numero.slice(9, 13)}`);
  preencher(campos[1], numero.slice(16));
  if (campos[0].value.replace(/\D/g, "") !== numero.slice(0, 13) ||
      campos[1].value !== numero.slice(16)) return;
  pesquisar.click();
  const visualizador = await esperar(() => numeroNaTela(numero) && controle("Processo Eletrônico - Visualizador"));
  visualizador?.click();
}

async function baixar(numero) {
  const botao = await esperar(() => numeroNaTela(numero) && controle("Baixar o Processo Atual em PDF"));
  if (!botao) return;
  botao.click();
  const salvar = await esperar(() => controle("Salvar Processo Completo"));
  if (salvar && numeroNaTela(numero)) salvar.click();
}

async function executar() {
  const numero = await esperar(() => chrome.runtime.sendMessage({ tipo: "consultar" }), 12);
  if (!numero) return;
  if (location.pathname.startsWith("/visproc/")) {
    await baixar(numero);
  } else if (location.hash === "#/dashboard") {
    location.hash = "/consproc/consultaportal";
  } else if (location.hash.startsWith("#/consproc/consultaportal")) {
    await abrirVisualizador(numero);
  }
}

window.addEventListener("hashchange", () => executar().catch(console.error));
executar().catch(console.error);
