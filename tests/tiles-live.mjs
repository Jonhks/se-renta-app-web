// Manual smoke test only. One viewport, no prefetching, no CI.
import { chromium, devices } from "playwright-core";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:" + (Number(process.env.DEMO_PORT) || 3003);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage(devices["Pixel 5"]);
  const refs = [],
    responses = [],
    failures = [];
  const tiles = "https://tile.openstreetmap.org/";
  page.on("request", (r) => {
    if (r.url().startsWith(tiles)) refs.push(r.headers().referer);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(tiles))
      responses.push([r.status(), r.headers()["content-type"]]);
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(tiles)) failures.push(r.failure().errorText);
  });
  await page.goto(origin + "/?q=simulacion");
  await page
    .locator(".leaflet-tile")
    .first()
    .waitFor({ state: "attached", timeout: 10000 });
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".leaflet-tile")].every(
        (img) => img.complete,
      ),
    null,
    { timeout: 15000 },
  );
  console.log({ requests: refs.length, responses, failures });
  assert.deepEqual([...new Set(refs)], [origin + "/"]);
  assert.equal(failures.length, 0);
  assert.ok(
    responses.length > 0 &&
      responses.every(
        ([status, type]) => status === 200 && type?.startsWith("image/png"),
      ),
  );
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll(".leaflet-tile")].some(
        (img) => img.naturalWidth === 256 && img.naturalHeight === 256,
      ),
    ),
  );
  await page
    .locator(".leaflet-container")
    .screenshot({ path: "/tmp/se-renta-osm.png" });
} finally {
  await browser.close();
}
