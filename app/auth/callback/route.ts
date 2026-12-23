import { origin, pilot } from "@/lib/pilot";
import { google } from "@/lib/runtime";
import { invitedUser } from "@/lib/access";
import { NextResponse } from "next/server";

function back(path: string) {
  return NextResponse.redirect(origin + path, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const db = google && code ? await pilot() : null;
  if (!db || !code) return back("/?error=auth");
  const { data, error } = await db.auth.exchangeCodeForSession(code);
  if (error || !data.session) return back("/?error=auth");
  if (!invitedUser(data.user)) {
    await db.auth.signOut({ scope: "local" });
    return back("/?error=invite");
  }
  // Require the private backend to accept this session before rendering.
  const home = await db.rpc("community_home");
  if (home.error || !home.data) {
    await db.auth.signOut({ scope: "local" });
    return back(
      home.error?.code === "42501" ? "/?error=invite" : "/?error=auth",
    );
  }
  return back(home.data.member ? "/" : "/#mi-comunidad");
}
