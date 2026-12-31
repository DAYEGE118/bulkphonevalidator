# Zapier Phone Validation Integration — Official 3-Action App Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/zapier`
> **Official Zapier Invite Link (`App #254422` · `v1.0.2`)**: `https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Receipt**: `reports/zapier-app-254422-e2e-20261231.json`

## 1. Why Gate Zapier Lead Pipelines Before `Send SMS` or CRM Sync?

Inbound leads from **Meta Lead Ads**, **Typeform**, **HubSpot**, **Webflow**, and **Calendly** routinely include copper landlines, fictional `555-01xx` throwaways, and `TextNow / Sinch / Onvoy / Google Voice` burner numbers. Adding our official **BulkPhoneValidator** Zapier action right after your trigger enriches every phone number in `<100 ms` across 364,000+ NANPA/CNAC prefixes, 3,066 carrier OCNs, and live North American NPAC LRN porting (`live_npac_lrn`)—without requiring Zapier's paid *Webhooks by Zapier* plan.

## 2. 3-Minute Setup Steps

1. **Accept Official Zapier Invite**: Open `https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/` and click **Accept Invite & Build a Zap**.
2. **Connect Your API Key**: Paste your `bpv_live_` key (100 free live checks at `https://bulkphonevalidator.com/account?tab=signup`) or a `$0` `bpv_test_` sandbox key.
3. **Select `Validate Phone Number`**: Map your trigger's phone field and ISO-2 country code (default `US`), then click **Test Step** to load all 18 output pills.
4. **Add a `Filter by Zapier` Gate**: Allow downstream 10DLC SMS only when `Is Valid == true`, `Line Type == mobile`, and `VoIP Risk Score < 70`.

## 3. Native Zapier Actions (3)

| Action Label | Key & Endpoint | Inputs | Output Highlights |
| :--- | :--- | :--- | :--- |
| **Validate Phone Number** | `validate_phone` (`POST /v1/lookups`) | `phone`, `default_country="US"` | 18 fields: `e164_format`, `line_type`, `carrier`, `ported`, `is_disposable_voip`, `risk_score`, `quiet_hours_local` |
| **Validate Phone Numbers in Bulk** | `validate_phone_batch` (`POST /v1/lookups/batch`) | `phones[]` (`1–1,000`), `default_country="US"` | 4-bucket `summary` (`mobile`, `voip`, `disposable_voip`, `landline`, `invalid`, `duplicates_flagged`) + `results[]` |
| **Check Account Balance** | `check_account_balance` (`GET /v1/account`) | *(none)* | `credits_balance`, `free_checks_remaining`, `wallet_balance_usd`, `rps_limit` |

## 4. Zapier Output Pill Mapping Table

| Zapier Output Pill | JSON Key | Example Value | Filter / CRM Action |
| :--- | :--- | :--- | :--- |
| `Is Valid` | `valid` | `true` / `false` | Filter `(Boolean) Is true` |
| `Line Type` | `line_type` | `"mobile"`, `"landline"`, `"voip"` | Route `"mobile"` to SMS; `"landline"` to email/voice |
| `Carrier Name` | `carrier` | `"AT&T Mobility"` | CRM `Phone Carrier` custom field |
| `Is Disposable VoIP` & `VoIP Risk Score` | `is_disposable_voip`, `risk_score` | `true`, `86` | Block burners `>= 70` from trial/SMS flows |
| `E.164 Format` | `e164_format` | `"+14158586273"` | Deduplicate CRM contact phone field |
| `TCPA Quiet Hours (Local)` | `quiet_hours_local` | `"20:00-08:00"` | Delay outbound SMS/calls in strict mini-TCPA states |

## 5. Pricing & Retry Safety

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid balance from **$10** never expires ($0 monthly fee).
- Built-in automatic `429` retry backoff (`ThrottledError`); blank inputs and `4xx/5xx` errors cost **$0**.
