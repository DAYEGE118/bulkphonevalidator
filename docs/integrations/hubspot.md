# HubSpot Phone Validation: Live LRN Carrier, E.164 & VoIP Hygiene Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/hubspot`
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **E2E Receipt**: `reports/stage35-batch2-integrations-e2e-20261231.json`

## 1. Two Verified Ways to Validate HubSpot CRM Contacts

- **Path A (Any HubSpot Tier · Zero Code)**: Connect via our Official Zapier App (`#254422` · `https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/`): *HubSpot New Contact → BulkPhoneValidator: Validate Phone Number → HubSpot Update Contact*.
- **Path B (HubSpot Operations Hub Pro / Enterprise · Native In-Workflow)**: Paste our zero-dependency **Node.js 20 Custom Code** action directly inside a Contact workflow using secret `BPV_API_KEY` and `Idempotency-Key: hs-contact-{{objectId}}`.

## 2. Production HubSpot `Node.js 20` Custom Code Action

```javascript
exports.main = async (event, callback) => {
  const apiKey = process.env.BPV_API_KEY;
  const rawPhone = String((event.inputFields && event.inputFields.phone) || '').trim();
  const rawCountry = String((event.inputFields && event.inputFields.country_iso2) || 'US').trim();
  const defaultCountry = /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : 'US';
  const contactId = String((event.object && event.object.objectId) || '0');

  if (!rawPhone) {
    return callback({
      outputFields: {
        bpv_valid: false, bpv_e164: '', bpv_line_type: 'empty',
        bpv_carrier: '', bpv_ported: false, bpv_voip_risk: 0,
        bpv_quiet_hours: '', bpv_sms_action: 'SKIP_EMPTY'
      }
    });
  }

  const res = await fetch('https://api.bulkphonevalidator.com/v1/lookups', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'hs-contact-' + contactId
    },
    body: JSON.stringify({ phone: rawPhone, default_country: defaultCountry })
  });
  if (!res.ok) throw new Error('BulkPhoneValidator HTTP ' + res.status);
  const r = await res.json();

  let smsAction = 'SUPPRESS_SMS';
  if (!r.valid) smsAction = 'DROP_INVALID';
  else if (r.line_type === 'mobile' && Number(r.risk_score || 0) < 70) smsAction = 'SEND_SMS';
  else if (r.line_type === 'voip' && (r.is_disposable_voip || Number(r.risk_score || 0) >= 70)) smsAction = 'REVIEW_VOIP';

  callback({
    outputFields: {
      bpv_valid: Boolean(r.valid),
      bpv_e164: r.e164_format || '',
      bpv_line_type: r.line_type || 'invalid',
      bpv_carrier: r.carrier || '',
      bpv_ported: Boolean(r.ported),
      bpv_voip_risk: Number(r.risk_score || 0),
      bpv_quiet_hours: r.quiet_hours_local || '',
      bpv_sms_action: smsAction
    }
  });
};
```

## 3. HubSpot Contact Property Mapping

| HubSpot Output / Property | API Field | Example | Workflow Branch |
| :--- | :--- | :--- | :--- |
| `mobilephone` | `e164_format` | `"+14158586273"` | Write when `bpv_line_type == "mobile"` |
| `bpv_line_type` | `line_type` | `"mobile"`, `"landline"`, `"voip"` | Exclude `"landline"` from SMS |
| `bpv_carrier` / `bpv_ported` | `carrier`, `ported` | `"AT&T Mobility"` / `false` | Live NPAC LRN carrier attribution |
| `bpv_voip_risk` | `risk_score` | `86` (`TextNow` / `Onvoy`) | Divert `>= 70` to email verification |
| `bpv_quiet_hours` | `quiet_hours_local` | `"20:00-08:00"` | State mini-TCPA calling window |
| `bpv_sms_action` | Computed | `"SEND_SMS"` / `"REVIEW_VOIP"` / `"SUPPRESS_SMS"` | Primary `If/then` SMS branch |

## 4. Pricing & Historical Backfill

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; `$10` non-expiring prepaid wallet.
- Backfill 10k–250k historical contacts via CSV upload on `https://bulkphonevalidator.com/` or `npx -y bulkphonevalidator clean contacts.csv -o clean.csv`.
