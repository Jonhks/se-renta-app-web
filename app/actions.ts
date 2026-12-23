"use server";
import { google } from "@/lib/runtime";
import { origin, pilot } from "@/lib/pilot";
import { limits, switches } from "@/lib/policy";
import { redirect } from "next/navigation";
export async function login() {
  const db = await pilot();
  if (!db || !google) redirect("/?error=auth");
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
  const patch = Object.fromEntries([
    ...Object.keys(limits).map((k) => [k, num(k)]),
    ...Object.keys(switches).map((k) => [k, form.has(k)]),
  ]);
  if (
    (action === "resolve" &&
      !["restore", "uphold"].includes(val("decision"))) ||
    (action === "review" && !["verify", "hide"].includes(val("decision")))
  )
    redirect("/?error=write");
  if (action === "decide" && !["accept", "reject"].includes(val("decision")))
    redirect("/?error=write");
  const result =
    action === "request"
      ? await db.rpc("request_review", {
          kind: val("kind"),
          target,
          context_text: val("explanation"),
          amount: num("price"),
          details: val("details") || null,
        })
      : action === "decide"
        ? await db.rpc("decide_review", {
            ticket: target,
            approve: val("decision") === "accept",
            reference_text: val("evidence"),
          })
        : action === "manage"
          ? await db.rpc("manage_community", {
              operation: val("operation"),
              target,
              reason: val("reason"),
            })
          : action === "member"
            ? await db.rpc("member_action", {
                operation: val("operation"),
                content: val("content"),
              })
            : action === "appeal"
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
                      ? await db.rpc("change_policy", {
                          patch,
                          expected: num("version"),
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
  const dest = new URL("/", origin);
  const back = new URLSearchParams(val("back"));
  for (const k of [
    "page",
    "zone",
    "q",
    "min",
    "max",
    "state",
    "desk",
    "lookup",
  ]) {
    const value = back.get(k);
    if (value) dest.searchParams.set(k, value.slice(0, 80));
  }
  if (result.error) dest.searchParams.set("error", "write");
  else dest.searchParams.set("saved", "1");
  if (["decide", "manage", "resolve", "config", "review"].includes(action))
    dest.hash = "admin";
  redirect(dest.pathname + dest.search + dest.hash);
}
