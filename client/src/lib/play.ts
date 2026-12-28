export function origemPlay(url: string, referrer: string, storage: Pick<Storage, "getItem" | "setItem">) {
  const store = new URL(url).searchParams.get("origem") === "play" || /^android-app:\/\/br\.app\.prazzo\.twa(?:\/|$)/.test(referrer);
  try {
    if (store) storage.setItem("prazzo:play", "1");
    return store || storage.getItem("prazzo:play") === "1";
  } catch { return true; }
}
// Somente apresentação. A assinatura é sempre validada pelo servidor.
export const play = typeof window !== "undefined" && (() => {
  try { return origemPlay(location.href, document.referrer, sessionStorage); }
  catch { return true; }
})();
