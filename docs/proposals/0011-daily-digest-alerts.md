# Proposal 0011 — Daily Close Digest & Alerts

**Status:** Draft for review (no code written)
**Author:** Claude + Obinna
**Date:** 2026-12-20
**Depends on:** auth + account-bound watchlist/portfolio (0002, Step 4), Brevo email (`src/auth/email.ts`), ingestion (`src/ingestion/`), movers (`src/api/movers.ts`), disclosures (0009), corporate actions. Later: insider dealings (0010).
**Approval gates that apply:**
- **#2** — new tables (preferences, alerts, send log). Human-run migration.
- **#3** — touches PII (email address, watchlist, portfolio contents) and possibly feature tiering.
- **#6** — a scheduler/cron in the deploy environment; **WhatsApp** would be a new third-party integration (deferred, D-B).
- **#7** — new user-facing copy that sits near the advice line (alert wording, digest headlines).
- **#4** — only if AI writes digest prose. **This proposal does not.**

> Plan only. Goal: give users a reason to come back **every trading day**. NaijaXch is end-of-day by design (G3), so the natural rhythm is **the market close**: one useful message after the close, plus alerts on the things the user said they care about.

---

## 1. Why this, first

Most features wait for the user to remember us. A digest and alerts **bring the app to the user**, and they make everything else (watchlists, portfolio, filings, insider dealings, dividends) worth checking daily. They also need almost no new data: every figure already exists in `src/series`, `src/rules` and `src/api`.

---

## 2. Scope

**In (Phase 1 slice): email only, via Brevo.**

1. **Daily close digest** (opt-in, trading days only), sent after the EOD ingest completes:
   - **Your watchlist today:** each name's close and day % change, biggest mover first.
   - **Your portfolio today** (if they have holdings): day and YTD % change (D-D on whether to show ₦ values).
   - **Market today:** top gainers / losers / most traded (reuse `movers.ts`), plus the NGX sample benchmark move.
   - **New filings** for watched names (0009), and **upcoming dates** (dividend qualification / payment, AGMs) in the next 7 days.
   - (When 0010 ships) **Insider dealings** filed for watched names.
2. **Alerts** (user-defined, evaluated once per trading day on the EOD close):
   - Price closes **above / below** a level the user set.
   - Day move larger than **±N %**.
   - **New filing** for a followed company.
   - **Corporate-action / dividend date** approaching (qualification date in N days).
   - (Later, 0010) insider dealing filed.
   Alerts that fire on the same day are **bundled into the digest** (or one alert email if the user has no digest), never one email each.
3. **Preferences page** (`/account/notifications`): digest on/off, which sections, alert list (create / pause / delete), one-click unsubscribe.

