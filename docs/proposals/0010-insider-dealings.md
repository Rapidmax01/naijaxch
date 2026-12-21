# Proposal 0010 — Insider & Major-Holder Dealings ("Follow the money")

**Status:** Draft for review (no code written)
**Author:** Claude + Obinna
**Date:** 2026-12-20
**Depends on:** 0009 (disclosures feed — this extends it), ingestion layer (`src/ingestion/`), 0001 (data layer), the trend chart markers (`src/web/components/TrendChart/markers.ts`).
**Approval gates that apply:**
- **#2** — new tables (dealings, holdings, filers). Human-run migration.
- **#6** — real NGX disclosure feed (same feed as 0009) at go-live.
- **#7** — new advice-adjacent copy. "Follow the money" framing sits right on the G2 line (§6).
- **G4 / NDPA** — we store and display **named individuals' trading activity**. Needs a written lawful-basis note before go-live (§7).
- **#4** — only if AI ever narrates dealings. **This proposal does not.**

> Plan only. Users asked "where is the smart money going?" — e.g. high-profile investors such as Femi Otedola. We can answer that **only from public, filed disclosures**. This is NOT "insider information": trading on, or passing on, material non-public information is insider dealing under the ISA. Everything here comes from regulatory filings that are already public; we just make them readable.

---

## 1. What is actually public (and what is not)

| Source | What it shows | Coverage |
|---|---|---|
| **Insider-dealing notifications** (filed via NGX by the company) | A director / insider / connected person bought or sold the company's shares: date, quantity, price, nature of the deal | Directors, senior management and their connected persons, **in their own company only** |
| **Substantial-shareholder notifications** | A holder crossed or changed a disclosure threshold (≥5%, to confirm vs current SEC/NGX rules) | Large holders, any company |
| **Annual reports — shareholding analysis** | Holders ≥5% and directors' direct/indirect interests at year-end | Once a year, lagging |

**What is NOT visible (must be said in the product):**
- Positions below the threshold in companies where the person isn't an insider.
- Holdings through nominee accounts, private vehicles, or relatives that aren't disclosed as "indirect".
- Anything in real time. Filings lag the trade by days, and we show EOD/delayed data only (G3).

So for a named investor we show **only what they (or the company) have filed**. The UI must never imply a complete picture of anyone's portfolio.

> Filing rules (deadlines, thresholds, who counts as an insider) to be **confirmed with counsel** against the current NGX Rulebook and SEC Nigeria rules before we print them in copy.

---

## 2. Scope

**In (Phase 1 slice):**
1. **Stock page — "Insider activity" panel:** recent dealings for the ticker (who, role, buy/sell, shares, price, value, trade date, filed date, link to the filing), with a 90-day net buy/sell summary.
2. **Chart markers:** optional insider-buy / insider-sell markers on the trend chart, reusing the existing marker layer. Markers sit on the adjusted series (G6); the **price shown is the filed price, not the adjusted one** (labelled as such).
3. **`/insiders` market page:** the latest dealings across the NGX, plus "names with the most insider net buying / selling (30 / 90 days)". This is a ranking of filed activity, not a recommendation.
4. **Substantial-holder changes:** stake crossings shown in the same feed.

