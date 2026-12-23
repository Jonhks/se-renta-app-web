import assert from "node:assert/strict";
import { chromium, devices } from "playwright-core";
import { readFile } from "node:fs/promises";
// Local production simulation only. No requests to OSM, even when offline.
const origin = "http://127.0.0.1:" + (Number(process.env.DEMO_PORT) || 3003);
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const page = await browser.newPage(devices["Pixel 5"]);
  page.setDefaultTimeout(12000);
  const errors = [],
    refs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let available = false;
  const image = await readFile("public/icon-192.png");
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === "tile.openstreetmap.org") {
      refs.push(request.headers().referer);
      return available
        ? route.fulfill({ contentType: "image/png", body: image })
        : route.abort();
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + "/?q=privado#crear-aviso");
  const retry = page.getByRole("button", { name: "Reintentar mapa" });
  await retry.waitFor();
  await page.locator("#crear-aviso input").fill("9123");
  available = true;
  await retry.click();
  await page.waitForFunction(
    () => document.querySelector(".leaflet-tile-loaded")?.naturalWidth === 192,
  );
  await retry.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#crear-aviso input").inputValue(), "9123");
  assert.ok(refs.length > 1);
  assert.deepEqual([...new Set(refs)], [origin + "/"]);
  console.log("Recuperación y privacidad de Referer OK");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  const reply = await page.reload();
  assert.equal(reply.status(), 503);
  assert.equal(reply.headers()["cache-control"], "no-store");
  await page.getByText("No hay conexión").waitFor();
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await page.context().setOffline(false);
  await page.getByText("Intentar de nuevo").click();
  await page.locator("#crear-aviso").waitFor();
  assert.deepEqual(errors, []);
  console.log("PWA offline y reconexión OK");
} finally {
  await browser.close();
}
