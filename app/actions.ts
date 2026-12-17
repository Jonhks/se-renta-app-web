"use server";
import { origin, pilot } from "@/lib/pilot";
import { redirect } from "next/navigation";
export async function login() {
  const db = await pilot();
  if (!db || !process.env.PILOT_GOOGLE_ENABLED) redirect("/?error=auth");
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: origin + "/auth/callback" },
  });
  if (error) redirect("/?error=auth");
  redirect(data.url);
}
export async function logout() {
  const db = await pilot();
  await db?.auth.signOut({ scope: "local" });
  redirect("/");
}
export async function submit(form: FormData) {
  const db = await pilot();
  if (!db) redirect("/?error=local");
  const val = (k: string) => String(form.get(k) ?? "").trim();
  const num = (k: string) => (val(k) ? Number(val(k)) : null);
  const target = val("target") || null;
  const action = val("action");
  const result =
    action === "appeal"
      ? await db.rpc("appeal_rental", {
          target,
          explanation: val("explanation"),
        })
      : action === "resolve"
        ? await db.rpc("resolve_appeal", {
            target,
            allow_restore: val("decision") === "restore",
            reference: val("evidence"),
          })
        : action === "vote"
          ? await db.rpc("cast_signal", {
              target,
              choice: val("choice") || null,
            })
          : action === "review"
            ? await db.rpc("review_rental", {
                target,
                evidence_ref: val("evidence"),
                approve: val("decision") === "verify",
              })
            : action === "config"
              ? await db.rpc("configure_rentals", {
                  d: num("days"),
                  x: num("extended"),
                  f: num("fraud"),
                  i: num("inactive"),
                  t: num("trusted"),
                  reason: val("reason"),
                  restore: num("restore"),
                })
              : action === "save"
                ? await db.rpc("save_rental", {
                    target,
                    lat: num("lat"),
                    lng: num("lng"),
                    amount: num("price"),
                    details: val("details") || null,
                  })
                : { error: true };
  redirect(result.error ? "/?error=write" : "/?saved=1");
}
