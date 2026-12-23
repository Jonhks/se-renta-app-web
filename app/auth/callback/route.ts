import { origin, pilot } from "@/lib/pilot";
import { google } from "@/lib/runtime";
import { NextResponse } from "next/server";
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const db = google && code ? await pilot() : null;
  if (code && db && !(await db.auth.exchangeCodeForSession(code)).error)
    return NextResponse.redirect(origin);
  return NextResponse.redirect(origin + "/?error=auth");
}
