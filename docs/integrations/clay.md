# Clay.com Phone Validation: $0.0035 BYOK HTTP Waterfall & VoIP Filter Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/clay`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Receipt**: `reports/stage35-batch2-integrations-e2e-20261231.json`

## 1. Direct `$0.0035` BYOK Enrichment in Clay (`0` Clay Credits)

Instead of spending 2–5 Clay credits (`$0.03–$0.07/row`) on third-party phone validation columns, point Clay's built-in **HTTP API** column directly at `POST https://api.bulkphonevalidator.com/v1/lookups` using your own `bpv_live_` key (**0 Clay credits** + **$0.0035/row** direct rate, **30 req/s** funded throughput).

## 2. 3-Minute Setup in Clay.com

1. **Get API Key**: Claim **100 free live checks** at `https://bulkphonevalidator.com/account?tab=signup` (`bpv_live_`) or mint a `$0` `bpv_test_` sandbox key on `https://bulkphonevalidator.com/api-docs`.
2. **Add `HTTP API` Column**:
   - **Method**: `POST`
   - **Endpoint**: `https://api.bulkphonevalidator.com/v1/lookups`
   - **Headers**: `Authorization: Bearer bpv_live_YOUR_API_KEY`, `Content-Type: application/json`, and optional `Idempotency-Key: clay-{{/Row_ID}}`
3. **Conditional Run Formula (`$0` Blank Cells)**:
   - Under **Run Settings → Only run if**, set `!!{{/Phone_Number}}` so empty waterfall cells never fire HTTP requests.
4. **Extract Child Columns**: Click any `200 OK` cell and add `e164_format`, `line_type`, `carrier`, `ported`, `is_disposable_voip`, `risk_score`, and `quiet_hours_local` as Clay columns.

## 3. Clay HTTP API JSON Body

```json
{
  "phone": "{{/Phone_Number}}",
  "default_country": "{{/Country_ISO2 || \"US\"}}"
}
```

## 4. Clay Child Column & Push Mapping

| Clay Child Column | Example | Outbound Push Condition |
| :--- | :--- | :--- |
| `valid` | `true` / `false` | Require `valid === true` before CRM sync |
| `e164_format` | `"+14158586273"` | Normalized ITU-T E.164 key |
| `line_type` | `"mobile"`, `"landline"`, `"voip"` | Push `"mobile"` to dialers & 10DLC SMS |
| `carrier` / `ported` | `"AT&T Mobility"` / `false` | Live NPAC LRN carrier & porting |
| `risk_score` | `86` (`TextNow` / `Onvoy`) | Exclude virtual burners `>= 70` |
| `quiet_hours_local` | `"21:00-08:00"` | State mini-TCPA calling hours |

## 5. Pricing & Rate-Limit Settings

- **0 Clay credits** + **$0.0035/lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; `$10` non-expiring prepaid wallet ($0/month).
- Funded live keys run at **30 req/s** (`1,800/min`); for `$0` sandbox keys (`1 req/s`), set Clay's HTTP API Rate Limit to `1 request per 1000 ms`.
