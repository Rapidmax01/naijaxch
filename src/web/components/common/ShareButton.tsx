'use client';

/**
 * ShareButton — native share sheet (mobile) with a copy-link fallback.
 *
 * Shares the current page URL, which unfurls with an auto-generated OG card.
 * No PII leaves the app — only the public page URL (G4).
 */

import { useState } from 'react';

export function ShareButton({ title, className }: { title?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function onShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const shareTitle = title ?? (typeof document !== 'undefined' ? document.title : 'NaijaXch');

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url });
        return;
      } catch {
        // user dismissed or unsupported → fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked — nothing else to do
    }
  }

  return (
    <button type="button" className={className ?? 'compare-link'} onClick={onShare}>
      {copied ? 'Link copied ✓' : 'Share ↗'}
    </button>
  );
}
