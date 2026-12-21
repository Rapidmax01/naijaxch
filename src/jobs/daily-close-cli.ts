/**
 * CLI for the daily close job (proposal 0011).
 *   npm run digest:run                      dry run for today's close (sends nothing)
 *   npm run digest:run -- --date=2024-03-04  dry run for a past trading day
 *   npm run digest:run -- --out=./outbox    also write each built email (HTML) to a folder
 *   npm run digest:run -- --send            REAL send — needs every switch in src/notify/config.ts
 * Prints counts only (G4).
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDailyClose } from './daily-close';
import { realDeps } from './daily-close-deps';
import { appUrl, digestSendingBlockers } from '@/notify/config';

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  const value = (name: string) => flag(name)?.split('=')[1];
  const send = Boolean(flag('send'));
  const date = value('date');
  const out = value('out');

  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set — recipients live in the database.');
  const base = appUrl() ?? 'http://localhost:3000';
  if (send) {
    const blockers = digestSendingBlockers();
    if (blockers.length > 0) throw new Error(`Refusing to send:\n - ${blockers.join('\n - ')}`);
  }

  const deps = realDeps({ send, appUrl: base });
  if (out) {
    mkdirSync(out, { recursive: true });
    deps.onPreview = (email, kind, i) => writeFileSync(join(out, `${String(i).padStart(3, '0')}-${kind}.html`), email.html);
  }
  const summary = await runDailyClose(deps, { tradingDate: date, dryRun: !send });
  console.log(JSON.stringify(summary, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
