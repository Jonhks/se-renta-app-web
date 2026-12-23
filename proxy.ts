import { endpoint, key, hosted, preview, publicDemo } from "./lib/runtime";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refresh before streaming. Server Components have read-only cookies.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (publicDemo)
    return request.nextUrl.pathname === "/" &&
      ["GET", "HEAD"].includes(request.method)
      ? response
      : new NextResponse(null, { status: 404 });
  if (hosted && (!preview || !key))
    return new NextResponse(null, { status: 404 });
  if (!key) return response;
  const db = createServerClient(endpoint, key, {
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
export const config = { matcher: ["/", "/auth/callback"] };
