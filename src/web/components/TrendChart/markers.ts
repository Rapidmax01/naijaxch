/**
 * Corporate-action → chart-marker mapping. Pure (no React), unit-testable.
 *
 * The adjusted line has no visible cliff on an ex-date (that's the point of
 * back-adjustment — G6). These markers put the event back on the timeline so a
 * reader can see *where* a bonus/rights/split happened. Data only; the numbers
 * come from the stored corporate action, never an LLM (G1).
 */

import type { CorporateAction, RightsTerms } from '@/data/types';
import type { PricePoint } from '@/series/types';

export interface ActionMarker {
  action: CorporateAction;
  /** Index into the windowed points (nearest trading day at/just before ex-date). */
  index: number;
}

/** Short badge letter for the marker pin. */
export function actionBadge(type: CorporateAction['type']): string {
  return type === 'bonus' ? 'B' : type === 'rights' ? 'R' : 'S';
}

/** Human-readable ratio, e.g. bonus "1-for-10" or rights "1-for-5 @ ₦12". */
export function actionLabel(action: CorporateAction): string {
  const t = action.terms;
  const ratio = `${t.newShares}-for-${t.perHeld}`;
  if (action.type === 'rights') {
    const price = (t as RightsTerms).subscriptionPrice;
    return `Rights ${ratio} @ ₦${price}`;
  }
  return `${action.type === 'bonus' ? 'Bonus' : 'Split'} ${ratio}`;
}

/**
 * Map corporate actions onto positions in the visible window. Only actions
 * whose ex-date falls within the windowed date range are returned; each snaps
 * to the nearest trading day at or before its ex-date.
 */
export function buildActionMarkers(
  points: PricePoint[],
  actions: readonly CorporateAction[] | undefined,
): ActionMarker[] {
  if (!actions || actions.length === 0 || points.length === 0) return [];
  const firstDate = points[0]!.date;
  const lastDate = points[points.length - 1]!.date;

  const markers: ActionMarker[] = [];
  for (const action of actions) {
    if (action.exDate < firstDate || action.exDate > lastDate) continue;
    let index = 0;
    for (let i = 0; i < points.length; i++) {
      if (points[i]!.date <= action.exDate) index = i;
      else break;
    }
    markers.push({ action, index });
  }
  return markers;
}
