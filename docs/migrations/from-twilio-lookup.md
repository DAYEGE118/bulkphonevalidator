# Migrating from Twilio Lookup (v1 Sunset & v2 Pricing) to BulkPhoneValidator

If you are migrating off the deprecated **Twilio Lookup v1 API** or auditing your **Twilio Lookup v2** bill for bulk SMS list hygiene, CRM enrichment, or signup fraud screening, BulkPhoneValidator provides live North American **NPAC LRN carrier porting**, **cell vs. landline vs. VoIP classification**, **0–100 disposable VoIP / TextNow risk scoring**, and **US state TCPA quiet-hours screening** in a single flat-rate request.

- **Free Live Trial:** 100 free live lookups on signup at [bulkphonevalidator.com/account](https://bulkphonevalidator.com/account?tab=signup) (or mint an instant `$0` `bpv_test_` sandbox key via API / CLI / MCP)
- **Live OpenAPI 3.1 Spec:** https://api.bulkphonevalidator.com/openapi.json
- **Full API Reference:** https://bulkphonevalidator.com/api-docs

---

## 1. Cost & Feature Comparison (Twilio Lookup v2 vs. BulkPhoneValidator)

Twilio Lookup v2 bills modular add-on packages per lookup (Line Type Intelligence alone lists at **`$0.008/lookup`**, i.e. `$8.00` per 1,000 lookups, before extra packages). BulkPhoneValidator returns E.164 normalization, live LRN carrier porting, line type, disposable VoIP risk score, and TCPA state metadata in one call starting at **`$0.0035/lookup`** (**56% lower cost**; Twilio's `$0.008` is **128% more expensive** per lookup).

| Capability | Twilio Lookup v2 (Line Type Intelligence) | BulkPhoneValidator (`v1.2.0` API / SDK / CLI / MCP) |
| :--- | :--- | :--- |
| **List Price per Lookup** | `$0.0080` (`$8.00` / 1,000) | **`$0.0035`** (`$3.50` / 1,000; `$0.0033` at 250k+; `$0.0031` at 1M+) |
| **100,000 Numbers Cleaned** | `$800.00` | **`$350.00`** (**Save `$450.00`**) |
| **Minimum Deposit / Expiry** | Account billing + modular packages | **`$10` prepaid wallet, never expires**, no monthly fee |
| **Live North America Porting (NPAC LRN)** | Included in Line Type Intelligence | **Included** (`live_npac_lrn`, `62.4 ms` p50 US-East) |
| **Disposable VoIP / TextNow Risk Score (0–100)** | Separate SMS Pumping / Fraud add-ons | **Included** (`is_disposable_voip`, `risk_score`, `carrier`) |
| **Sync Batch Endpoint** | Single-number REST per request | **Up to `1,000` numbers per `POST /v1/lookups/batch`** (`1.02 s` for 500 numbers) |
| **Async Bulk CSV Engine** | Build your own queue | **Up to `250,000` rows per job** (`POST /v1/batches`) |
| **1-Line Terminal & Pandas Scrubber** | Custom scripts | **`npx -y bulkphonevalidator clean`**, **`pip install bulkphonevalidator`**, **Docker (`ghcr.io`)**, **Sheets / Excel / Zapier / n8n / MCP** |
| **Retry & Repeat Billing Safety** | Billed per request | **`$0`** on blank rows, `4xx/429/5xx` errors, 24h `Idempotency-Key` retries, and 30-day local CLI/SDK cache |

---

## 2. Response Field Mapping

| Twilio Lookup v2 Field | BulkPhoneValidator Field | Example Value |
| :--- | :--- | :--- |
| `phone_number` | `e164_format` | `"+14703002190"` |
| `valid` | `valid` | `true` |
| `country_code` | `country_code` | `"US"` |
| `line_type_intelligence.type` (`mobile` / `landline` / `nonFixedVoip` / `fixedVoip`) | `line_type` (`mobile` / `landline` / `voip` / `toll_free`) | `"voip"` |
| `line_type_intelligence.carrier_name` | `carrier` | `"Sinch / Onvoy (TextNow Wholesale)"` |
| *(requires separate package)* | `ported` | `true` |
| *(requires separate package)* | `is_disposable_voip` / `risk_score` | `true` / `86` |
| *(not included)* | `quiet_hours_local` / `tcpa_notes` | `"21:00-08:00 America/New_York"` |

---

## 3. Drop-In Code Replacement

### cURL (Single Number & Sync Batch)

```bash
# Single lookup (live NPAC LRN + carrier + line type + VoIP risk)
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+14158586273","default_country":"US"}'

# Batch lookup (up to 1,000 numbers in 1 HTTPS request)
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups/batch \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: twilio-migration-batch-001" \
  -d '{"default_country":"US","phones":["+14158586273","+14703002190","+12125550199"]}'
```

### Node.js (`npm install bulkphonevalidator`)

```js
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const client = new BulkPhoneValidatorClient({ apiKey: process.env.BPV_API_KEY });

const res = await client.validatePhone('+14158586273', { defaultCountry: 'US' });
if (!res.valid || res.line_type !== 'mobile' || res.is_disposable_voip) {
  console.log('Suppress before Twilio 10DLC SMS send:', res.line_type, res.carrier, res.risk_score);
}
```

### Python (`pip install bulkphonevalidator`)

```python
from bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient()  # Reads BPV_API_KEY
res = client.validate_phone("+14158586273", default_country="US")

can_send_sms = res["valid"] and res["line_type"] == "mobile" and not res["is_disposable_voip"]
print(res["e164_format"], res["carrier"], res["line_type"], "SMS OK:", can_send_sms)
```

### 1-Line Terminal / Docker CSV Scrubbing (Before Sending 10DLC Campaigns)

```bash
# Node npx (zero install, 30-day $0 local cache)
BPV_API_KEY=bpv_live_xxx npx -y bulkphonevalidator clean leads.csv -o sms_ready.csv \
  --rejected suppressed.csv --mobiles-only --drop-voip --drop-duplicates -y

# Docker (GHCR zero-dependency Alpine CLI)
docker run --rm -v "$PWD:/work" -e BPV_API_KEY=bpv_live_xxx \
  ghcr.io/dayege118/bulkphonevalidator clean leads.csv -o sms_ready.csv --mobiles-only --drop-voip -y
```

---

## 4. Billing & Compliance Clarity

- **Countable Records:** Every submitted non-empty phone record returning `HTTP 200` (including flagged invalid, vacant, landline, VoIP, or duplicate rows) consumes `1` lookup credit so your pipeline receives full audit diagnostics.
- **Zero-Waste Protection:** Blank spreadsheet rows, malformed `4xx` requests, `429` rate limits, `5xx` errors, 24-hour `Idempotency-Key` retries, and repeat numbers served from the 30-day local CLI/SDK cache cost **`$0.00`**.
- **Compliant Telecom Metadata Only:** BulkPhoneValidator returns carrier, line type, porting, and VoIP risk routing metadata only — no subscriber names, home addresses, or social-media scraping.
