# Terminal CSV Scrubber CLI Guide (`npx bulkphonevalidator clean`)

> **NPM Package (`SLSA Provenance v1`)**: [`bulkphonevalidator@1.2.0`](https://www.npmjs.com/package/bulkphonevalidator) · **API Docs**: `https://bulkphonevalidator.com/api-docs`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`)

## 1. Why Scrub Lead CSVs Directly From Your Terminal or CI/CD?

Security-conscious engineering, data engineering, and RevOps teams often prefer not to drag customer spreadsheets into third-party browser tabs. With `npx -y bulkphonevalidator clean`, your CSV stays on your local disk or GitHub Actions runner: only extracted phone strings are sent over TLS 1.3 to `POST https://api.bulkphonevalidator.com/v1/lookups/batch` (`live_npac_lrn` & `live_global_carrier`), and every original CRM column is preserved intact alongside 9 appended telecom hygiene columns.

## 2. 60-Second Terminal Quickstart

```bash
# 1. Production 10DLC SMS clean: keep verified mobiles, drop VoIP/TextNow burners, landlines & duplicates
BPV_API_KEY=bpv_live_YOUR_KEY npx -y bulkphonevalidator clean leads.csv \
  -o clean-mobiles.csv \
  --rejected dropped-audit.csv \
  --drop-voip --mobiles-only --drop-duplicates

# 2. Zero-signup $0 sandbox test (auto-mints & caches a bpv_test_ key in ~/.bulkphonevalidator/credentials.json)
npx -y bulkphonevalidator clean leads.csv -o clean.csv --sandbox-email dev@yourcompany.com -y

# 3. Offline pre-flight column check & exact USD cost quote (0 lookup calls executed)
npx -y bulkphonevalidator clean leads.csv --dry-run

# 4. Single number lookup & account balance check
npx -y bulkphonevalidator lookup "(415) 858-6273"
npx -y bulkphonevalidator balance
```

## 3. Appended CSV Columns Mapping Table

| Appended Column | Source Field | Example Value | Recommended Downstream Action |
| :--- | :--- | :--- | :--- |
| `bpv_e164` | `e164_format` | `+14158586273` | Primary CRM / SMS E.164 key |
| `bpv_valid` | `valid` | `true` / `false` | Drop `false` (`--drop-invalid`) |
| `bpv_line_type` | `line_type` | `mobile`, `voip`, `landline`, `invalid` | Keep `mobile` for 10DLC SMS (`--mobiles-only`) |
| `bpv_carrier` | `carrier` | `AT&T Mobility` | Current serving network (`3,066` OCNs + live LRN) |
| `bpv_ported` | `ported` | `true` / `false` | True when NPAC LRN differs from original block |
| `bpv_disposable_voip` | `is_disposable_voip` | `true` / `false` | Flags `TextNow`, `Sinch / Onvoy`, `Google Voice` (`--drop-disposable`) |
| `bpv_risk_score` | `risk_score` | `5` (mobile) / `86` (burner) | Filter custom threshold via `--max-risk 69` |
| `bpv_quiet_hours` | `quiet_hours_local` | `20:00-08:00` | Respect federal & strict state mini-TCPA windows |
| `bpv_sms_action` | Computed | `SEND_SMS` / `REVIEW_VOIP` / `SUPPRESS_SMS` / `DROP_INVALID` / `DUPLICATE` | Ready-to-filter routing tag |

## 4. Pricing & Zero-Waste Billing Guarantee

- **$0.0035 per lookup** up to 249,999 records (**$0.0033** at 250k+, **$0.0031** at 1M+); **100 free live checks** on signup at `https://bulkphonevalidator.com/account?tab=signup`; prepaid balance from **$10** never expires (`$0` monthly subscription).
- **`$0` on Errors & Blank Rows**: Empty cells, `4xx` validation errors, `429` rate-limit backoffs, and `5xx` server timeouts never deduct credits.
- **`$0` on Interrupted Job Retries (24h `Idempotency-Key`)**: Every batch chunk attaches a deterministic SHA-256 `Idempotency-Key` (`cli-<fileHash>-c<idx>-<chunkHash>`), replaying free (`Idempotent-Replayed: true`) if a connection drops mid-file.
- **`$0` on 30-Day Local Repeat Numbers**: The CLI caches validated E.164 results locally in `~/.bulkphonevalidator/cache-v1.json` for **30 days** (`--cache-days 30`, or `--no-cache` to force live refresh), resolving repeat numbers across weekly exports in `0 ms` at **$0**.
