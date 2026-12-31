# Chrome Extension (MV3) — 1-Click Right-Click & CRM Active-Tab Phone Lookup

Validate phone numbers directly inside **HubSpot, GoHighLevel, Salesforce, Pipedrive, LinkedIn, Gmail, Apollo, or any web directory** without exporting CSVs or leaving your browser tab.

- **Package Source:** [`packages/chrome-extension`](../../packages/chrome-extension) (`Manifest V3` · `v1.2.0`)
- **Gateway Endpoint:** `https://api.bulkphonevalidator.com` (`X-BPV-Client: chrome-extension/1.2.0`)
- **First-Touch Attribution:** `chrome_extension`

---

## 1. Key Capabilities

1. **Right-Click Highlight & `tel:` Link Lookup (`contextMenus` + `activeTab`)**:
   - Highlight any phone number on a webpage (or right-click a `tel:` link) and choose **"Check Phone — Carrier, Line Type & VoIP"**.
   - Renders an isolated **Shadow-DOM Floating Card** (`#bpv-ext-shadow-host-v1`) with zero host-page CSS collision, displaying:
     - `E.164` & National Format + 1-click Copy E.164 / Copy JSON
     - 10DLC Verdict (`SEND_SMS` · `VOICE_ONLY` · `REVIEW_VOIP` · `BLOCK_DISPOSABLE` · `DROP_INVALID`)
     - `line_type` (`mobile` / `landline` / `voip` / `toll_free`), `carrier` + `ocn`, `ported` (`Live NPAC LRN`), `risk_score` (`0–100`), `locality` / `region` / `timezone`
2. **Toolbar Popup & Keyboard Shortcut (`Alt+Shift+V`)**:
   - Automatically detects highlighted phone text on your active tab and validates on open.
3. **Active-Tab CRM Page Scanner & Batch Scrubber**:
   - Click **"Scan Active Tab for Phone Numbers"** to extract visible formatted phone numbers & `tel:` links from your current CRM table while ignoring ISO dates, deal IDs, and currency amounts.
   - Displays an **exact pre-execution USD cost quote** (`total rows`, `30-day $0 local cache hits`, `net API lookups × $0.0035`) before firing `/v1/lookups/batch`.
   - Filter by **Clean SMS (`mobile`)** or **VoIP / Landline**, and export a clean `.csv` in 1 click.
4. **Zero Double-Billing Protection**:
   - **30-Day Local E.164 Cache (`$0`)**: Stored locally in `chrome.storage.local` (up to 2,000 numbers). Re-checking the same number across CRM tabs within 30 days resolves in `0ms` at `$0.00`.
   - **24-Hour `Idempotency-Key` Replay & Zero-Loss Billing**: Blank lines, `4xx/429/5xx` errors, and transient retries cost `$0`.

---

## 2. Narrow Privacy-First MV3 Permissions

Unlike legacy scraper extensions that request `<all_urls>` background access to every website you visit, BulkPhoneValidator uses Chrome's recommended **on-demand `activeTab` model**:

- `contextMenus`: Adds the right-click lookup menu item on text selection and `tel:` links.
- `activeTab` + `scripting`: Executes strictly on explicit user gesture (clicking the right-click menu, toolbar icon, or `Alt+Shift+V`). Zero background content scripts.
- `storage`: Saves your API key and 30-day `$0` local E.164 lookup cache in `chrome.storage.local`.
- `host_permissions`: Restricted exclusively to `https://api.bulkphonevalidator.com/*`.

---

## 3. Install & Connect in 30 Seconds

1. Install from the Chrome Web Store (or load [`packages/chrome-extension`](../../packages/chrome-extension) via `chrome://extensions` -> **Developer mode** -> **Load unpacked**).
2. Click the **BulkPhoneValidator** icon in your Chrome toolbar:
   - **Option A (`$0` Instant Sandbox):** Enter your work email and click **Get `$0` Key** (`bpv_test_...`, 364k+ NANPA/CNAC blocks & 3,066 OCN pre-scan, no credit card).
   - **Option B (Live NPAC LRN Routing):** Sign in at [bulkphonevalidator.com/account](https://bulkphonevalidator.com/account?tab=signup&utm_source=chrome_extension) for **100 free live checks**, then `$0.0035`/lookup from a `$10` non-expiring prepaid balance (optional `<$3.00` Auto-Refill).
