import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
});
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (route) => route.abort());
    await page.goto("http://127.0.0.1:3002");
    await page.getByRole("link", { name: /Cómo participar/ }).click();
    assert.equal(new URL(page.url()).hash, "#pasos");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.goto("http://127.0.0.1:3001");
    await page.locator(".leaflet-container").waitFor({ timeout: 15000 });
    assert.ok(await page.getByText(/reportes visibles/).isVisible());
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Mapa y landing", width, "OK");
  }
} finally {
  await browser.close();
}