**Out (deferred, each its own decision):**
- **Person profile pages** ("everything filed by X across companies"), the most compelling feature and the most sensitive one (D-C).
- **Alerts** ("notify me when an insider of a watched stock deals"): email/push, depends on the alerts proposal.
- Any AI narration of dealings (#4).
- Inferred holdings, "estimated portfolios", or scraping media/social for rumoured trades. **Never.**

---

## 3. Data pipeline

```
NGX disclosures (0009 feed)
        │  classify: type = 'insider-dealing' | 'substantial-holding'
        ▼
src/ingestion/parsers/insider-dealing.ts   deterministic PDF/text parser
        │  every row gets parseStatus: 'parsed' | 'needs-review'
        ▼
review queue (admin)  ── needs-review rows are NOT shown until a human confirms
        ▼
src/data/   insider_dealing, substantial_holding, filer (+ filer_alias)
        ▼
src/rules/insiders.ts   value = shares × price (decimal.js), net buy/sell windows, filing lag
        ▼
src/api/insiders.ts  →  src/web  <InsiderActivity>, /insiders, chart markers
```

**Key rules:**
- **G1: no model ever extracts or fills a number.** Parsing is deterministic (templated notifications have fairly stable layouts). Anything the parser isn't sure of goes to a **human review queue** and stays hidden until confirmed. A wrong figure next to a real person's name is a trust *and* defamation problem.
- **Value is computed by us** (shares × price, minor units / decimal.js), never taken from text. If the filing states a value that disagrees with our calculation, flag the row for review.
- **Every row links to its source filing.** "As filed" provenance is always one tap away.
- **Identity resolution is conservative.** Filer names vary ("Mr. Femi Otedola", "Otedola, Femi", via a company). We merge only through an explicit, human-maintained `filer_alias` table, never fuzzy auto-merge. Indirect dealings (through an entity) are shown as "via <entity>", exactly as filed.

---

## 4. Domain types (sketch)

```ts
type DealingSide = 'buy' | 'sell' | 'other';      // other = transfer, pledge, gift, allotment…
type FilerRole  = 'director' | 'executive' | 'connected-person' | 'substantial-holder' | 'other';

interface Filer {
  id: string;
  displayName: string;          // as filed, normalised by a human
  kind: 'person' | 'entity';
}

interface InsiderDealing {
  id: string;
  ticker: Ticker;
  filerId: string;
  role: FilerRole;
  viaEntity?: string;           // indirect interest, as filed
  side: DealingSide;
  natureAsFiled: string;        // the filing's own wording
  shares: bigint;
  priceKobo: bigint;            // filed price, minor units
  valueKobo: bigint;            // computed: shares × price (src/rules)
  tradeDate: string;            // ISO date of the transaction
  filedAt: string;              // ISO date the notice was published
  disclosureId: string;         // FK → 0009 disclosure (source link)
  parseStatus: 'parsed' | 'needs-review' | 'confirmed';
}

interface SubstantialHolding {
  id: string;
  ticker: Ticker;
  filerId: string;
  percentBefore?: string;       // decimal string
  percentAfter: string;
  sharesAfter?: bigint;
  asOf: string;
  disclosureId: string;
  parseStatus: 'parsed' | 'needs-review' | 'confirmed';
}
```

---

## 5. Schema (new migration — #2, human-run)

| Table | Key columns | Notes |
|---|---|---|
| `filer` | `id`, `display_name`, `kind` | Public filers only. No contact details, ever. |
| `filer_alias` | `alias` (unique), `filer_id` | Human-maintained merge list. |
| `insider_dealing` | per §4 + `created_at`, `reviewed_by?`, `reviewed_at?` | Dedupe (disclosure_id, filer_id, trade_date, side, shares). Index (ticker, trade_date desc), (filer_id, trade_date desc). |
| `substantial_holding` | per §4 | Index (ticker, as_of desc). |

Hand-written SQL + `prisma migrate deploy` (TimescaleDB drift gotcha; see STATUS).

---

## 6. Copy & the advice line (G2, #7)

The user need is "so I know where to invest". **We show what was filed. We never tell anyone to copy it.**

| Allowed | Forbidden |
|---|---|
| "Directors bought ₦X of GEREGU in the last 90 days (3 filings)." | "Smart money is buying GEREGU — get in." |
| "Most insider net buying, last 30 days" (a ranking of filings) | "Top stocks to buy based on insider activity" |
| "Filed 6 days after the trade." | "Follow Otedola's portfolio" / "Copy this investor" |
| "Only disclosed dealings are shown. Many trades are never disclosed." | Anything implying we know someone's full holdings |

- Every insider surface renders the standard disclaimer *"Automated, general information — not personalised advice."* plus a **coverage note**: *"Shows dealings disclosed in public NGX filings only. Filings can lag trades by several days, and many holdings are never disclosed."*
- Neutral colour for "other" deals. Insider **sells** are often routine (tax, diversification, liquidity), so copy must not frame them as signals.
- Page title: **"Insider & major-holder dealings"**, not "Follow the money". The marketing line can use that phrase; the data page stays factual (D-E).

---

## 7. Named individuals — NDPA, defamation, fairness

| Risk | Handling |
|---|---|
| **NDPA (G4)** — names + trading activity are personal data, even when public | Written lawful-basis note before go-live (likely legitimate interest / public regulatory record, **confirm with counsel**). Store only what the filing contains. No enrichment (photos, addresses, social profiles). |
| **Accuracy / defamation** | Deterministic parse + human review gate; source link on every row; "as filed" wording; a **corrections channel** ("report an error on this filing") with an SLA. |
| **Over-attribution** | Indirect dealings are labelled "via <entity>" exactly as filed. Never attribute an entity's trade to a person unless the filing does. |
| **Logging (G4)** | Dealings are public data, but never log user↔filer interest (who follows whom) to app logs. |
| **Person pages (D-C)** | Highest value, highest sensitivity. Recommend **after** the per-stock slice proves the parser's accuracy. |

---

## 8. Guardrail impact

| Guardrail | Impact | Handling |
|---|---|---|
| G1 — numbers from data | **High** (parsed figures) | deterministic parser, human review for uncertain rows, value computed by us |
| G2 — no advice | **High** (user intent is "where to invest") | factual copy (§6), disclaimer + coverage note on every surface |
| G3 — delayed data | Low | filings are inherently lagging; show trade + filed dates |
| G4 — PII / NDPA | **Medium** | §7: lawful-basis note, no enrichment, corrections channel |
| G6 — adjusted series | Low | markers sit on the adjusted chart; filed price labelled as unadjusted |
| #2 — schema | 4 tables | human-run migration |
| #4 — AI | Not crossed | no AI narration in this slice |
| #6 — integration | At go-live | rides on the 0009 NGX disclosure feed |

---

## 9. Decisions I need

- **D-A — Scope:** insider dealings + substantial holdings together (recommended) vs insider dealings only first.
- **D-B — Review gate:** every parsed row human-confirmed before display at launch (recommended until parser accuracy is measured) vs auto-publish 'parsed' rows.
- **D-C — Person profile pages:** defer until the per-stock slice is accurate (recommended) vs build in this slice.
- **D-D — Tiering:** stock-page panel free, `/insiders` rankings + chart markers premium (suggested) vs all free.
- **D-E — Naming:** "Insider & major-holder dealings" on data pages (recommended), with "Follow the money" for marketing only.
- **D-F — Counsel (blocking go-live):** confirm filing rules/thresholds, the NDPA lawful basis for displaying named filers, and that showing these filings is covered by our NGX disclosure licence.

---

## 10. Build sequence (once approved)

1. Migration: `filer`, `filer_alias`, `insider_dealing`, `substantial_holding` — you review/run.
2. Fixtures: synthetic dealings with **fictional filer names** (never real people in sample data), so the UI can be built pre-licence.
3. Parser `src/ingestion/parsers/insider-dealing.ts`: pure, unit-tested against known-good sample notices, with an unparseable → `needs-review` path.
4. `src/rules/insiders.ts`: value, net buy/sell windows, filing lag, all decimal.js and unit-tested.
5. Admin review queue (reuses the community moderation pattern).
6. `src/api/insiders.ts` → `<InsiderActivity>` on the stock page, then chart markers, then `/insiders`.
7. (Later / separate) person pages (D-C), alerts, AI narration (#4).

---

*Plan only, not legal advice. Insider-dealing and substantial-shareholding rules, and the lawful basis for displaying named filers, must be confirmed with a Nigerian securities lawyer before go-live (D-F). Sample data uses fictional names only.*
