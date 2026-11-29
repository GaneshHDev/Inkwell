/** Public URL of the site, for metadata, sitemap and share previews. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const SITE_NAME = "Inkwell";
export const SITE_DESCRIPTION =
  "A calm, private journal. Write without clutter, track your writing streak, tag moods, and lock entries with encryption only you can open.";

/** Optional contact address shown in the privacy policy (set NEXT_PUBLIC_CONTACT_EMAIL). */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
