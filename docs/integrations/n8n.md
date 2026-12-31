# n8n Phone Validation Node: Live NPAC LRN, VoIP Burner Gate & AI Agent Tool

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/n8n`
> **npm Package**: `n8n-nodes-bulkphonevalidator` (SLSA Provenance v1 · zero runtime dependencies · `usableAsTool: true`)
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Receipt**: `reports/stage35-batch2-integrations-e2e-20261231.json`

## 1. Why Validate Phone Numbers in n8n?

Self-hosted and cloud **n8n** pipelines sit between lead triggers (`Webhook`, `Typeform`, `Meta Lead Ads`, `HubSpot`, `Postgres`) and outbound SMS or AI voice agents (`Twilio 10DLC`, `GoHighLevel`, `Retell`, `Vapi`). Our zero-dependency `n8n-nodes-bulkphonevalidator` community node enriches single leads in `<100 ms` and batches of up to `1,000` numbers across `364,000+` NANPA/CNAC blocks, `3,066` carrier OCNs, live North American NPAC LRN porting (`live_npac_lrn`), and global Tier-1 carrier routing (`live_global_carrier`).

## 2. 3-Minute Setup Steps

1. **Install Community Node**: In n8n, open **Settings → Community Nodes → Install**, enter `n8n-nodes-bulkphonevalidator`, and click **Install** (`npm install n8n-nodes-bulkphonevalidator` for custom Docker images).
2. **Configure `BulkPhoneValidator API` Credential**: Claim **100 free live checks** at `https://bulkphonevalidator.com/account?tab=signup` (`bpv_live_`) or mint a `$0` `bpv_test_` sandbox key via `POST /v1/auth/sandbox-key`. Paste into n8n and save (auto-verifies via `GET /v1/account`).
3. **Single, 1,000-Number Batch, or AI Agent Tool**:
   - **Single**: `Phone → Validate`, enable `Include SMS Routing Helper` (`sms_safe` + `recommended_action`).
   - **Batch (`1–1,000`)**: `Phone → Validate Batch` with `Split Into Individual Items = true`.
   - **n8n AI Agent**: Click `+ Tool` under any n8n **AI Agent** node (`usableAsTool: true`).

## 3. Ready-to-Import n8n Node JSON

```json
{
  "nodes": [
    {
      "parameters": {
        "resource": "phone",
        "operation": "validate",
        "phone": "={{ $json.body.phone || $json.phone }}",
        "additionalFields": {
          "defaultCountry": "US",
          "idempotencyKey": "=n8n-lead-{{ $json.body.id || $execution.id }}",
          "includeSmsDecision": true,
          "maxVoipRiskScore": 70
        }
      },
      "name": "BulkPhoneValidator",
      "type": "n8n-nodes-bulkphonevalidator.bulkPhoneValidator",
      "typeVersion": 1,
      "position": [480, 300]
    }
  ]
}
```

## 4. n8n Expression & Switch Branch Mapping

| n8n Expression | Example Output | Recommended Action |
| :--- | :--- | :--- |
| `{{ $json.recommended_action }}` | `"send_sms"` \| `"review_voip"` \| `"suppress_sms"` | 1-step n8n `Switch` before Twilio / GHL SMS |
| `{{ $json.e164_format }}` | `"+14158586273"` | Clean ITU-T E.164 primary key |
| `{{ $json.line_type }}` | `"mobile"`, `"voip"`, `"landline"`, `"invalid"` | Wireless vs. copper wireline filter |
| `{{ $json.carrier }}` / `{{ $json.ported }}` | `"AT&T Mobility"` / `false` | Live NPAC LRN operator & porting |
| `{{ $json.risk_score }}` | `86` (`TextNow` / `Sinch / Onvoy`) | Block burner signups `>= 70` |
| `{{ $json.quiet_hours_local }}` | `"20:00-08:00"` | State mini-TCPA calling window |

## 5. Pricing & Zero-Double-Charge Retry Safety

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid wallet from **$10** never expires ($0/month).
- Empty strings, `4xx/5xx` errors, automatic `429 Retry-After` backoffs, and 24-hour `Idempotency-Key` retries cost **$0**.
