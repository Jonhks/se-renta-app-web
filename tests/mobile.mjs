import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
});
const app = "http://127.0.0.1:" + (Number(process.env.APP_PORT) || 3001);
const landing = "http://127.0.0.1:" + (Number(process.env.LANDING_PORT) || 3002);
const problems = new Set();
async function audit(page) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const issues = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return result.violations.map((v) => [
      v.id,
      v.nodes.map((n) => n.target.join(" ")).slice(0, 3),
    ]);
  });
  for (const issue of issues) problems.add(JSON.stringify(issue));
}
const noOverflow = async (page) =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Desbordamiento horizontal",
  );
try {
  for (const width of [320, 375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (route) => route.abort());
    if (!process.env.APP_ONLY) {
      await page.goto(landing);
      await page.getByRole("link", { name: /Ver cómo funciona/ }).click();
      assert.equal(new URL(page.url()).hash, "#demo");
      await page.getByRole("button", { name: /Crea tu aviso/ }).click();
      await page.getByRole("button", { name: /Marcar punto de ejemplo/ }).click();
      await page.getByLabel(/Precio mensual/).fill("9200");
      await page.getByRole("button", { name: "Publicar aviso simulado" }).click();
      assert.ok(await page.getByText(/9,200/).isVisible());
      await page.getByRole("button", { name: /Valida otro aviso/ }).click();
      assert.ok(await page.getByText("Posible riesgo", {exact:true}).isVisible());
      await page.getByText("Antes de firmar", { exact: true }).click();
      assert.ok(await page.getByText(/Visita la vivienda/).isVisible());
      await noOverflow(page);
      await audit(page);
    }
    await page.goto(app);
    await page.locator(".leaflet-container").waitFor({ timeout: 15000 });
    assert.ok(await page.getByText(/reportes visibles/).isVisible());
    assert.equal(await page.getByText("Moderación y reglas").count(), 0);
    await noOverflow(page);
    await audit(page);
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement?.textContent),
      "Saltar a los resultados",
    );
    await page.keyboard.press("Enter");
    await page.waitForURL("**/#resultados");
    await page.getByLabel("Zona aproximada").selectOption("roma");
    await page.getByLabel("Desde MXN").fill("9500");
    await page.getByLabel("Hasta MXN").fill("8000");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.getByText(/Revisa el intervalo/).waitFor();
    await page.getByLabel("Hasta MXN").fill("10500");
    await page.getByLabel("Palabras del letrero").fill("Balcón");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("max") === "10500");
    await page.getByRole("heading", { name: /Roma y Condesa/ }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("q"), "Balcón");
    await noOverflow(page);
    await page.getByRole("link", { name: "Limpiar filtros" }).click();
    await page.waitForURL(app + "/");
    await page.locator(".leaflet-container").waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, "px OK");
  }
  assert.deepEqual([...problems], []);
} finally {
  await browser.close();
}
