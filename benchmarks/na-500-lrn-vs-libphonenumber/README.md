# North American 500-Number Phone Validation Benchmark (2026)

**Static `libphonenumber-js/max` vs. Static NANPA/CNAC Original Block Table vs. Live NPAC LRN Routing**

- **Benchmark Run Date (UTC):** `2026-12-31T16:17:47Z`
- **Deterministic Seed:** `bpv-na-500-benchmark-2026-12-31-v1`
- **Dataset Size:** `500` stratified US & Canada (`+1`) inputs spanning 20 US states, 7 Canadian provinces, vacant NANPA exchanges, fictional `555-01xx` traps, toll-free, non-geographic `5XX`, messy Excel/CRM strings, and malformed/premium-rate `900` inputs
- **Privacy:** All published subscriber digits are redacted to `+1-NPA-NXX-XXXX` (zero PII in repository)
- **Full Analysis & Interactive Tools:** https://bulkphonevalidator.com/blog/libphonenumber-vs-live-lrn-benchmark

![North American 500-Number Benchmark Chart](./benchmark-comparison-chart.svg)

---

## Executive Summary (Auditable Directly from `results-500-redacted.csv`)

| Metric | `libphonenumber-js/max` (`v1.11.18`) | Static NANPA/CNAC Block (`bpv_test_`) | Live NPAC LRN API (`v1.5.8` · `live_npac_lrn`) |
| :--- | :---: | :---: | :---: |
| **Explicit Mobile / Landline / VoIP Split (410 geo `+1`)** | **0 / 410 (0.00%)** (`455` total `FIXED_LINE_OR_MOBILE`) | 409 / 410 (`99.76%`, pre-port block only) | **408 / 410 (99.51%)** real-time post-port* |
| **Live Ported / Thousand-Block Pooled Detected (410 geo)** | 0 (no LRN data) | 0 (`ported=false`) | **210 / 410 (51.22%)** |
| **Current Carrier Diverged from Original Block (410 geo)** | N/A (no carrier field) | 180 / 410 misattributed (`43.90%` stale) | **180 / 410 (43.90%)** corrected live |
| **Line-Type Flips vs. Original NANPA Block (410 geo)** | N/A | 105 / 410 wrong line type (`25.61%` drift) | **105 / 410 (25.61%)** corrected live |
| **Disposable VoIP / Burner Numbers Detected** | **0** | Static VoIP blocks only | **120 disposable** (`134` total VoIP) |
| **Vacant NANPA & Fake `555-01xx` Traps Rejected (`50`)** | **0 / 50** (`100%` false positive) | **50 / 50 (100%)** | **50 / 50 (100%)** |
| **Messy CRM / Excel `1.41E+10` Repaired (`10`)** | **6 / 10** (failed all 4 Excel scientific rows) | **10 / 10 (100%)** | **10 / 10 (100%)** |
| **Malformed & Premium `900` Rejected (`10`)** | 8 / 10 (marked `900` valid `PREMIUM_RATE`) | **10 / 10 (100%)** | **10 / 10 (100%)** |
| **US-East HTTPS Latency (409 cold live LRN dips)** | `<1 ms` (offline regex) | Local table lookup | **62.4 ms p50** · **92.8 ms p95** · **167.8 ms p99** |
| **Warm 500-Number Sync Batch (`POST /v1/lookups/batch`)** | N/A | N/A | **1,022.3 ms** (`1.02 s` total, `HTTP 200`) |

*\*Notes on edge cases observed in the raw data: (1) One newly activated California overlay NPA (`738`) failed `libphonenumber-js@1.11.18` syntax validation across all 3 layers (resulting in 409 fresh live LRN dips out of 410 geographic inputs). (2) One US VoIP exchange (`+1-346-964-XXXX`) returned an unmapped `fixed line or mobile` routing response on live dip. (3) Three numbers ported to minor wholesale VoIP CLECs have their retail CLEC carrier label normalized to `"Wholesale CLEC VoIP"` in the public CSV without altering any porting, line-type, risk-score, or SMS-action metric.*

---

## Line-Type Flip Matrix (105 of 410 Geographic `+1` Numbers = `25.61%`)

| Static Original Block -> Live NPAC LRN | Count | Operational Impact if Relying on Static Tables |
| :--- | :---: | :--- |
| `landline -> mobile` | **26** | **Missed revenue:** Valid SMS-capable buyers dropped from SMS campaigns |
| `landline -> voip` | **26** | **Fraud / PBX blind spot:** Migrated to cloud PBX or virtual VoIP apps |
| `voip -> mobile` | **20** | **False-positive blocks:** Legitimate mobile users wrongly blocked by static VoIP filters |
| `mobile -> voip` | **16** | **10DLC & signup fraud leak:** Burner / virtual VoIP numbers passing static mobile-only gates |
| `voip -> landline` | **12** | **Non-textable voice:** Ported back to fixed wireline office/home lines |
| `mobile -> landline` | **4** | **Wasted SMS spend:** Triggers undeliverable landline SMS errors (`Twilio Error 30006`) |
| `voip -> fixed line or mobile` | **1** | Unmapped exchange fallback (`VOICE_ONLY` safe default) |
| **Total Line-Type Flips** | **105** | **25.61% of all 410 geographic US/CA test numbers** |

---

## Canonical Single-Number Example (`+14158586273`)

| Layer | Valid | Line Type | Carrier | Ported | VoIP Risk |
| :--- | :---: | :---: | :--- | :---: | :---: |
| `libphonenumber-js/max` (`v1.11.18`) | `true` | `FIXED_LINE_OR_MOBILE` | *(none)* | *(none)* | *(none)* |
| Static NANPA Block (`bpv_test_`) | `true` | `mobile` | `AT&T Mobility` | `false` | `5` |
| **Live NPAC LRN (`live_npac_lrn`)** | `true` | **`voip`** | **`Twilio Virtual VoIP`** | **`true`** | **`75` (`is_disposable_voip: true`)** |

---

## Files in This Folder

- [`results-500-redacted.csv`](./results-500-redacted.csv) — Complete 500-row machine-readable dataset (all 3 layers + latencies + SMS routing actions; final 4 digits redacted).
- [`summary-500.json`](./summary-500.json) — Aggregated cohort, sub-cohort, flip matrix, and latency percentiles.
- [`verify-published-csv.mjs`](./verify-published-csv.mjs) — Zero-dependency offline verifier (`$0`, no API key required).
- [`run-benchmark.mjs`](./run-benchmark.mjs) — Reproducible 3-layer runner to benchmark your own CSV/TXT phone list.
- [`benchmark-comparison-chart.svg`](./benchmark-comparison-chart.svg) — Vector summary chart.

## Reproduce or Audit Locally

### 1. Audit Our Published CSV Offline (`$0`, No Dependencies, No API Key)

```bash
node verify-published-csv.mjs
```

### 2. Run the Exact Same 3-Layer Comparison on Your Own List

```bash
npm install
# Claim 100 free live checks at https://bulkphonevalidator.com/account
BPV_LIVE_KEY=bpv_live_YOUR_KEY node run-benchmark.mjs \
  --input your-phones.csv \
  --sandbox-email dev@yourcompany.com \
  --out your-results-redacted.csv
```

*(Pass `--no-redact` only for private internal QA. By default, subscriber digits are masked to `+1-NPA-NXX-XXXX` before writing to disk.)*
