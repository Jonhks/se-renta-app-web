import type { User } from "@supabase/supabase-js";

// UX guard only. Private RPCs recheck the live account on every operation.
export function invitedUser(user: User | null | undefined) {
  return (
    !!user?.email_confirmed_at &&
    user.app_metadata.provider === "google" &&
    user.app_metadata.pilot === true
  );
}
