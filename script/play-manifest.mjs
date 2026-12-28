import { links } from "./play-assetlinks.mjs";
import { readFileSync as read } from "node:fs";
import assert from "node:assert/strict";
const dist = "dist/public";
const m = JSON.parse(read(dist + "/manifest.webmanifest"));
assert.equal(m.display, "standalone");
assert.equal(m.start_url, "/");
assert.match(read(dist + "/index.html", "utf8"), /manifest.webmanifest/);
assert.ok(m.icons.some(i => i.purpose === "monochrome"));
for (const icon of m.icons) {
  const buf = read(dist + icon.src);
  assert.equal(buf.readUInt32BE(16) + "x" + buf.readUInt32BE(20), icon.sizes);
}
assert.equal(links(""), null);
assert.throws(() => links("invalida"));
assert.equal(links(Array(32).fill("AF").join(":"))[0].target.package_name, "br.app.prazzo.twa");
assert.ok(JSON.parse(read("vercel.json")).headers.some(h => h.source === "/manifest.webmanifest" && h.headers[0].value === "application/manifest+json"));
