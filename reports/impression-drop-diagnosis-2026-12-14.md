# Impressions Drop Diagnosis — 2026-12-14

**Question:** GSC shows 518 impressions in the last 7 days vs 2072 the week before — did traffic drop?

**Answer: No. Nothing broke. The previous week was inflated by a 2-day anomaly.**

Data source: `seo-data/gsc-diagnose.json` (GSC searchAnalytics API, generated 2026-12-14,
workflow `GSC Diagnose`). Windows: A = 2026-11-29..12-05, B = 2026-12-06..12-12.

---

## 1. Daily impressions tell the whole story

| Date | Impr | | Date | Impr |
|---|---|---|---|---|
| 11-29 | 70 | | 12-06 | 73 |
| 11-30 | 71 | | 12-07 | 126 |
| 12-01 | 73 | | 12-08 | 57 |
| 12-02 | 102 | | 12-09 | 82 |
| **12-03** | **1161** ← anomaly | | 12-10 | 77 |
| **12-04** | **469** ← anomaly | | 12-11 | 66 |
| 12-05 | 84 | | 12-12 | 37* |

\* 12-12 still settling (GSC lag).

- **Baseline before anomaly:** ~79/day (70–102)
- **Baseline after anomaly:** ~75/day (57–126)
- **The anomaly alone:** 1,630 impressions on 12-03 + 12-04

Window A = 420 (baseline) + 1630 (anomaly) = 2050. Window B = 520 = pure baseline.
**The "drop" is exactly the anomaly ending. Real demand is flat, not falling.**

## 2. The spike was machine traffic, not humans

Drilldown of 2026-12-03..12-04 (1,630 impressions):

- **Only 18 queries were disclosed by Google**, summing to ~33 impressions = **2% coverage**
- 98% of the spike came from queries Google refuses to name — thousands of unique,
  1-impression queries (the standard signature of AI search / eval harnesses / rank trackers)
- **0 clicks** on all 1,630 impressions
- Average position during the spike: **41** (vs 27–30 baseline) — deep, low-value placements
- The spike was spread evenly across ~40 posts (top page = 127 of 1630), not one page going viral

Named queries during the spike confirm the machine pattern:
`openai_api_key sk-proj- site:netlify.app`, `evaluate the public relations company wordpress on ...`,
`my main motivations: wants the simplest path to get online...` (an LLM prompt pasted into search).

## 3. Real metrics improved, not declined

| Metric | Window A | Window B |
|---|---|---|
| Impressions | 2050 (inflated) | 520 (clean baseline) |
| Clicks | 1 | 3 |
| Avg position (7d, GSC UI) | 38.2 | **29.5** |
| CTR | 0.19% | **0.60%** |
| Unique disclosed queries | 55 | **63** |

Page-level positions that improved between windows (indexing requests + content work from 12-12):

- `/blog/wordpress-migration-guide-local-to-production` 36.6 → **13.8**
- `/blog/woocommerce-product-variation-best-practices` 19.3 → **8.8**
- `/blog/best-ai-plugins-wordpress-2026-tested` 35.8 → **20.4**
- `/blog/best-wordpress-migration-plugins-2026-tested` 39.0 → **11.1**

## 4. What actually matters now

- Baseline ~75 impressions/day vs goal 1000/day — **the real problem is still low volume**, not a drop
- Plan unchanged: backlinks (`seo-data/outreach-pack.md`) + content depth + indexing
- Judge progress on **weekly baseline excluding anomaly days**, and on position trends —
  never on a single week-over-week impression number

## Tooling added

- `scripts/gsc-diagnose.js` — daily series + A/B window diff (pages & queries) + drilldown mode
- `.github/workflows/gsc-diagnose.yml` — `workflow_dispatch`, inputs `days` or `start`/`end`
- Re-run any time a metric looks wrong: `gh workflow run gsc-diagnose.yml -f days=14`
