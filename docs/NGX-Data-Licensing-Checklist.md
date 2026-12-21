# NGX Data Licensing & Pre-Launch Commercialization — Checklist

**Status:** working checklist · **Owner:** Obinna / Xdosdev
**Not legal advice.** Confirm every point below with NGX and a Nigerian securities / data-licensing lawyer before switching on real data. This documents the *engineering* posture and the options; the legal decision is human-approval-gated (CLAUDE.md scope-lock + G3).

---

## The one thing to internalise first

**The licence obligation is triggered by _displaying / redistributing_ NGX data to users — not by charging money.**
So "launch free now, licence later" carries the **same** regulatory exposure as charging. The real question is never "free vs paid"; it is **"are we showing real NGX data or clearly-labelled sample data?"**

Consequence: you can commercialise *around* the data (pre-sales, founding memberships, waitlist) **before** the licence, as long as the product is running on sample/synthetic data until go-live.

---

## What the app already does to keep this safe

- **Single data-source-of-truth layer** — UI/AI/rules read computed values; nothing re-fetches a raw feed ad hoc (G3).
- **Ingestion is fixture-by-default** — the real NGX adapter is only selected when configured *and* licensed.
- **Hard compliance gate** (`src/config/license.ts`): a live feed is served only when `NGX_DATA_API_BASE` + `NGX_DATA_API_KEY` **and** `NGX_LICENSE=granted` are all set. If the feed is configured **without** the licence flag, the app **fails loudly** (`assertNgxDataCompliant`) instead of leaking data.
- **Real-time tier is blocked** — `NGX_DATA_TIER` accepts `eod` / `delayed` only; `realtime` throws (separate paid licence, human approval).
- **Provenance labelling** — the homepage note flips between "Sample data only…" and "NGX delayed/EOD, under licence"; the delayed-quote badge, eyebrow, and mandatory disclaimer remain.

**Net:** the product is safe to demo, raise on, and pre-sell **today** on sample data. Flipping to real data is a single, explicit, reviewable switch.

---

## Path options (pick with counsel)

| Option | What it is | Speed | Notes |
|---|---|---|---|
| **A. Licensed redistributor / vendor** | A data vendor that already holds NGX distribution rights sub-licenses delayed/EOD to you | **Fastest** | Usually cheaper than a direct licence to start; they carry the primary licence. Best first door. |
| **B. Direct NGX delayed/EOD licence** | Distribution agreement straight with NGX / NGX RegCo | Medium | Delayed/EOD is the **cheaper tier** (real-time is the expensive one). Ask about startup/phased terms. |
| **C. Monetise non-data layer** | Charge for tools/education/community/portfolio on user-entered data | Now | Limited — most of the product's value *is* the data. |
| **D. Pre-sell, gate the data** | Sell founding memberships / annual pre-orders now; unlock real data on go-live | Now | The recommended "commercial while saving" route. Billing changes are approval-gated (money/PII). |

Recommended sequence: **D now** (revenue + validation) → **A** (fastest legitimate live data) → consider **B** once volume justifies a direct licence.

---

## Outreach checklist

### NGX / redistributor conversations
- [ ] Contact NGX (RegCo / market-data / commercial desk) — request the **data distribution licence** terms for **delayed and end-of-day** equity data.
- [ ] Ask specifically about: **fee tiers** (delayed vs EOD vs real-time), **minimums**, **startup / phased pricing**, and **redistribution / display rights** (can end-users see it in a web app?).
- [ ] Identify **≥2 licensed redistributors** covering NGX; get sub-licence quotes for delayed/EOD.
- [ ] Clarify **derived-data rights**: are corporate-action-adjusted series, indices, and our synthetic "NGX sample average" benchmark permitted? (We compute the composite ourselves — confirm labelling rules.)
- [ ] Confirm **attribution / display requirements** (e.g. "delayed by N minutes", exchange branding) so our badges/disclaimers match the contract.

### Legal / compliance
- [ ] Engage a Nigerian **securities + data-licensing** lawyer.
- [ ] Confirm whether our activity is pure **information display** vs anything that could read as regulated advice/advisory (keep on the G2 side — general information only).
- [ ] **SEC Nigeria** posture: confirm we are not triggering any licensing as a "financial services" provider by displaying data + tools (no execution, no custody, no advice — already scope-locked).
- [ ] **NDPA / NDPC**: lawful-basis note for account + portfolio PII before go-live (G4).

### Commercial (pre-launch revenue, path D)
- [ ] Decide the pre-sale offer (founding-member price, what unlocks at go-live).
- [ ] Legal review of pre-sale terms (delivery timing, refund policy if licence slips).
- [ ] Paystack plan + terms — **billing changes are human-approval-gated** (money/PII); scope before building.

---

## Go-live switch (when licensed)

1. Sign the distribution / redistribution agreement (Option A or B).
2. Set env: `NGX_DATA_API_BASE`, `NGX_DATA_API_KEY`, `NGX_DATA_TIER=eod` (or `delayed`), **`NGX_LICENSE=granted`**.
3. Verify `NGX_DATA_DELAY_MINUTES` and display labels match the contract's stated delay.
4. Run ingestion; confirm the homepage note now reads "under licence" and the delayed badge is correct.
5. Do **not** set a real-time tier — that is a separate licence and requires human approval (G3).

> Related: [[market-data-tiers]] · guardrail G3 in `CLAUDE.md` · gate in `src/config/license.ts`.
