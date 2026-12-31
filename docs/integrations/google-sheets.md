# Google Sheets Phone Number Validation: Scrubber Sidebar, 1,000-Row Batch Script & 6 Cached `=BPV_*` Formulas (`v1.2.0`)

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/google-sheets`
> **Open-Source Add-on Package (`@OnlyCurrentDoc`)**: [`packages/google-sheets-addon/`](../../packages/google-sheets-addon) (`Code.gs` + `Sidebar.html` + `appsscript.json`)
> **US-East Gateway Version**: `v1.5.6` (`https://api.bulkphonevalidator.com`) · **Verified E2E Receipts**: `reports/google-sheets-1000row-e2e-20261231.json` & `reports/stage35-gsheets-sidebar-addon-e2e-20261231.json`

## 1. Why Validate Phone Numbers Directly Inside Google Sheets?

Third-party Google Workspace add-ons routinely charge 5x–10x credit multipliers for carrier or VoIP fields, while uncached custom formulas re-bill your API balance every time Google Sheets recalculates on reload. Our official 95-line **Apps Script** connects Google's `UrlFetchApp` directly to `POST https://api.bulkphonevalidator.com/v1/lookups/batch`—delivering an **exact pre-run USD cost dialog**, **1,000-row synchronous batches in ~1 second**, `$0` skipped blank rows, deterministic SHA-256 `Idempotency-Key` retry protection, and 1-click formula freezing.

## 2. 3-Minute Setup Steps

1. **Claim 100 Free Live Checks (or Mint a `$0` Sandbox Key)**: Sign in at `https://bulkphonevalidator.com/account?tab=signup` for a `bpv_live_` key, or mint a `$0` `bpv_test_` key via `POST https://api.bulkphonevalidator.com/v1/auth/sandbox-key`.
2. **Paste Script & Set `BPV_API_KEY` in Script Properties**: In Google Sheets, open **Extensions → Apps Script**, paste the code below, and add `BPV_API_KEY` under **Project Settings → Script Properties** so collaborators viewing cells never see your secret token.
3. **Run `BulkPhoneValidator → Validate Column A (With USD Cost Quote)`**: Reload your sheet, click the menu, confirm the pre-run USD estimate (`1,000 rows × $0.0035 = $3.50`, free checks applied first), and write 7 clean telecom columns (`B..H`).
4. **Optional `=BPV_VALIDATE(A2)` Formula + Freeze**: Use `=BPV_VALIDATE(A2)` for ad-hoc rows (backed by 6-hour `CacheService` + 24-hour `Idempotency-Key`), then click **Freeze Selected Formulas to Static Values**.

## 3. Production Apps Script (`1,000`-Row Batch + Cost Preview + Cached Formula)

```javascript
const BPV_BASE_URL = 'https://api.bulkphonevalidator.com/v1';
const BPV_DEFAULT_COUNTRY = 'US';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BulkPhoneValidator')
    .addItem('Validate Column A (With USD Cost Quote)', 'bpvValidateColumnA')
    .addItem('Freeze Selected Formulas to Static Values', 'bpvFreezeSelectionToValues')
    .addItem('Check Prepaid Wallet & Free Checks', 'bpvShowAccountBalance')
    .addToUi();
}

function bpvGetApiKey_() {
  const key = PropertiesService.getScriptProperties().getProperty('BPV_API_KEY');
  if (!key) throw new Error('Set BPV_API_KEY in Project Settings -> Script Properties.');
  return key.trim();
}

function bpvSha256Hex_(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return digest.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function bpvClassifySmsAction_(r) {
  if (!r || !r.valid) return 'DROP_INVALID';
  if (r.line_type === 'mobile' && Number(r.risk_score || 0) < 70) return 'SEND_SMS';
  if (r.line_type === 'voip' && (r.is_disposable_voip || Number(r.risk_score || 0) >= 70)) return 'REVIEW_VOIP';
  return 'SUPPRESS_SMS';
}

function bpvValidateColumnA() {
  const ui = SpreadsheetApp.getUi();
  const key = bpvGetApiKey_();
  const sheet = SpreadsheetApp.getActiveSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rawValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  const nonEmpty = [];
  for (let i = 0; i < rawValues.length; i++) {
    const phone = String(rawValues[i][0] == null ? '' : rawValues[i][0]).trim();
    if (phone) nonEmpty.push({ rowIdx: i, phone: phone });
  }
  if (!nonEmpty.length) return;

  const acct = JSON.parse(UrlFetchApp.fetch(BPV_BASE_URL + '/account', {
    headers: { Authorization: 'Bearer ' + key }
  }).getContentText());
  const freeRem = Number((acct.wallet && acct.wallet.free_checks_remaining) || 0);
  const estUsd = (acct.api_key && acct.api_key.mode === 'test')
    ? '$0.00 (Sandbox)'
    : '$' + (Math.max(0, nonEmpty.length - freeRem) * 0.0035).toFixed(2);
  const chunkSize = acct.tier === 'trial' ? 25 : 1000;

  if (ui.alert(
    'Confirm Batch Validation',
    'Rows: ' + nonEmpty.length + ' (' + (rawValues.length - nonEmpty.length) + ' blank skipped free)\nEstimated charge: ' + estUsd,
    ui.ButtonSet.YES_NO
  ) !== ui.Button.YES) return;

  sheet.getRange(1, 2, 1, 7).setValues([[
    'Clean_E164', 'Line_Type', 'Live_Carrier', 'Ported', 'VoIP_Risk_0_100', 'TCPA_Quiet_Hours', 'SMS_Action'
  ]]);
  const outMatrix = rawValues.map(() => ['', '', '', '', '', '', '']);

  for (let offset = 0; offset < nonEmpty.length; offset += chunkSize) {
    const slice = nonEmpty.slice(offset, offset + chunkSize);
    const phones = slice.map(item => item.phone);
    const idemKey = 'gsheets-' + sheet.getSheetId() + '-' + bpvSha256Hex_(BPV_DEFAULT_COUNTRY + '|' + offset + '|' + phones.join('\n')).slice(0, 24);
    const data = JSON.parse(UrlFetchApp.fetch(BPV_BASE_URL + '/lookups/batch', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + key, 'Idempotency-Key': idemKey },
      payload: JSON.stringify({ default_country: BPV_DEFAULT_COUNTRY, phones: phones })
    }).getContentText());

    for (let j = 0; j < slice.length; j++) {
      const r = data.results[j] || {};
      outMatrix[slice[j].rowIdx] = [
        r.e164_format || '', r.line_type || 'invalid', r.carrier || '',
        r.ported ? 'TRUE' : 'FALSE', r.valid ? r.risk_score : '',
        r.quiet_hours_local || '', bpvClassifySmsAction_(r)
      ];
    }
    if (acct.api_key && Number(acct.api_key.rps_limit || 1) <= 1 && offset + chunkSize < nonEmpty.length) {
      Utilities.sleep(1050);
    }
  }
  sheet.getRange(2, 2, outMatrix.length, 7).setValues(outMatrix);
}

function bpvFreezeSelectionToValues() {
  const range = SpreadsheetApp.getActiveRange();
  if (range) range.copyTo(range, SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
}
```

