# BulkPhoneValidator — Official Chrome Extension (Manifest V3)

Validate phone numbers anywhere in Chrome—inside **HubSpot, GoHighLevel, Salesforce, LinkedIn, Gmail, Apollo, or any web directory**—without exporting CSVs or leaving your tab.

- **Right-Click & Highlight Lookup**: Highlight any phone number (or right-click a `tel:` link) -> **"Check Phone — Carrier, Line Type & VoIP"** to open an isolated Shadow-DOM card with `E.164`, `Line Type` (`mobile` / `landline` / `voip`), `Live Carrier & OCN`, `NPAC LRN Ported`, `VoIP Burner Risk (0–100)`, and `SEND_SMS` / `BLOCK_DISPOSABLE` verdict.
- **Toolbar Popup & Keyboard Shortcut (`Alt+Shift+V`)**: Auto-grabs highlighted text on the active tab and validates immediately.
- **Active-Tab CRM Page Scanner & Batch Scrubber**: Extracts formatted phone numbers & `tel:` links from the current tab, displays an **exact pre-execution USD cost quote** before calling the API, and exports clean `SEND_SMS` mobile numbers to CSV in one click.
- **Zero Repeat-Billing Guardrails**:
  - **30-Day Local E.164 Cache (`$0`)**: Repeat checks on the same phone number within 30 days resolve in `0ms` locally at `$0.00`.
  - **24-Hour `Idempotency-Key` Replay & Zero-Loss Billing**: Blank lines, `4xx/429/5xx` errors, and network retries never deduct credits.
- **Minimal Privacy-First MV3 Permissions**: Uses `contextMenus`, `storage`, `activeTab`, and `scripting` ONLY on explicit user click—**no `<all_urls>` background page tracking**, and `host_permissions` locked strictly to `https://api.bulkphonevalidator.com/*`.

## Quick Start (Unpacked or Chrome Web Store)

1. Open `chrome://extensions` -> enable **Developer mode** -> **Load unpacked** -> select `packages/chrome-extension`.
2. Click the **BulkPhoneValidator** toolbar icon:
   - Enter your work email to mint an **instant `$0` Sandbox Key (`bpv_test_`)** in 10 seconds, OR
   - Claim **100 free Live NPAC LRN checks** at [bulkphonevalidator.com/account](https://bulkphonevalidator.com/account?tab=signup&utm_source=chrome_extension) and paste your `bpv_live_` key (`$0.0035`/lookup from a `$10` non-expiring prepaid wallet).
3. Highlight any phone number on a webpage and right-click -> **Check Phone**, or press `Alt+Shift+V`.

## License

MIT © BulkPhoneValidator (`https://bulkphonevalidator.com/`)
