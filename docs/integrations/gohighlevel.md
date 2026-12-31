# GoHighLevel Phone Validation & 10DLC Landline Filter Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/gohighlevel`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Verification Receipt**: `reports/ghl-custom-webhook-e2e-20261231.json`

## 1. Why GoHighLevel & LC Phone Agencies Validate Phone Numbers Before `Send SMS`

Automated SMS sequences sent via **GoHighLevel (LC Phone / LeadConnector / Twilio 10DLC)** to copper landlines, vacant NANPA exchanges, fictional `555-01xx` form submissions, or disposable `TextNow / Sinch / Onvoy` burner numbers trigger hard-bounce carrier error codes (`30005` / `30006`) and sub-account messaging throttling. Adding a real-time **Custom Webhook** gate before your first `Send SMS` step filters dead lines and burners in `<100 ms` across 364,000+ NANPA/CNAC blocks, 3,066 carrier OCNs, and live North American NPAC LRN porting (`live_npac_lrn`).

## 2. 3-Minute Setup Steps

1. **Claim 100 Free Live Checks (or Mint a `$0` Sandbox Key)**: Sign in at `https://bulkphonevalidator.com/account?tab=signup` for a `bpv_live_` key (100 free live LRN checks), or mint a `$0` `bpv_test_` sandbox key via `POST https://api.bulkphonevalidator.com/v1/auth/sandbox-key`.
2. **Add `Custom Webhook` Before `Send SMS`**: In GoHighLevel **Automation → Workflows**, insert a **Custom Webhook** (`POST`) action right after your lead trigger.
3. **Click `Send Test Request` & Save**: Test with `(415) 858-6273` so GoHighLevel auto-parses `branch`, `suggested_tag`, `e164_format`, `line_type`, `carrier`, and `risk_score`.
4. **Add 3-Way `If / Else` Branching**: Route `branch == "send_sms"` to 10DLC SMS, `branch == "review_voip"` to email verification, and `branch == "suppress_sms"` to voice/email-only outreach.

## 3. Copy-Paste Webhook Payload (GHL Pre-Branched Endpoint)

```json
{
  "method": "POST",
  "url": "https://api.bulkphonevalidator.com/v1/integrations/ghl/workflow-action/validate-phone",
  "headers": {
    "Authorization": "Bearer bpv_live_YOUR_API_KEY",
    "Content-Type": "application/json",
    "Idempotency-Key": "ghl-{{contact.id}}"
  },
  "body": {
    "phone": "{{contact.phone}}",
    "default_country": "US",
    "max_voip_risk_score": 70
  }
}
```

## 4. Returned Field Mapping Table

| Returned JSON Key | GHL Custom Value Token | Example Value | GHL Action Mapping |
| :--- | :--- | :--- | :--- |
| `branch` | `{{custom_webhook.1.response.body.branch}}` | `"send_sms"` / `"review_voip"` / `"suppress_sms"` | `If / Else` 3-way routing gate |
| `suggested_tag` | `{{custom_webhook.1.response.body.suggested_tag}}` | `"bpv-sms-safe-mobile"` | `Add Contact Tag` |
| `e164_format` | `{{custom_webhook.1.response.body.e164_format}}` | `"+14158586273"` | `Update Contact -> Phone` |
| `line_type` | `{{custom_webhook.1.response.body.line_type}}` | `"mobile"`, `"landline"`, `"voip"`, `"invalid"` | Custom Field `Phone Line Type` |
| `carrier` | `{{custom_webhook.1.response.body.carrier}}` | `"AT&T Mobility"` | Custom Field `Phone Carrier` |
| `risk_score` | `{{custom_webhook.1.response.body.risk_score}}` | `86` | Custom Field `VoIP Risk Score` |
| `quiet_hours_local` | `{{custom_webhook.1.response.body.quiet_hours_local}}` | `"20:00-08:00"` | State mini-TCPA calling window |

## 5. Pricing & Zero-Double-Charge Retry Guarantee

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid balance from **$10** never expires ($0 monthly fee).
- Only completed `200 OK` lookups count (including rows flagged as invalid, vacant, fake `555`, landline, VoIP, or duplicate).
- Blank inputs, `4xx/5xx` errors, and 24-hour `Idempotency-Key: ghl-{{contact.id}}` retries cost **$0**.
