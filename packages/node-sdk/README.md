# bulkphonevalidator (`v1.2.0` — Official Node.js SDK & 1-Line CSV Scrubber CLI)

Official zero-dependency **Node.js 18+ SDK** and **1-Line Terminal CSV/TSV Scrubber CLI** (`npx -y bulkphonevalidator clean`) for **[BulkPhoneValidator](https://bulkphonevalidator.com/)** (`https://api.bulkphonevalidator.com`) — real-time ITU-T E.164 validation, live North American NPAC LRN carrier porting (`live_npac_lrn`), `3,066` carrier OCNs, `0–100` disposable VoIP / TextNow burner risk scoring, and 250,000-row batch hygiene.

---

## 1. One-Line Terminal CSV / TSV Scrubber CLI (`npx`)

Scrub local lead lists directly from your terminal or GitHub Actions CI without uploading spreadsheets to any third-party browser UI:

```bash
# Keep clean mobile numbers, drop TextNow/VoIP burners, landlines & duplicates
BPV_API_KEY=bpv_live_xxx npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only --drop-duplicates

# Zero-signup $0 sandbox test run (auto-mints & caches a bpv_test_ key)
npx -y bulkphonevalidator clean leads.csv -o clean.csv --sandbox-email dev@yourcompany.com -y

# Single number lookup & prepaid wallet balance check
npx -y bulkphonevalidator lookup "(415) 858-6273"
npx -y bulkphonevalidator balance
```

### Why Engineers & RevOps Teams Use `npx bulkphonevalidator clean`

- **Auto-Sniffs Phone Columns & RFC 4180 Quoted CSV/TSV:** Automatically detects phone columns (`phone`, `mobile`, `contact_phone`, or digit-pattern sampling) while preserving 100% of your original CRM columns and appending `bpv_e164`, `bpv_valid`, `bpv_line_type`, `bpv_carrier`, `bpv_ported`, `bpv_disposable_voip`, `bpv_risk_score`, `bpv_quiet_hours`, and `bpv_sms_action`.
- **Pre-Run Exact USD Cost Quote (`--dry-run` / Interactive Prompt):** Calculates exact net lookups, free checks applied, and USD charge *before* calling `/v1/lookups/batch` (pass `-y` for non-interactive CI/CD).
- **Billing Safety Guarantee (`$0` Error & Repeat Protection):**
  - **`$0` on Blank Rows & `4xx / 429 / 5xx` Errors:** Blank cells, malformed requests, rate-limit retries, and upstream timeouts never deduct credits.
  - **`$0` on 24-Hour Interrupted Retries:** Deterministic file-hash `Idempotency-Key` headers (`Idempotent-Replayed: true`) let interrupted jobs resume at zero double-charge.
  - **`$0` on 30-Day Repeat Numbers (Local CLI Cache):** Built-in 30-day local E.164 disk cache (`~/.bulkphonevalidator/cache-v1.json`, configurable via `--cache-days 30` or `--no-cache`) resolves previously cleaned numbers locally in `0 ms` for `$0`.

| CLI Flag | Description |
| :--- | :--- |
| `-o, --output <file>` | Output cleaned CSV/TSV path (default: `<input>.clean.csv`) |
| `--rejected <file>` | Optional audit CSV capturing dropped rows + `bpv_drop_reason` |
| `-c, --column <name\|idx>` | Explicit phone column name or index (auto-detected if omitted) |
| `--country <ISO2>` | Default country for national-format numbers (default: `US`) |
| `--mobiles-only` | Keep only valid physical mobile rows (`SEND_SMS` ready) |
| `--drop-voip` | Drop all VoIP & virtual burner rows (`TextNow`, `Onvoy`, `Google Voice`) |
| `--drop-disposable` | Drop only disposable VoIP burners (`is_disposable_voip == true`) |
| `--drop-landline` | Drop fixed/copper landline numbers |
| `--drop-invalid` | Drop unassigned NANPA blocks, `555-01xx` traps & malformed numbers |
| `--drop-duplicates` | Keep first canonical `E.164` occurrence, drop subsequent duplicates |
| `--max-risk <0-100>` | Drop rows with `risk_score` above threshold (e.g. `--max-risk 69`) |
| `--json-summary <file>` | Save structured JSON execution & billing receipt for CI pipelines |
| `--dry-run` / `-y` | `--dry-run` prints offline quote only; `-y` skips prompt in CI |

---

## 2. Node.js SDK Quickstart

```bash
npm install bulkphonevalidator
```

```js
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY // bpv_live_... or bpv_test_...
});

// Optional zero-signup $0 sandbox key provisioning (auto-activates on client):
// await client.provisionSandboxKey('dev@yourcompany.com');

// 1. Single lookup (<100 ms median, built-in 429 retry backoff)
const res = await client.validatePhone('(415) 858-6273', {
  defaultCountry: 'US',
  idempotencyKey: 'signup-check-1001'
});
console.log(res.e164_format, res.line_type, res.carrier, res.risk_score);
console.log('Credits remaining:', client.lastRateMeta?.creditsRemaining);

// 2. Synchronous batch lookup (1 to 1,000 numbers with cross-format deduplication)
const batch = await client.validateBatch([
  '(415) 858-6273',
  '+14158586273',
  '212-202-4410',
  '212-555-0192'
]);
console.log(batch.summary);
```

## Links

- **Claim 100 Free Live Checks (`$0.0035`/lookup after):** https://bulkphonevalidator.com/account?tab=signup
- **Interactive API Docs:** https://bulkphonevalidator.com/api-docs
- **9-Client Cloud & Local MCP Setup Hub (`2025-06-18`):** https://bulkphonevalidator.com/mcp-server (`https://api.bulkphonevalidator.com/mcp`)
- **OpenAPI 3.1 Schema:** https://api.bulkphonevalidator.com/openapi.json

## License

MIT — Support: support@bulkphonevalidator.com
