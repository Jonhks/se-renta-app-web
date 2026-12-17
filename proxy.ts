import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refresh before streaming. Server Components have read-only cookies.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const key = process.env.PILOT_PUBLISHABLE_KEY;
  if (!key) return response;
  const db = createServerClient("http://127.0.0.1:54321", key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const { name, value } of changes) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of changes)
          response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {}))
          response.headers.set(k, v);
      },
    },
  });
  await db.auth.getClaims();
  return response;
}
export const config = { matcher: ["/"] };
