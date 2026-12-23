import { test } from "node:test";
import assert from "node:assert/strict";
import { invitedUser } from "../lib/access.ts";

test("Acceso requiere confirmación e invitación Google de servidor", () => {
  const account = {
    email_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: { pilot: true, provider: "google" },
  };
  assert.equal(invitedUser(account), true);
  for (const user of [
    undefined,
    null,
    { ...account, email_confirmed_at: null },
    { ...account, app_metadata: {}, user_metadata: account.app_metadata },
    { ...account, app_metadata: { provider: "google", pilot: "true" } },
    { ...account, app_metadata: { provider: "email", pilot: true } },
    { ...account, app_metadata: { provider: "google", role: "admin" } },
  ])
    assert.equal(invitedUser(user), false);
});
