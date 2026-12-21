/**
 * Shared bits for the dynamic OG (share-card) images. Brand tokens + a helper
 * that packs sparkline path(s) into an inline-SVG data URI (Satori renders SVG
 * reliably via <img>, not as nested elements).
 */

import { SPARK_H, SPARK_W } from '@/api';

export const OG_W = 1200;
export const OG_H = 630;

export const BRAND_BG = '#faf9f6';
export const INK = '#17301f';
export const MUTED = '#6b6f76';
export const FAINT = '#9a9ea6';
export const ACCENT = '#0a7d4f';
export const UP = '#0a7d4f';
export const DOWN = '#c2304b';
export const LINE = '#e7e4db';

/** Build a data-URI SVG holding one or more sparklines over the SPARK_W×SPARK_H box. */
export function sparkDataUri(paths: { d: string; color: string }[]): string {
  const strokes = paths
    .filter((p) => p.d)
    .map(
      (p) =>
        `<path d='${p.d}' fill='none' stroke='${p.color}' stroke-width='4.5' stroke-linecap='round' stroke-linejoin='round'/>`,
    )
    .join('');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${SPARK_W} ${SPARK_H}' width='${SPARK_W}' height='${SPARK_H}'>${strokes}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Disclaimer shown on every card (G2 / G3). */
export const OG_DISCLAIMER = 'General information — not personalised advice · NGX delayed / EOD';
