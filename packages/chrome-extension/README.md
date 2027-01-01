# BulkPhoneValidator — Official Chrome Extension (Manifest V3 · v1.3.0)

Extract, normalize, deduplicate, and validate phone numbers anywhere in Chrome—without leaving your browser tab.

- **Free Zero-Login Local Page Phone Cleaner (`$0` / No Account Required)**:
  - Open the extension and click **Scan & Clean Active Tab (Free · No Login)** to extract `tel:` links and visible phone numbers from the active webpage purely inside your browser.
  - Automatically standardizes to `E.164`, removes duplicates, and filters reserved fictional `555` test numbers & invalid lengths locally at `$0`.
  - One-click **Copy Clean List** or **Download Free CSV** with zero sign-up friction.
- **Upgrade to Live NPAC LRN Carrier, Line Type & VoIP Screening**:
  - Highlight any phone number (or right-click a `tel:` link) -> **"Check Phone — Carrier, Line Type & VoIP"** for an isolated Shadow-DOM card with `E.164`, `Line Type` (`mobile` / `landline` / `voip` / `toll_free`), `Live Carrier & OCN`, `NPAC LRN Ported`, `VoIP Risk (0–100)`, and `SEND_SMS` / `BLOCK_DISPOSABLE` verdict.
  - Shows an **exact pre-execution USD cost quote** before calling the batch API, with **Clean SMS** filtering and enriched CSV export.
- **Zero Repeat-Billing Guardrails**:
  - **30-Day Local E.164 Cache (`$0`)**: Repeat checks on the same phone number within 30 days resolve in `0ms` locally at `$0.00`.
  - **24-Hour `Idempotency-Key` Replay & Zero-Loss Billing**: Blank lines, `4xx/429/5xx` errors, and network retries never deduct credits.
- **Minimal Privacy-First MV3 Permissions**: Uses `contextMenus`, `storage`, `activeTab`, and `scripting` ONLY on explicit user click—**no `<all_urls>` background page tracking**, and `host_permissions` locked strictly to `https://api.bulkphonevalidator.com/*`.

## Quick Start (Unpacked or Chrome Web Store)

1. Open `chrome://extensions` -> enable **Developer mode** -> **Load unpacked** -> select `packages/chrome-extension`.
2. Click the **BulkPhoneValidator** toolbar icon:
   - Use **Scan & Clean Active Tab (Free · No Login)** right away to extract, E.164-normalize, deduplicate, and export clean CSVs locally at `$0`.
   - When you need live carrier, cell vs. landline, or VoIP screening, claim **100 free Live NPAC LRN checks** at [bulkphonevalidator.com/account](https://bulkphonevalidator.com/account?tab=signup&src=chrome_ext_v130) or mint an instant `$0` Sandbox Key inside the popup (`$0.0035`/lookup from a `$10` non-expiring prepaid wallet).
3. Highlight any phone number on a webpage and right-click -> **Check Phone**, or press `Alt+Shift+V`.

## License

MIT © BulkPhoneValidator (`https://bulkphonevalidator.com/`)
