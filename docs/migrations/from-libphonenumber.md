# Upgrading from `libphonenumber` to Live NPAC LRN Validation

Google's [`libphonenumber`](https://github.com/google/libphonenumber) (and ports like `libphonenumber-js` and Python `phonenumbers`) is the gold standard for **offline syntax parsing and E.164 formatting**. However, its own official FAQ states two structural limits that break **10DLC SMS deliverability**, **VoIP fraud screening**, and **CRM list cleaning** in North America (`+1`):

1. **No Mobile Number Portability (MNP) / LRN Data:** Offline carrier mappers only know which carrier was **originally assigned** the number block decades ago — never where the subscriber ported the number today.
2. **North America (`+1`) Returns `FIXED_LINE_OR_MOBILE`:** Because US and Canadian area codes share mobile, landline, and VoIP exchanges, `libphonenumber` cannot tell a mobile phone from a copper landline or a TextNow burner.

---

## 1. Auditable Proof: Our 500-Number North American Benchmark

We benchmarked `libphonenumber-js/max` (`v1.11.18`), a static NANPA/CNAC original-block table, and our live US-East NPAC LRN engine (`live_npac_lrn`) across **500 stratified US & Canadian numbers**. The complete redacted dataset and `$0` offline verifier are open-sourced in [`benchmarks/na-500-lrn-vs-libphonenumber`](../../benchmarks/na-500-lrn-vs-libphonenumber):

| Metric (410 Geographic `+1` + 90 Edge Cases) | `libphonenumber-js/max` | Static NANPA Block | Live NPAC LRN (`BulkPhoneValidator`) |
| :--- | :---: | :---: | :---: |
| **Mobile / Landline / VoIP Split (410 geo)** | **0 / 410 (`0.00%`)** | 409 / 410 (pre-port only) | **408 / 410 (`99.51%`) post-port** |
| **Ported / Thousand-Block Pooled Detected** | `0` | `0` (`ported=false`) | **210 / 410 (`51.22%`)** |
| **Current Carrier Diverged from Original Block** | N/A | 180 / 410 stale (`43.90%`) | **180 / 410 (`43.90%`) corrected live** |
| **Line-Type Flips vs. Original Block** | N/A | 105 / 410 wrong (`25.61%`) | **105 / 410 (`25.61%`) corrected live** |
| **Disposable VoIP / Burner Numbers Flagged** | **`0`** | Static blocks only | **`120` disposable (`134` total VoIP)** |
| **Vacant NANPA & Fake `555-01xx` Traps Rejected** | **`0 / 50` (`100%` false positive)** | **`50 / 50` (`100%`)** | **`50 / 50` (`100%`)** |
| **Excel `1.41E+10` Scientific Strings Repaired** | `6 / 10` | **`10 / 10` (`100%`)** | **`10 / 10` (`100%`)** |
| **US-East HTTPS Latency** | `<1 ms` (offline) | Local table | **`62.4 ms` p50** (`1.02 s` for 500-number sync batch) |

### Canonical Real-World Example (`+14158586273`)

| Layer | Valid | Line Type | Carrier | Ported | VoIP Risk |
| :--- | :---: | :--- | :--- | :---: | :---: |
| `libphonenumber-js/max` | `true` | `FIXED_LINE_OR_MOBILE` | *(none)* | *(none)* | *(none)* |
| Static NANPA Block | `true` | `mobile` | `AT&T Mobility` | `false` | `5` |
| **Live NPAC LRN (`BulkPhoneValidator`)** | `true` | **`voip`** | **`Twilio Virtual VoIP`** | **`true`** | **`75` (`is_disposable_voip: true`)** |

Verify all 500 rows locally for `$0` (zero API calls):

```bash
node benchmarks/na-500-lrn-vs-libphonenumber/verify-published-csv.mjs
```

Read the full breakdown: **[libphonenumber vs. Live NPAC LRN Benchmark](https://bulkphonevalidator.com/blog/libphonenumber-vs-live-lrn-benchmark)**.

---

## 2. Recommended Hybrid Architecture (Keep `libphonenumber` in the UI, Add Live LRN on Submit)

You do **not** have to rip `libphonenumber` out of your frontend input masks. The cleanest, lowest-cost pattern is a two-stage pipeline:

1. **Client-Side (`$0`, `<1 ms`):** Keep `libphonenumber` for instant typing masks and basic length/syntax hints so typos never waste an API credit.
2. **Server-Side / Pre-Campaign (`$0.0035/lookup`):** Call BulkPhoneValidator on form submission, webhook arrival, or pre-SMS CSV export to resolve **live NPAC LRN porting**, **landline suppression** (preventing Twilio Error `30006`), and **disposable VoIP blocking** (TextNow / Sinch / Onvoy / Google Voice).

### Node.js Hybrid Snippet

```js
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const bpv = new BulkPhoneValidatorClient({ apiKey: process.env.BPV_API_KEY });

export async function verifySignupPhone(rawInput, defaultCountry = 'US') {
  // Stage 1 ($0 offline): reject obvious typos before making any network call
  const parsed = parsePhoneNumberFromString(rawInput, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return { allowed: false, reason: 'invalid_syntax' };
  }

  // Stage 2 (Live NPAC LRN): verify current line type, carrier & VoIP burner risk
  const live = await bpv.validatePhone(parsed.number, { defaultCountry });
  if (!live.valid) return { allowed: false, reason: live.invalid_reason || 'unassigned_exchange' };
  if (live.is_disposable_voip || live.risk_score >= 70) {
    return { allowed: false, reason: 'disposable_voip', carrier: live.carrier, risk: live.risk_score };
  }
  return {
    allowed: true,
    e164: live.e164_format,
    lineType: live.line_type,
    carrier: live.carrier,
    ported: live.ported,
    smsReady: live.line_type === 'mobile'
  };
}
```

### Python + Pandas Bulk Pipeline (`pip install bulkphonevalidator`)

```python
import pandas as pd
from bulkphonevalidator import BulkPhoneValidatorClient

df = pd.read_csv("raw_signups.csv")
client = BulkPhoneValidatorClient()  # Reads BPV_API_KEY

# Automatically repairs Excel 1.41E+10 strings, caches repeats for 30 days ($0), and resolves live LRN
clean_mobiles = client.clean_dataframe(
    df,
    column="phone",
    default_country="US",
    mobiles_only=True,
    drop_voip=True,
    drop_duplicates=True,
)
clean_mobiles.to_csv("verified_mobiles.csv", index=False)
```

---

## 3. Start Free

- **100 Free Live Checks:** https://bulkphonevalidator.com/account
- **Instant `$0` Sandbox Key (No Signup):** `npx -y bulkphonevalidator sandbox-key dev@yourcompany.com`
- **Free Browser Tools:** [Cell or Landline Checker](https://bulkphonevalidator.com/cell-or-landline) · [Phone Carrier Lookup](https://bulkphonevalidator.com/phone-carrier-lookup) · [VoIP Number Checker](https://bulkphonevalidator.com/voip-number-checker)
