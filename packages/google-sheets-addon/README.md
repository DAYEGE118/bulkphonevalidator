# BulkPhoneValidator Google Sheets Sidebar & `=BPV_*` Formula Add-on (`v1.2.0`)

Official zero-dependency Google Sheets phone hygiene sidebar and cached custom formula package for **[BulkPhoneValidator](https://bulkphonevalidator.com/integrations/google-sheets)** (`https://api.bulkphonevalidator.com/v1`).

## Key Capabilities

1. **Interactive `300px` Google Sheets Sidebar (`Sidebar.html` + `Code.gs`)**:
   - **Smart Phone Column Auto-Sniffer**: Automatically detects phone columns (`Phone`, `Mobile`, `Cell`, `WhatsApp`, etc.) while skipping previously generated `BPV_*` columns.
   - **10-Second `$0` Sandbox Key Minting**: Mint and auto-link a `$0` `bpv_test_` key (`1 req/s`) right inside the sidebar—or paste a `bpv_live_` key stored securely in `PropertiesService` (never visible to sheet collaborators viewing cell formulas).
   - **Exact Pre-Run USD Cost Quote (`$0` Dry-Run)**: Locally counts non-empty phone rows, blank cells skipped at `$0`, and duplicate rows, then fetches live `free_checks_remaining` and `wallet_balance_usd` (`$0.0035`/row; `$0.0033` at 250k+; `$0.0031` at 1M+) before executing a single lookup.
   - **Non-Destructive 7-Column Output & `[Clean Mobiles]` Tab Export**: Appends `BPV_Clean_E164`, `BPV_Line_Type`, `BPV_Live_Carrier`, `BPV_Ported`, `BPV_VoIP_Risk_0_100`, `BPV_TCPA_Quiet_Hours`, and `BPV_SMS_Action` without overwriting existing CRM columns, plus optional 1-click export of deduplicated `SEND_SMS` mobile rows to a clean tab.
   - **6-Minute Execution Checkpoint + 24-Hour `Idempotency-Key`**: Automatically checkpoints before Google's 6-minute Apps Script ceiling and attaches SHA-256 `Idempotency-Key` headers so interrupted runs resume at `$0` duplicate cost.

2. **6 Cached Custom Formulas (`=BPV_*`) + Spill-Safe `$0` Freeze**:
   - `=BPV_VALIDATE(A2, "US")` (or array range `=BPV_VALIDATE(A2:A26, "US")`) → 5-column spill `[E.164, Line_Type, Live_Carrier, VoIP_Risk, SMS_Action]`
   - `=BPV_LINE_TYPE(A2, "US")` → `"mobile"` | `"voip"` | `"landline"` | `"toll_free"` | `"invalid"`
   - `=BPV_CARRIER(A2, "US")` → `"AT&T Mobility"` (`live_npac_lrn` & `3,066` OCNs)
   - `=BPV_VOIP_RISK(A2, "US")` → `0–100` disposable VoIP / TextNow burner risk score
   - `=BPV_E164(A2, "US")` → `"+14158586273"`
   - `=BPV_SMS_SAFE(A2, "US")` → `"SEND_SMS"` | `"REVIEW_VOIP"` | `"SUPPRESS_SMS"` | `"DROP_INVALID"`
   - **Triple Anti-Recalculation Double-Charge Shield**:
     1. Shared 6-hour `CacheService.getDocumentCache()` (calling `=BPV_LINE_TYPE(A2)` and `=BPV_VOIP_RISK(A2)` on the same row fires **1** lookup total).
     2. 24-hour deterministic `Idempotency-Key` (`gsf-...` / `gsfb-...`) + 30-day gateway cache.
     3. **1-Click `Freeze All =BPV_* Formulas ($0 Lock)`** converts all `=BPV_*` cells (including 5-column spills) into static values while leaving `=SUM`, `=VLOOKUP`, and other formulas untouched.

## Quick Installation (2 Ways)

### Option A: 60-Second Copy-Paste in Any Google Sheet (Zero Setup)
1. Open your Google Sheet → click **Extensions → Apps Script**.
2. Replace `Code.gs` with [`Code.gs`](./Code.gs) (optional: click **`+ → HTML`**, name it `Sidebar`, and paste [`Sidebar.html`](./Sidebar.html) for the full styled card UI; `Code.gs` also includes a built-in single-file fallback sidebar!).
3. Save (`Ctrl+S`), refresh your Google Sheet, and click **BulkPhoneValidator → Open Phone Scrubber Sidebar**.

### Option B: Push via `@google/clasp` (With Strict `@OnlyCurrentDoc` Manifest)
```bash
npm install -g @google/clasp
clasp login
clasp create --type sheets --title "BulkPhoneValidator Scrubber"
clasp push
```

## Least-Privilege OAuth Scopes (`appsscript.json`)
- `https://www.googleapis.com/auth/spreadsheets.currentonly` (`@OnlyCurrentDoc` — accesses ONLY the active spreadsheet, never Google Drive)
- `https://www.googleapis.com/auth/script.container.ui` (renders the right-hand sidebar)
- `https://www.googleapis.com/auth/script.external_request` (strictly whitelisted via `urlFetchWhitelist` to `https://api.bulkphonevalidator.com/`)
