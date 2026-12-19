import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
function config(env) {
  const raw = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "-e",
      `const {preview,endpoint,origin,key}=require('./lib/runtime.ts');console.log(JSON.stringify({preview,endpoint,origin,enabled:Boolean(key)}))`,
    ],
    {
      env: { PATH: process.env.PATH, PILOT_PUBLISHABLE_KEY: "fixture", ...env },
      encoding: "utf8",
    },
  );
  return JSON.parse(raw);
}
test("La configuración exige preview explícito y rechaza hosts ajenos y producción", () => {
  const pilot = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_URL: "piloto-ejemplo.vercel.app",
    PILOT_PRIVATE: "1",
  };
  assert.equal(config({}).endpoint, "http://127.0.0.1:54321");
  assert.equal(config({ ...pilot, VERCEL_ENV: "production" }).enabled, false);
  assert.equal(config({ ...pilot, PILOT_PRIVATE: "" }).enabled, false);
  assert.equal(
    config({ ...pilot, VERCEL_URL: "piloto.vercel.app.example.org" }).enabled,
    false,
  );
  const valid = config(pilot);
  assert.equal(valid.origin, "https://piloto-ejemplo.vercel.app");
  assert.equal(valid.endpoint, "https://sdawkzzdfzrfllfkorka.supabase.co");
  assert.equal(valid.enabled, true);
});
