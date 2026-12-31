# BulkPhoneValidator — Official Microsoft Excel Add-in (`v1.2.0`)

Official zero-dependency **Microsoft Excel Taskpane Scrubber & `=BPV.*` Custom Functions Add-in** (`SharedRuntime` `v1.2.0`) for **[BulkPhoneValidator](https://bulkphonevalidator.com/api-docs)** (`https://api.bulkphonevalidator.com`). Works across **Excel on Windows, Excel on Mac, and Excel on the Web (`excel.office.com`)**.

## Key Capabilities

1. **Interactive `320px` Excel Taskpane Scrubber (`taskpane.html` + `taskpane.js`)**:
   - **Smart Phone Column Auto-Sniffer**: Automatically detects phone columns (`Phone`, `Mobile`, `Cell`, `WhatsApp`, `Telephone`) on the active worksheet while skipping existing `BPV_*` columns.
   - **10-Second `$0` Sandbox Key Minting**: Mint and auto-link a `$0` `bpv_test_` sandbox key (`1 req/s`) right inside Excel—or paste a `bpv_live_` key stored locally in `OfficeRuntime` / `localStorage` (never exposed inside cell formulas).
   - **Exact Pre-Run USD Cost Quote (`$0` Dry-Run)**: Counts non-empty rows, blank cells skipped at `$0`, numbers already in the **30-day `$0` local E.164 cache**, duplicate numbers, and net API lookups before making a single request.
   - **Non-Destructive 7-Column Output + Conditional Highlighting + `Clean_Mobiles` Worksheet Export**: Appends `BPV_Clean_E164`, `BPV_Line_Type`, `BPV_Live_Carrier`, `BPV_Ported`, `BPV_VoIP_Risk_0_100`, `BPV_TCPA_Quiet_Hours`, and `BPV_SMS_Action` in a single matrix write, color-codes verdicts, and optionally exports deduplicated `SEND_SMS` mobile leads with 100% of original CRM columns to a dedicated `Clean_Mobiles` sheet.

2. **6 Cached Excel Custom Formulas (`=BPV.*`) + `$0` Freeze Lock**:
   - `=BPV.VALIDATE(A2, "US")` → 5-column dynamic array spill `[E.164, Line_Type, Live_Carrier, VoIP_Risk, SMS_Action]`
   - `=BPV.LINETYPE(A2, "US")` → `"mobile"` | `"landline"` | `"voip"` | `"toll_free"` | `"invalid"`
   - `=BPV.CARRIER(A2, "US")` → `"AT&T Mobility"` (`364,000+` NANPA/CNAC blocks, `3,066` OCNs & live NPAC LRN)
   - `=BPV.VOIPRISK(A2, "US")` → `0–100` disposable VoIP / TextNow burner risk score
   - `=BPV.E164(A2, "US")` → `"+14158586273"`
   - `=BPV.SMSSAFE(A2, "US")` → `"SEND_SMS"` | `"VOICE_ONLY"` | `"REVIEW_VOIP"` | `"BLOCK_DISPOSABLE"` | `"DROP_INVALID"`
   - **Triple Anti-Recalculation Double-Charge Shield**:
     1. **45ms Micro-Batch Coalescer**: Dragging `=BPV.CARRIER(A2:A200)` and `=BPV.VOIPRISK(A2:A200)` coalesces all concurrent cell evaluations into **1** `/v1/lookups/batch` call.
     2. **30-Day Local E.164 Cache (`$0`) + 24-Hour `Idempotency-Key`**: Reopening `.xlsx` files or pressing `F9` resolves locally in `0ms` at `$0.00`.
     3. **1-Click `Freeze All =BPV.* Formulas ($0 Lock)`**: Converts only `=BPV.*` formulas (including 5-column dynamic spills) into static values while preserving `=SUM`, `=XLOOKUP`, and other Excel formulas.

## Quick Sideload in Excel (60 Seconds · Zero Local Server Required)

All runtime endpoints in [`manifest.xml`](./manifest.xml) are served live over TLS 1.3 from `https://api.bulkphonevalidator.com/excel-addin/`:

- **Excel on the Web (`excel.office.com`)**: Open any workbook → **Home → Add-ins → More Add-ins → My Add-ins → Upload My Add-in** → upload [`manifest.xml`](./manifest.xml).
- **Excel Desktop (Windows / Mac)**: Place `manifest.xml` in your shared catalog folder (Windows) or `~/Library/Containers/com.microsoft.Excel/Data/Documents/wef` (macOS), then click **Home → Phone Scrubber**.

## License

MIT © BulkPhoneValidator (`https://bulkphonevalidator.com/`)
