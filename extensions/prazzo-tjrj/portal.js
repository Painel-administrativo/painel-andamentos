const intervalo = 350;
const aguardar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const normalizar = (texto) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function controle(texto, aceitarDesabilitado = false) {
  const rotulo = normalizar(texto);
  return Array.from(document.querySelectorAll("button, a, [role='button'], [title], [aria-label]"))
    .filter((elemento) => elemento.getClientRects().length > 0 &&
      (aceitarDesabilitado || (!elemento.matches(":disabled") && elemento.getAttribute("aria-disabled") !== "true")))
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

function camposCnj(pesquisar) {
  for (let bloco = pesquisar.parentElement; bloco && bloco !== document.body; bloco = bloco.parentElement) {
    if (!/\.\s*8\s*\.\s*19\s*\./.test(bloco.innerText)) continue;
    const campos = Array.from(bloco.querySelectorAll("input"))
      .filter((campo) => ["text", "tel", "search", "number"].includes(campo.type) &&
        !campo.matches(":disabled") && !campo.readOnly && campo.getClientRects().length > 0);
    if (campos.length === 2) return campos;
    const unidades = campos.filter((campo) => campo.maxLength === 4);
    const prefixos = campos.filter((campo) => [13, 15].includes(campo.maxLength));
    if (unidades.length === 1 && prefixos.length === 1) return [prefixos[0], unidades[0]];
  }
  return null;
}

async function abrirVisualizador(numero) {
  const campos = await esperar(() => {
    const pesquisar = controle("Pesquisar", true);
    return pesquisar && camposCnj(pesquisar);
  });
  if (!campos) return;
  const [prefixo, unidade] = campos;
  const digitos = (campo) => campo.value.replace(/\D/g, "");
  const inicio = numero.slice(0, 13);
  const final = numero.slice(16);
  const prefixoFormatado = inicio.replace(/^(\d{7})(\d{2})(\d{4})$/, "$1-$2.$3");
  preencher(prefixo, prefixo.type === "number" ? inicio : prefixoFormatado);
  if (digitos(prefixo) !== inicio) preencher(prefixo, inicio);
  preencher(unidade, final);
  const pesquisar = await esperar(() => controle("Pesquisar"));
  if (!pesquisar || digitos(prefixo) !== inicio || digitos(unidade) !== final) return;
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

  } else if (location.hash.startsWith("#/consproc/consultaportal")) {
    await abrirVisualizador(numero);
  }
}

window.addEventListener("hashchange", () => executar().catch(console.error));
executar().catch(console.error);
