# Chrome Extension (MV3) — 1-Click Right-Click & CRM Active-Tab Phone Lookup

Validate phone numbers directly inside **HubSpot, GoHighLevel, Salesforce, Pipedrive, LinkedIn, Gmail, Apollo, or any web directory** without exporting CSVs or leaving your browser tab.

- **Package Source:** [`packages/chrome-extension`](../../packages/chrome-extension) (`Manifest V3` · `v1.3.0`)
- **Gateway Endpoint:** `https://api.bulkphonevalidator.com` (`X-BPV-Client: chrome-extension/1.3.0`)
- **First-Touch Attribution:** `chrome_extension`

---

## 1. Key Capabilities

1. **Free Zero-Login Active-Tab Phone Scanner & Local Cleaner (`$0` / No Account Required)**:
   - Open the extension toolbar popup and click **"Scan & Clean Active Tab (Free · No Login)"** to extract `tel:` links and visible formatted phone numbers (North American NANPA & international `+` E.164) from the active webpage purely inside your browser.
   - Standardizes to `E.164`, deduplicates repeated numbers, drops reserved fictional `555` test numbers & invalid lengths locally at `$0` (zero network requests), and lets you **Copy Clean List** or **Download Free CSV** immediately.
   - When you need live telecom verification on the clean list, click **100 Free Live Checks** (or preview an exact USD cost quote with 30-day `$0` local cache savings if your key is connected).
2. **Right-Click Highlight & `tel:` Link Lookup (`contextMenus` + `activeTab`)**:
   - Highlight any phone number on a webpage (or right-click a `tel:` link) and choose **"Check Phone — Carrier, Line Type & VoIP"**.
   - Without an API key, displays the cleaned `E.164` format (or fictional `555` flag) locally at `$0`; with a key connected, renders an isolated **Shadow-DOM Floating Card** (`#bpv-ext-shadow-host-v1`) showing `E.164`, 10DLC Verdict (`SEND_SMS` · `VOICE_ONLY` · `REVIEW_VOIP` · `BLOCK_DISPOSABLE` · `DROP_INVALID`), `line_type`, `carrier` + `ocn`, `ported` (`Live NPAC LRN`), `risk_score` (`0–100`), and `locality` / `region` / `timezone`.
3. **Toolbar Popup & Keyboard Shortcut (`Alt+Shift+V`)**:
   - Automatically detects highlighted phone text on your active tab and validates on open.
4. **Live Batch Scrubber & Zero Double-Billing Protection**:
   - Displays an **exact pre-execution USD cost quote** (`clean rows`, `30-day $0 local cache hits`, `net API lookups × $0.0035`) before firing `/v1/lookups/batch`, then filters **Clean SMS (`mobile`)** vs. **VoIP / Landline** for 1-click CSV export.
   - **30-Day Local E.164 Cache (`$0`)**: Stored locally in `chrome.storage.local` (up to 2,000 numbers). Re-checking the same number within 30 days resolves in `0ms` at `$0.00`.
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
