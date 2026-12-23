// Static server component fixture. Access control and writes are exercised separately in PostgreSQL.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { limits, switches } from "../lib/policy.ts";
import Panel from "../app/panel.tsx";
import CommunityBox from "../app/community.tsx";
const id = "00000000-0000-4000-8000-000000000001";
const cfg = {
  version: 2,
  days: 14,
  extended: 20,
  trusted: 20,
  fraud: 3,
  inactive: 2,
  daily: 10,
  hourly: 30,
  witnesses: 2,
  minimum_hours: 24,
  points: 1,
  bronze: 1,
  silver: 5,
  gold: 20,
  alerts: true,
  honors: true,
  publishing: true,
  confirmations: true,
  inactivity: true,
};
const member = {
  id,
  honor_alias: "Vecina_01",
  awards: ["Primera huella"],
  score: 2,
  contributions: 2,
};
const admin = {
  stats: { members: 1, active: 1, pending: 1, awards: 1, revoked: 0 },
  versions: [cfg, { ...cfg, version: 1 }],
  members: [member],
  feedback: [{ id, sender: id, message: "Revisar el letrero" }],
  reports: [
    {
      id,
      author: id,
      active: true,
      state: "green",
      description: "<script>alert(1)</script>",
      eligible: 2,
      witnesses: 2,
      yes: 2,
      risk: 0,
      bad: 0,
      gone: 0,
      price: 9200,
    },
  ],
  history: [
    {
      id: 1,
      actor: id,
      action: "config 2",
      reason: "Cambio de prueba",
      recorded_at: "2026-12-17",
    },
  ],
};
const info = {
  member,
  board: [member],
  honors: true,
  inbox: [{ message: "Aporte verificado", created_at: "2026-12-17" }],
  thresholds: [1, 5, 20],
};
const markup = renderToStaticMarkup(
  createElement(
    "main",
    null,
    createElement("h1", null, "Se Renta"),
    createElement(CommunityBox.default ?? CommunityBox, { info, signed: true }),
    createElement(Panel.default ?? Panel, {
      admin,
      queue: [
        {
          id,
          category: "credit",
          requester: id,
          report: id,
          explanation: "Nueva revisión",
          opened_at: "2026-12-19",
        },
      ],
      page: 0,
      term: "",
      appeals: [
        { id, description: "Letrero", explanation: "Solicito revisión" },
      ],
    }),
  ),
);
const css = (await readFile("app/globals.css", "utf8")).replace(
  /^@import.*$/gm,
  "",
);
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  for (const width of [320, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.setContent(
      '<!doctype html><html lang="es"><head><title>Panel de prueba</title><style>' +
        css +
        "</style></head><body>" +
        markup +
        "</body></html>",
    );
    await page
      .locator("details")
      .evaluateAll((items) => items.forEach((item) => (item.open = true)));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Desbordamiento a " + width + "px",
    );
    assert.equal(
      await page
        .locator('input[name="services"],input[name="calculator"]')
        .count(),
      0,
    );
    assert.equal(await page.locator("main article script").count(), 0);
    assert.ok(
      await page
        .getByRole("button", { name: "Corroborar", exact: true })
        .isEnabled(),
    );
    const rules = page.locator('form:has(input[name="witnesses"])');
    for (const [key, [, min, max]] of Object.entries(limits)) {
      const field = rules.locator('input[name="' + key + '"]');
      assert.equal(await field.inputValue(), String(cfg[key]));
      for (const n of [min - 1, min, max, max + 1]) {
        await field.fill(String(n));
        assert.equal(
          await field.evaluate((el) => el.checkValidity()),
          n >= min && n <= max,
          key,
        );
      }
      await field.fill(String(cfg[key]));
    }
    for (const key of Object.keys(switches)) {
      const field = rules.locator('input[name="' + key + '"]');
      assert.equal(await field.isChecked(), cfg[key]);
      await field.uncheck();
      await field.check();
    }
    assert.equal(
      await rules.locator('[name="services"],[name="calculator"]').count(),
      0,
    );
    await rules.locator('[name="reason"]').fill("Prueba de reglas");
    assert.ok(await rules.evaluate((form) => form.checkValidity()));
    await page.getByLabel("Restaurar reglas").selectOption("1");
    await page.addScriptTag({
      path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
    });
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    );
    assert.deepEqual(issues, []);
    await page.close();
    console.log("Panel", width, "OK");
  }
} finally {
  await browser.close();
}
