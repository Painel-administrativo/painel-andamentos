function iniciarNoPortal(evento, acao) {
  if (typeof evento.detail !== "string" || !/^\d{13}819\d{4}$/.test(evento.detail)) return;
  if (!chrome.runtime?.id) return;
  evento.preventDefault();
  chrome.runtime.sendMessage({ tipo: "iniciar", numero: evento.detail, acao }).catch(console.error);
}

window.addEventListener("prazzo:baixar-autos-tjrj", (evento) => iniciarNoPortal(evento, "baixar"));
window.addEventListener("prazzo:abrir-processo-tjrj", (evento) => iniciarNoPortal(evento, "abrir"));
