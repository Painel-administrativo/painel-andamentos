const consulta = "https://www3.tjrj.jus.br/portalservicos/#/consproc/consultaportal";
const prazo = 20 * 60 * 1000;

chrome.runtime.onMessage.addListener((mensagem, remetente, responder) => {
  if (!remetente.tab || !remetente.url) return;
  const url = new URL(remetente.url);
  if (mensagem.tipo === "iniciar" && remetente.frameId === 0 &&
      ["https://painel-andamentos-backend.vercel.app", "http://localhost:5000"].includes(url.origin) &&
      /^\d{13}819\d{4}$/.test(mensagem.numero) &&
      ["abrir", "baixar"].includes(mensagem.acao)) {
    iniciar(mensagem.numero, mensagem.acao).then(() => responder(true), () => responder(false));
    return true;
  }
  const painelConsulta = /^\/consultaprocessual\/$/.test(url.pathname) &&
    /^#\/consultaportal(?:[/?]|$)/.test(url.hash);
  const visualizador = url.pathname.startsWith("/visproc/");
  if (mensagem.tipo === "consultar" && url.origin === "https://www3.tjrj.jus.br" &&
      (painelConsulta || visualizador)) {
    consultar(remetente.tab.id).then(responder, () => responder(null));
    return true;
  }
});

async function iniciar(numero, acao) {
  const aba = await chrome.tabs.create({ url: "about:blank" });
  await chrome.storage.session.set({
    [aba.id]: { numero, acao, validade: Date.now() + prazo },
  });
  await chrome.tabs.update(aba.id, { url: consulta });
}

async function consultar(abaId) {
  const dados = (await chrome.storage.session.get(String(abaId)))[abaId];
  return dados?.validade > Date.now() ? dados : null;
}

// O Portal pode voltar ao Dashboard depois de selecionar o perfil.
async function retomarNoDashboard({ tabId, frameId, url }) {
  if (frameId !== 0) return;
  const destino = new URL(url);
  if (destino.origin !== "https://www3.tjrj.jus.br" ||
      !/^\/portalservicos\/?$/i.test(destino.pathname) ||
      !/^#\/dashboard(?:[/?]|$)/i.test(destino.hash)) return;

  const aba = await chrome.tabs.get(tabId);
  if (aba.url !== url || !await consultar(tabId)) return;
  await chrome.tabs.update(tabId, { url: consulta });
}

const aoNavegar = (detalhes) => retomarNoDashboard(detalhes).catch(console.error);
const filtroPortal = { url: [{ hostEquals: "www3.tjrj.jus.br", pathPrefix: "/portalservicos" }] };
chrome.webNavigation.onCompleted.addListener(aoNavegar, filtroPortal);
chrome.webNavigation.onHistoryStateUpdated.addListener(aoNavegar, filtroPortal);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(aoNavegar, filtroPortal);

// O Portal pode abrir outra aba na seleção de perfil ou no visualizador.
chrome.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
  const origem = new URL(url);
  const portalTJ = origem.origin === "https://www3.tjrj.jus.br" &&
    /^\/(portalservicos|idserverjus-front|visproc)(?:\/|$)/i.test(origem.pathname);
  if (!portalTJ && origem.href !== "about:blank") return;
  const solicitacao = await consultar(sourceTabId);
  if (solicitacao) {
    await chrome.storage.session.set({ [tabId]: solicitacao });
    const aba = await chrome.tabs.get(tabId).catch(() => null);
    if (aba?.url) await retomarNoDashboard({ tabId, frameId: 0, url: aba.url });
  }
});

chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(String(id)));
