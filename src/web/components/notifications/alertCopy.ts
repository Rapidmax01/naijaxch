/**
 * Plain-English labels for alert rules (UI). Factual, no advice wording (G2):
 * an alert describes what the user asked to be told about — never what to do.
 */

import { formatNaira } from '@/series/format';
import type { AlertRule } from '@/rules/alerts';
import type { AlertKind } from '@/api/notification-input';

export const KIND_LABELS: Record<AlertKind, string> = {
  'price-above': 'Closes above a price',
  'price-below': 'Closes below a price',
  'day-move': 'Moves a lot in one day',
  'new-filing': 'Publishes a new filing',
  'ca-upcoming': 'Bonus / split / rights date coming up',
};

export function describeRule(rule: AlertRule): string {
  switch (rule.kind) {
    case 'price-above':
      return `Closes above ${formatNaira(Number(rule.level))}`;
    case 'price-below':
      return `Closes below ${formatNaira(Number(rule.level))}`;
    case 'day-move':
      return `Moves ±${rule.percent}% or more in a day`;
    case 'new-filing':
      return 'Publishes a new filing';
    case 'ca-upcoming':
      return `Bonus, split or rights ex-date within ${rule.daysBefore} day${rule.daysBefore === 1 ? '' : 's'}`;
  }
}