**Out (deferred, each its own decision):**
- **WhatsApp** delivery (D-B). Very high reach in Nigeria, but it's a new integration (#6), needs template pre-approval, and is per-message billed.
- **Web push / PWA notifications**.
- **Weekly recap** email (easy follow-up once the digest exists).
- **AI-written digest prose** (#4). v1 is fully templated.
- **Intraday / real-time alerts.** Not possible under G3, and not coming in Phase 1.

---

## 3. Architecture

```
EOD ingest finishes  (runIngestion → success)
        ▼
src/jobs/daily-close.ts           ← scheduled entry point (cron, D-E)
   1. evaluate alerts      src/rules/alerts.ts        (pure, deterministic)
   2. build digests        src/api/digest.ts          (gathers computed values only)
   3. render               src/web/email/Digest.tsx   (templated HTML + plain text)
   4. send                 src/notify/email.ts        (Brevo; idempotent via send log)
        ▼
notification_send log  (ids + status only; no content, no holdings)
```

- **Layering rule holds:** the job reads computed values from `src/series`, `src/rules` and `src/api`. It never fetches a feed or computes figures itself.
- **G1:** every number in an email comes from the same functions as the web page, so the email and the site can never disagree. No model-written text or numbers.
- **Runs after the data, not on a clock alone:** the job checks that today's EOD data landed. If ingestion failed or the market was closed (weekend / public holiday), **send nothing** rather than stale numbers.
- **Idempotent:** a unique (user, kind, trading_date) row in `notification_send` means a retried job never double-sends.
- **Pure + tested:** `evaluateAlerts(alerts, closes, events) → fired[]` and `buildDigest(user data, market data) → DigestModel` are pure functions with fixture tests. Rendering is snapshot-tested.

---

## 4. Domain types (sketch)

```ts
type AlertRule =
  | { kind: 'price-above'; ticker: Ticker; levelKobo: bigint }
  | { kind: 'price-below'; ticker: Ticker; levelKobo: bigint }
  | { kind: 'day-move';    ticker: Ticker; percent: string }       // decimal string, e.g. "5"
  | { kind: 'new-filing';  ticker: Ticker }
  | { kind: 'ca-upcoming'; ticker: Ticker; daysBefore: number };   // dividend / corporate action

interface PriceAlert {
  id: string;
  userId: string;
  rule: AlertRule;
  active: boolean;
  lastFiredOn?: string;          // trading date; stops a level alert re-firing every day
  createdAt: string;
}

interface NotificationPrefs {
  userId: string;
  digestEnabled: boolean;        // default false: explicit opt-in (§6)
  sections: { watchlist: boolean; portfolio: boolean; market: boolean; filings: boolean; dates: boolean };
  showPortfolioValues: boolean;  // D-D; default false (percentages only)
}
```

**Price-level semantics:** "above" fires when the close **crosses** the level (previous close ≤ level < today's close), not every day it stays above. The level is compared against the **raw close** (what the user sees as "the price today"). It's labelled as the EOD close, delayed (G3).

---

## 5. Schema (new migration — #2, human-run)

| Table | Key columns | Notes |
|---|---|---|
| `notification_pref` | `user_id` PK/FK, `digest_enabled`, `sections` (jsonb), `show_portfolio_values`, `updated_at` | Cascade-deleted with the user (account deletion). |
| `price_alert` | `id`, `user_id` FK, `ticker` FK, `kind`, `params` (jsonb), `active`, `last_fired_on`, `created_at` | Index (active, ticker). Cascade on user delete. |
| `notification_send` | `id`, `user_id` FK, `kind` ('digest' \| 'alert'), `trading_date`, `status`, `provider_message_id?`, `created_at` | **Unique (user_id, kind, trading_date).** No email body, no holdings, no tickers. |
| `unsubscribe_token` | or a stateless signed token (D-F) | One-click unsubscribe without login. |

Hand-written SQL + `prisma migrate deploy` (TimescaleDB drift gotcha; see STATUS). Included in the JSON account export.

---

## 6. Consent, privacy and deliverability (G4 / NDPA)

| Topic | Handling |
|---|---|
| **Lawful basis** | **Consent:** the digest and alerts are **opt-in**, off by default, with a clear checkbox. Alerts exist only because the user created them. Document this in the lawful-basis note before go-live. |
| **Transactional vs marketing** | The digest/alerts are a service the user asked for. **Product marketing** (upgrade nudges) is a separate opt-in. Don't mix them in v1 (D-C). |
| **Unsubscribe** | One-click link in every email (signed token, no login) + `List-Unsubscribe` header. Unsubscribing turns off that stream immediately. |
| **Portfolio in email** | Email is not a secure channel. Default to **percentages only**; ₦ values only if the user opts in (D-D). |
| **Logging (G4)** | Never log email addresses, watchlist/portfolio contents or rendered emails. The send log holds ids + status only. Brevo errors are logged without the recipient. |
| **Processor** | Brevo already processes our auth emails. Confirm the DPA covers digest volume and content. |
| **Deliverability** | SPF/DKIM/DMARC on the sending domain (human DNS step), a dedicated sending subdomain for digests so transactional auth email reputation is protected, and pause digests for users who haven't opened one in ~60 days. |
| **Secrets (G5)** | `BREVO_API_KEY` stays in env. No new secrets in code. |

---

## 7. Copy & the advice line (G2, #7)

| Allowed | Forbidden |
|---|---|
| "GEREGU closed at ₦X, above your alert level of ₦Y." | "GEREGU hit your target — time to sell." |
| "Your watchlist: 3 up, 2 down. Biggest mover: DANGCEM +4.2%." | "Buy the dip on DANGCEM." |
| "MTNN qualification date for the final dividend is in 5 days." | "Buy before Friday to get the dividend!" |
| "New filing: ZENITHBANK — Q3 results." | "Great results — load up." |

- Every digest/alert email carries the disclaimer *"Automated, general information — not personalised advice."* and the data note *"End-of-day NGX data. Sample data until licensed."* (the sample/licensed line flips with `usingSampleData()` from `src/config/license.ts`).
- Subject lines are factual: "NaijaXch · Market close, 20 Dec: your watchlist +1.3%". No urgency bait.

---

## 8. Guardrail impact

| Guardrail | Impact | Handling |
|---|---|---|
| G1 — numbers from data | Medium | emails reuse the exact web computations; no AI; snapshot tests |
| G2 — no advice | Medium | factual copy (§7), user-set thresholds framed as "your alert", disclaimer |
| G3 — delayed data | Low | once-daily, after EOD; never intraday; "EOD/delayed" label |
| G4 — PII / NDPA | **Medium-high** | opt-in, unsubscribe, % only by default, no content in logs, cascade delete + export |
| G5 — secrets | Low | env only |
| #2 — schema | 3–4 tables | human-run migration |
| #6 — integrations | Scheduler (+ WhatsApp later) | Brevo is existing; cron is a deploy decision |
| Licensing | **Check** | emailing NGX prices is also *redistribution*. Confirm the data licence covers email/notifications (add to the licensing checklist). |

---

## 9. Decisions I need

- **D-A — Slice:** digest + alerts together (recommended; alerts bundle into the digest) vs digest only first.
- **D-B — WhatsApp:** defer to a follow-up proposal (recommended) vs scope now. If later: via Brevo's WhatsApp channel (one vendor) vs the Meta Cloud API directly.
- **D-C — Marketing email:** keep product/upgrade marketing out of the digest in v1 (recommended).
- **D-D — Portfolio values in email:** percentages only by default, ₦ opt-in (recommended) vs never show ₦ vs always.
- **D-E — Scheduler:** where the daily job runs. It depends on the deploy target (e.g. a platform cron / scheduled worker hitting an authenticated job route, or a GitHub Actions schedule calling it). Also a send time, e.g. **~18:00 WAT** after the EOD ingest.
- **D-F — Unsubscribe tokens:** stateless signed tokens (recommended, no table) vs a stored-token table.
- **D-G — Tiering:** digest free for everyone; **alerts: 3 free, unlimited on Premium** (suggested) vs all free. Uses the existing `isPremium` gate; no billing changes.
- **D-H — Licence (blocking go-live):** confirm the NGX distribution licence covers prices in email/notifications.

---

## 10. Build sequence (once approved)

1. Migration: `notification_pref`, `price_alert`, `notification_send` — you review/run.
2. `src/rules/alerts.ts`: pure crossing / move / date evaluators, fixture-tested (incl. no re-fire, holidays, missing data).
3. `src/api/digest.ts`: `buildDigest()` from existing services; pure model, fixture-tested.
4. Email templates (HTML + plain text), snapshot-tested, with disclaimer + data note.
5. `src/notify/email.ts`: Brevo send with idempotent send log; dry-run mode that writes rendered emails to disk for review.
6. `/account/notifications` page + "Alert me" button on stock pages and watchlist rows.
7. `src/jobs/daily-close.ts` + authenticated job route; scheduler wiring per D-E (deploy step, human-approved).
8. Internal dogfood on sample data → enable for users.
9. (Follow-ups) weekly recap, web push, WhatsApp (D-B), insider-dealing alerts (0010).

---

*Plan only, not legal advice. Confirm with counsel that the NGX data licence covers email/notification redistribution and that the consent + unsubscribe flow meets NDPA requirements before go-live.*
