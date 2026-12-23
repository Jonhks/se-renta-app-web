import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { endpoint, key, publicDemo } from "./runtime";
export { origin } from "./runtime";
export async function pilot(readonly = false) {
  if (publicDemo || !key) return null;
  const jar = await cookies();
  return createServerClient(endpoint, key, {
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
