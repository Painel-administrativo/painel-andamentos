const consulta = "https://www3.tjrj.jus.br/portalservicos/#/consproc/consultaportal";
const prazo = 20 * 60 * 1000;

chrome.runtime.onMessage.addListener((mensagem, remetente, responder) => {
  if (!remetente.tab || remetente.frameId !== 0) return;
  const url = new URL(remetente.url);
  if (mensagem.tipo === "iniciar" &&
      ["https://painel-andamentos-backend.vercel.app", "http://localhost:5000"].includes(url.origin) &&
      /^\d{13}819\d{4}$/.test(mensagem.numero)) {
    iniciar(mensagem.numero).then(() => responder(true), () => responder(false));
    return true;
  }
  if (mensagem.tipo === "consultar" && url.origin === "https://www3.tjrj.jus.br") {
    consultar(remetente.tab.id).then(responder, () => responder(null));
    return true;
  }
});

async function iniciar(numero) {
  const aba = await chrome.tabs.create({ url: "about:blank" });
  await chrome.storage.session.set({
    [aba.id]: { numero, validade: Date.now() + prazo },
  });
  await chrome.tabs.update(aba.id, { url: consulta });
}

async function consultar(abaId) {
  const dados = (await chrome.storage.session.get(String(abaId)))[abaId];
  return dados?.validade > Date.now() ? dados.numero : null;
}

// O visualizador aberto pelo próprio Portal pode aparecer em outra janela.
chrome.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
  const origem = new URL(url);
  if (origem.origin !== "https://www3.tjrj.jus.br" || !origem.pathname.startsWith("/visproc/")) return;
  const numero = await consultar(sourceTabId);
  if (numero) {
    await chrome.storage.session.set({ [tabId]: { numero, validade: Date.now() + prazo } });
  }
});

chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(String(id)));
