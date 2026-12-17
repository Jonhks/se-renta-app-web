import { origin, pilot } from "@/lib/pilot";
import { NextResponse } from "next/server";
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const db = await pilot();
  if (code && db && !(await db.auth.exchangeCodeForSession(code)).error)
    return NextResponse.redirect(origin);
  return NextResponse.redirect(origin + "/?error=auth");
}
