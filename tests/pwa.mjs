import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const manifest = JSON.parse(readFileSync("public/manifest.json","utf8"));
test("manifest de instalación e iconos PNG con tamaños reales", () => {
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  for (const icon of manifest.icons) {
    const n = parseInt(icon.sizes, 10);
    const png = readFileSync("public" + icon.src);
    assert.equal(png.readUInt32BE(16), n);
    assert.equal(png.readUInt32BE(20), n);
  }
});
test("worker no intercepta escrituras, datos ni solicitudes externas; navegación offline sin caché", async () => {
  const handlers = {};
  const self = {addEventListener:(name, fn)=>handlers[name]=fn,location:{origin:"https://pilot.example"}};
  vm.runInNewContext(readFileSync("public/sw.js","utf8"), {self,URL,Response,fetch:async()=>{throw new Error("offline")}});
  const request = {method:"GET",mode:"navigate",url:"https://pilot.example/"};
  for (const change of [{method:"POST"},{mode:"cors"},{url:"https://other.example/"}]) {
    let captured = false;
    handlers.fetch({request:{...request,...change},respondWith:()=>{captured=true}});
    assert.equal(captured,false);
  }
  let response;
  handlers.fetch({request,respondWith:r=>response=r});
  const res = await response;
  assert.equal(res.status,503);
  assert.equal(res.headers.get("Cache-Control"),"no-store");
  assert.match(await res.text(),/No hay conexión/);
});
