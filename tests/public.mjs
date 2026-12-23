import { chromium, devices } from "playwright-core";
import assert from "node:assert/strict";
const app = "http://127.0.0.1:" + (Number(process.env.DEMO_PORT) || 3003),
  landing = "http://127.0.0.1:" + (Number(process.env.LANDING_PORT) || 3002);
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  for (const device of ["iPhone 13", "Pixel 5"]) {
    const page = await browser.newPage(devices[device]);
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.hostname.endsWith(".supabase.co")) errors.push("Supabase");
      return url.hostname === "127.0.0.1" ? r.continue() : r.abort();
    });
    for (const [url, sha, target] of [
      [landing, process.env.LANDING_SHA, "https://se-renta-app-web.vercel.app"],
      [app, process.env.APP_SHA, "https://se-renta-landing.vercel.app"],
    ]) {
      assert.equal((await page.goto(url)).status(), 200);
      const footer = await page.locator("footer").last().innerText();
      assert.match(footer, /v2\.0\.0-beta · Commit: [a-f0-9]{7}/);
      if (sha) assert.ok(footer.includes(sha));
      assert.ok(await page.locator('a[href^="' + target + '"]').count());
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      console.log(device, footer.slice(-60));
    }
    // External tiles are intentionally blocked here: verify our own fallback
    // without hitting the volunteer OSM service during automated tests.
    await page.locator('.leaflet-tile[referrerpolicy="strict-origin"]').first().waitFor({state:"attached"});
    await page.getByText("El mapa base no está disponible por ahora.", {exact:false}).waitFor();
    await page.getByText("8 reportes visibles", {exact:false}).waitFor();
    assert.equal(await page.locator("#crear-aviso").count(), 1);
    const form = page.locator("#crear-aviso");
    await form.locator("input").fill("9900");
    await form.getByText("Crear aviso simulado").click();
    await form.getByText("Editar ejemplo").click();
    await form.locator("input").fill("9700");
    await form.getByText("Crear aviso simulado").click();
    await form.getByText(/9,700/).waitFor();
    await form.getByText("Posible riesgo", { exact: true }).click();
    await form.getByText(/Señal simulada/).waitFor();
    await page.getByRole("searchbox", {name:"Palabras del letrero"}).fill("anticipo");
    await page.getByRole("button", {name:"Buscar", exact:true}).click();
    await page.getByText("1 reportes visibles", {exact:false}).waitFor();
    await page.getByRole("link", {name:"Limpiar filtros"}).click();
    await page.getByText("8 reportes visibles", {exact:false}).waitFor();
    assert.equal((await page.request.post(app)).status(), 404);
    assert.equal(
      (await page.request.get(app + "/auth/callback")).status(),
      404,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
