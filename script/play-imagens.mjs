import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
for (const [path, w, h] of [["client/public/icon-512", 512, 512], ["play/Destaque", 1024, 500]]) {
  const f = readFileSync(path + ".png");
  assert.equal(f.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(f.readUInt32BE(16), w);
  assert.equal(f.readUInt32BE(20), h);
  assert.equal(f[25], w === 512 ? 6 : 2);
  assert.ok(f.length < 1024 * 1024);
}
for (const file of ["Carteira", "Publicacoes"]) {
  const f = readFileSync("play/" + file + ".jpg");
  const i = f.indexOf(Buffer.from([255, 192]));
  assert.ok(i > 0);
  assert.equal(f.readUInt16BE(i + 5), 2400);
  assert.equal(f.readUInt16BE(i + 7), 1080);
  assert.equal(f[i + 9], 3);
}
