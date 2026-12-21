/**
 * Canonical site origin, shared by metadata, sitemap, robots, OG images and
 * JSON-LD. Prefers NEXT_PUBLIC_SITE_URL, falling back to the existing
 * NEXT_PUBLIC_APP_URL (used by auth/billing) so there's one origin to set in
 * production. Public value, not a secret (G5). Defaults to localhost for dev.
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  process.env.NEXT_PUBLIC_APP_URL ??
  'http://localhost:3000'
).replace(/\/$/, '');

/** Absolute URL for a site-relative path (sitemap/robots/JSON-LD need absolute). */
export function absUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
