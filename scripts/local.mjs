import { execFileSync, spawn } from "node:child_process";
export function local() {
  const state = JSON.parse(
    execFileSync("npx", ["--yes", "supabase@3.7.0", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
  if (state.API_URL !== "http://127.0.0.1:54321" || !state.PUBLISHABLE_KEY)
    throw Error("Se requiere Supabase local");
  return state;
}
if (process.argv[1].endsWith("/local.mjs")) {
  const state = local();
  const child = spawn(
    "npm",
    [
      "run",
      process.argv.includes("--dev") ? "dev" : "start",
      "--",
      "-H",
      "127.0.0.1",
      "-p",
      "3001",
    ],
    {
      env: { ...process.env, PILOT_PUBLISHABLE_KEY: state.PUBLISHABLE_KEY },
      stdio: "inherit",
    },
  );
  child.on("exit", (code) => process.exit(code ?? 1));
}
