window.addEventListener("prazzo:baixar-autos-tjrj", (event) => {
  if (typeof event.detail !== "string" || !/^\d{13}819\d{4}$/.test(event.detail)) return;
  chrome.runtime.sendMessage({ tipo: "iniciar", numero: event.detail }).catch(console.error);
});
