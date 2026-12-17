import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
export const origin = "http://127.0.0.1:3001";
export async function pilot(readonly = false) {
  const key = process.env.PILOT_PUBLISHABLE_KEY;
  if (!key) return null;
  const jar = await cookies();
  return createServerClient("http://127.0.0.1:54321", key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (changes) => {
        if (readonly) return;
        for (const { name, value, options } of changes)
          jar.set(name, value, options);
      },
    },
  });
}
