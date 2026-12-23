// Only permit the pilot project from an explicitly enabled Vercel preview.
export const hosted = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const host = process.env.VERCEL_URL ?? "";
export const preview =
  process.env.VERCEL_ENV === "preview" &&
  process.env.PILOT_PRIVATE === "1" &&
  /^[a-z0-9-]+\.vercel\.app$/.test(host);
export const endpoint = hosted
  ? "https://sdawkzzdfzrfllfkorka.supabase.co"
  : "http://127.0.0.1:54321";
export const origin =
  hosted && preview ? "https://" + host : "http://127.0.0.1:3001";
export const key =
  !hosted || preview ? process.env.PILOT_PUBLISHABLE_KEY : undefined;
export const google = process.env.PILOT_GOOGLE_ENABLED === "1";
export const publicDemo =
  process.env.VERCEL_ENV === "production" ||
  (!hosted && process.env.PUBLIC_DEMO === "1");
