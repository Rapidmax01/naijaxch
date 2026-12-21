/**
 * NGX distribution-licence gate (GUARDRAIL G3).
 *
 * Serving NGX market data to users requires a distribution licence (or a
 * sub-licence via a redistributor). The trigger is *displaying* the data, not
 * charging for it — so a free launch carries the same obligation as a paid one.
 *
 * This module is the single source of truth for "are we allowed to serve a live
 * NGX feed yet?". A live feed is used only when BOTH are true:
 *   1. it is configured  (NGX_DATA_API_BASE + NGX_DATA_API_KEY), and
 *   2. the licence is explicitly granted  (NGX_LICENSE=granted).
 *
 * If a live feed is configured WITHOUT the licence flag we FAIL LOUDLY rather
 * than silently downgrade — so a misconfiguration can never leak licensed data
 * to users. Until the licence is in place the app runs on clearly-labelled
 * sample/synthetic data, which is safe to demo, raise, and pre-sell against.
 */

/** True when a real NGX feed is wired (API base + key present). */
export function ngxFeedConfigured(): boolean {
  return Boolean(process.env.NGX_DATA_API_BASE && process.env.NGX_DATA_API_KEY);
}

/** True only when the NGX distribution licence is explicitly marked granted. */
export function ngxLicenseGranted(): boolean {
  return (process.env.NGX_LICENSE ?? '').trim().toLowerCase() === 'granted';
}

/** A live NGX feed may be served only when configured AND licensed. */
export function liveNgxDataEnabled(): boolean {
  return ngxFeedConfigured() && ngxLicenseGranted();
}

/** True when users are seeing sample/placeholder data (no licensed live feed). */
export function usingSampleData(): boolean {
  return !liveNgxDataEnabled();
}

/**
 * Hard compliance gate. Throws if a live NGX feed is configured but the licence
 * flag is not granted — prevents ever serving licensed NGX data pre-agreement
 * (G3). Call at any point that would activate the real feed.
 */
export function assertNgxDataCompliant(context: string): void {
  if (ngxFeedConfigured() && !ngxLicenseGranted()) {
    throw new Error(
      `Refusing a live NGX feed (${context}): NGX_DATA_API_* are set but NGX_LICENSE is not "granted". ` +
        'Serving NGX market data to users requires a distribution licence or redistribution agreement (G3). ' +
        'Set NGX_LICENSE=granted only once that is in place.',
    );
  }
}
