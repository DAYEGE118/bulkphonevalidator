# Migrating from FreeCarrierLookup & NumVerify to BulkPhoneValidator

Teams typically outgrow **FreeCarrierLookup** or **NumVerify** when they hit one of three walls:

1. **FreeCarrierLookup Web Caps & Manual Copy-Paste:** Great for checking one number manually in a browser, but breaks down once you need to clean a 5,000-row CSV, call an automated REST/MCP endpoint, or wire live validation into Zapier, n8n, Google Sheets, Excel, or GoHighLevel.
2. **NumVerify Free Tier (`100/month`) & Monthly Subscription Lock-In:** Monthly SaaS plans reset unused credits every billing cycle, while bursty lead-gen or seasonal SMS lists only need to pay for the exact numbers checked.
3. **Ported North American Numbers & VoIP Burners:** Static prefix tables miss ported mobile/landline/VoIP switches (`51.22%` ported and `25.61%` line-type flips in our [500-number North America benchmark](../../benchmarks/na-500-lrn-vs-libphonenumber)).

---

## 1. Side-by-Side Comparison

| Capability | FreeCarrierLookup (Web) | NumVerify (API) | BulkPhoneValidator (`v1.2.0`) |
| :--- | :--- | :--- | :--- |
| **Free Quick Checks** | Rate-limited web form | 100/month recurring cap | **Free browser tools (no login)** + **100 free live API checks on signup** + **`$0` sandbox key** |
| **Pricing Model** | Manual web / paid credits | Monthly subscription tiers (unused credits expire) | **Pay-as-you-go `$0.0035/lookup`** (`$10` deposit, **credits never expire**, `$0` monthly fee) |
| **North America Live NPAC LRN** | Carrier check (web single) | Prefix-based carrier mapping | **Direct Live NPAC LRN (`live_npac_lrn`)** — current serving carrier & post-port line type |
| **Bulk CSV / Spreadsheet Scrubbing** | Manual 1-by-1 | Custom code loop | **Web CSV uploader**, **1-line `npx` / `pip` / Docker CLI**, **Google Sheets & Microsoft Excel add-ins** |
| **Sync & Async Batch API** | None | Single-number endpoint | **Up to `1,000` / sync call** (`POST /v1/lookups/batch`) & **`250,000` / async job** (`POST /v1/batches`) |
| **Disposable VoIP / TextNow Risk Score** | Basic carrier name | Basic line type | **`0–100` VoIP Risk Score**, `is_disposable_voip`, vacant exchange & `555-01xx` trap rejection |
| **Workflow & AI Ecosystem** | None | REST only | **Zapier, n8n, GoHighLevel, HubSpot, Clay, Chrome Extension, Remote MCP (`2025-06-18`)** |

---

## 2. NumVerify -> BulkPhoneValidator JSON Field Mapping

| NumVerify Field | BulkPhoneValidator Field | Notes |
| :--- | :--- | :--- |
| `valid` | `valid` | Rejects malformed syntax, vacant NANPA exchanges, and fictional `555-01xx` traps |
| `international_format` | `e164_format` | Normalized ITU-T E.164 (e.g. `"+14703002190"`) |
| `country_code` | `country_code` | ISO-3166 alpha-2 (`"US"`, `"CA"`, `"GB"`, etc. across 245+ countries) |
| `location` | `locality` / `region` | Clean city/state locality & US state TCPA timezone |
| `carrier` | `carrier` | Current post-port serving carrier (`live_npac_lrn` for US/CA, `live_global_carrier` globally) |
| `line_type` | `line_type` | `mobile`, `landline`, `voip`, `toll_free`, `invalid` |
| *(not provided)* | `ported` | `true` when live NPAC LRN differs from the original NPA-NXX block |
| *(not provided)* | `is_disposable_voip` / `risk_score` | Flags TextNow, Sinch/Onvoy, Peerless, Iristel, and virtual burner pools (`0–100`) |

---

## 3. Drop-In Replacement Examples

### cURL (Single & Batch)

```bash
# Single lookup (replaces GET apilayer.net/api/validate)
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+14703002190","default_country":"US"}'

# Batch up to 1,000 numbers in 1 request (replaces 1,000 sequential NumVerify calls)
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups/batch \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"default_country":"US","phones":["+14158586273","+14703002190"]}'
```

### Python (`pip install bulkphonevalidator`)

```python
from bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient()  # Reads BPV_API_KEY or ~/.bulkphonevalidator/credentials.json
res = client.validate_phone("(470) 300-2190", default_country="US")
print(res["e164_format"], res["line_type"], res["carrier"], res["ported"], res["risk_score"])
```

### Node.js (`npm install bulkphonevalidator`)

```js
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const client = new BulkPhoneValidatorClient({ apiKey: process.env.BPV_API_KEY });
const batch = await client.validateBatch(['+14158586273', '+14703002190'], { defaultCountry: 'US' });
console.log(batch.results);
```

### Zero-Code & Terminal Bulk Replacement (No More Manual Web Lookups)

```bash
# 1-line CSV scrubber with 30-day $0 local repeat cache
BPV_API_KEY=bpv_live_xxx npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only -y

# Or via Docker (zero Node.js install needed)
docker run --rm -v "$PWD:/work" -e BPV_API_KEY=bpv_live_xxx \
  ghcr.io/dayege118/bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only -y
```

- **Prefer spreadsheets?** Use the [Google Sheets Scrubber & `=BPV_*` Formulas](../integrations/google-sheets.md) or [Microsoft Excel Add-in (`v1.2.0`)](https://api.bulkphonevalidator.com/excel-addin/manifest.xml).
- **Prefer quick free web checks?** Use [Phone Carrier Lookup](https://bulkphonevalidator.com/phone-carrier-lookup), [Cell or Landline Checker](https://bulkphonevalidator.com/cell-or-landline), or [TextNow Lookup](https://bulkphonevalidator.com/textnow-number-lookup).