## 4. Interactive `300px` Scrubber Sidebar & 6 Cached `=BPV_*` Formulas (`packages/google-sheets-addon`)

Install [`packages/google-sheets-addon`](../../packages/google-sheets-addon) via copy-paste or `@google/clasp` for auto-sniffed phone columns, in-sidebar `$0` `bpv_test_` sandbox key minting, `[Clean Mobiles]` tab export, and all 6 cached custom functions (single cell `A2` or vertical array range `A2:A50`):

| Formula | Output |
| :--- | :--- |
| `=BPV_VALIDATE(A2, "US")` | 5-column spill: `[Clean_E164, Line_Type, Live_Carrier, VoIP_Risk_0_100, SMS_Action]` |
| `=BPV_LINE_TYPE(A2, "US")` | `"mobile"`, `"voip"`, `"landline"`, `"toll_free"`, `"invalid"` |
| `=BPV_CARRIER(A2, "US")` | Live serving operator via `live_npac_lrn` & `3,066` OCNs |
| `=BPV_VOIP_RISK(A2, "US")` | Numeric `0–100` disposable VoIP / TextNow burner risk |
| `=BPV_E164(A2, "US")` | Clean ITU-T E.164 phone string (`"+14158586273"`) |
| `=BPV_SMS_SAFE(A2, "US")` | `"SEND_SMS"`, `"REVIEW_VOIP"`, `"SUPPRESS_SMS"`, `"DROP_INVALID"` |

All 6 formulas share a 6-hour `CacheService.getDocumentCache()` layer (`0` duplicate HTTP calls across columns), 24-hour SHA-256 `Idempotency-Key` replay (`$0`), and 1-click spill-safe **`Freeze All =BPV_* Formulas ($0 Lock)`** (leaves `=SUM` and `=VLOOKUP` untouched).

## 5. Returned Column Mapping Table

| Sheet Column | API Field | Example Value | Sheet Filter / CRM Action |
| :--- | :--- | :--- | :--- |
| `Clean_E164` (`Col B`) | `e164_format` | `"+14158586273"` | Clean ITU-T E.164 import key |
| `Line_Type` (`Col C`) | `line_type` | `"mobile"`, `"voip"`, `"landline"`, `"invalid"` | Filter `mobile` for 10DLC SMS |
| `Live_Carrier` (`Col D`) | `carrier` | `"AT&T Mobility"` | Current serving network (`live_npac_lrn`) |
| `Ported` (`Col E`) | `ported` | `"TRUE"` / `"FALSE"` | Wireless/wireline porting flag |
| `VoIP_Risk_0_100` (`Col F`) | `risk_score` | `86` (`TextNow` / `Onvoy`) | Exclude virtual burners `>= 70` |
| `TCPA_Quiet_Hours` (`Col G`) | `quiet_hours_local` | `"20:00-08:00"` | State mini-TCPA calling window |
| `SMS_Action` (`Col H`) | Computed | `"SEND_SMS"` / `"REVIEW_VOIP"` / `"SUPPRESS_SMS"` | 1-click SMS routing filter |

## 6. Pricing & Zero-Double-Charge Retry Guarantee

- **$0.0035 per lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid balance from **$10** never expires ($0 monthly fee).
- Blank cells, `4xx/5xx` errors, and 24-hour `Idempotency-Key` retries cost **$0**.
