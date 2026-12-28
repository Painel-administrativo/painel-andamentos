import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function links(input) {
  if (!input?.trim()) return null;
  const fingerprints = input.split(",").map(item => item.trim().toUpperCase());
  for (const fp of fingerprints) {
    if (!/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp)) throw Error("PLAY_SHA256 deve conter a impressão pública do certificado de assinatura do app no Play Console.");
  }
  return [{
    relation: ["delegate_permission/common.handle_all_urls"], target: {
      namespace: "android_app", package_name: "br.app.prazzo.twa", sha256_cert_fingerprints: fingerprints
    }
  }];
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const records = links(process.env.PLAY_SHA256);
  const dir = "dist/public/.well-known";
  if (records) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(dir + "/assetlinks.json", JSON.stringify(records, null, 2) + "\n");
  } else {
    rmSync(dir + "/assetlinks.json", { force: true });
    console.warn("Sem PLAY_SHA256. A verificação da TWA ainda não está disponível.");
  }
}
