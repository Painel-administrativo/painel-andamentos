import assert from "node:assert/strict";
import { actorContext } from "../server/tenant-context.ts";
import { revisaoPlay } from "../server/revisao-play.ts";
process.env.PLAY_REVIEW_UID = "demo";
function test(uid, method, path) {
  let result;
  const res = { set() { }, status(n) { result = n; return { json() { } } }, json(o) { result = o } };
  actorContext.run({ role: "usuario", uid }, () => revisaoPlay({ method, path, query: {} }, res, () => result = "normal"));
  return result;
}
assert.equal(test("normal", "GET", "/portal/stripe"), "normal");
assert.equal(test("demo", "GET", "/portal/stripe").demonstracao, true);
assert.equal(test("demo", "GET", "/portal/publicacoes").itens.length, 3);
assert.equal(test("demo", "POST", "/portal/stripe"), 403);
assert.equal(test("demo", "GET", "/admin"), 403);
delete process.env.PLAY_REVIEW_UID;
assert.equal(test("demo", "GET", "/portal/stripe"), "normal");
