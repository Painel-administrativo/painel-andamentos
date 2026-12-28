import assert from "node:assert/strict";
import { readFileSync as read } from "node:fs";
for (const name of ["termos", "privacidade"]) {
  const html = read("dist/public/" + name + ".html", "utf8");
  assert.match(html, /18 anos ou mais/);
  assert.match(html, /href="\/excluir-conta.html"/);
}
const page = read("dist/public/excluir-conta.html", "utf8");
for (const item of ["mailto:", "subject=Excluir", "seis meses", "Cancelar assinatura", "anexos"]) assert.ok(page.includes(item));
for (const name of ["Perfil", "Empresa"]) assert.match(read("client/src/components/" + name + ".tsx", "utf8"), /excluir-conta.html/);
