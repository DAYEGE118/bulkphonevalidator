# Make.com Phone Validation: Real-Time 10DLC Router & 1-Operation Batch Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/make`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Receipt**: `reports/stage35-batch2-integrations-e2e-20261231.json`

## 1. Why Validate Phone Numbers in Make.com?

Using Make's built-in **HTTP → Make a request** (`Parse response: Yes`) enriches single webhook leads in `<100 ms` without extra Make app fees, while pairing **Array Aggregator** with `POST /v1/lookups/batch` validates up to **1,000 phone numbers in 1 Make HTTP Operation** (saving 999 Make Operations per batch).

## 2. 3-Minute Setup Steps

1. **Get API Key**: Claim **100 free live checks** at `https://bulkphonevalidator.com/account?tab=signup` (`bpv_live_`) or mint a `$0` `bpv_test_` sandbox key on `https://bulkphonevalidator.com/api-docs`.
2. **Configure `HTTP → Make a request`**:
   - **URL**: `https://api.bulkphonevalidator.com/v1/lookups` (`POST`)
   - **Headers**: `Authorization: Bearer bpv_live_YOUR_API_KEY` and `Idempotency-Key: make-{{var.scenario.executionId}}-{{1.id}}`
   - **Body type**: `Raw` → `JSON (application/json)` → **Parse response**: **`Yes`**
3. **Add Make `Router` Filters**:
   - **Route 1 (SMS Safe)**: `data.valid = true` AND `data.line_type = mobile` AND `data.risk_score < 70`
   - **Route 2 (Burner VoIP)**: `data.is_disposable_voip = true` OR `data.risk_score >= 70`
   - **Route 3 (Fallback)**: Landlines & invalid numbers (suppress SMS)

## 3. Single & 1-Operation Batch JSON Bodies

```json
{
  "phone": "{{1.phone}}",
  "default_country": "{{ifempty(1.country_code; \"US\")}}"
}
```

For 1,000-row batches (`POST https://api.bulkphonevalidator.com/v1/lookups/batch`):

```json
{
  "default_country": "US",
  "phones": {{toJson(map(2.array; "phone"))}}
}
```

## 4. Make Data Pill Mapping

| Make Pill (`Module #2`) | Example | Make Router / CRM Field |
| :--- | :--- | :--- |
| `{{2.data.valid}}` | `true` / `false` | Drop invalid & fictional `555-01xx` numbers |
| `{{2.data.e164_format}}` | `"+14158586273"` | Clean E.164 CRM contact phone |
| `{{2.data.line_type}}` | `"mobile"`, `"landline"`, `"voip"` | Route `"mobile"` to Twilio / GHL SMS |
| `{{2.data.carrier}}` / `{{2.data.ported}}` | `"AT&T Mobility"` / `false` | Live NPAC LRN carrier & porting |
| `{{2.data.risk_score}}` | `86` (`TextNow` / `Onvoy`) | Challenge or suppress `>= 70` |
| `{{2.data.quiet_hours_local}}` | `"20:00-08:00"` | State mini-TCPA quiet window |

## 5. Pricing & Make `Break` Retry Safety

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid wallet from **$10** never expires.
- `Idempotency-Key` guarantees `$0` on Make `Break` retries within 24 hours; blank inputs and `4xx/5xx` errors cost **$0**.
