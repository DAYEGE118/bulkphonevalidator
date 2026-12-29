# BulkPhoneValidator Official SDK & MCP Server

Official zero-dependency **Node.js SDK**, **Python SDK**, and **Model Context Protocol (MCP) Server** for [BulkPhoneValidator](https://bulkphonevalidator.com/) — real-time phone validation, carrier OCN identification, cell vs. landline checks, disposable VoIP / TextNow risk scoring (0–100), and 250,000-row async CSV scrubbing.

- **Website & Free Browser Validator:** https://bulkphonevalidator.com/
- **API Reference:** https://bulkphonevalidator.com/api-docs
- **OpenAPI 3.1 Spec:** https://api.bulkphonevalidator.com/openapi.json
- **Official Zapier Integration (Instant Connect):** https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **Glama MCP Directory:** https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator
- **Dedicated Free Lookup Tools:** [Phone Carrier Lookup](https://bulkphonevalidator.com/phone-carrier-lookup) · [Cell or Landline](https://bulkphonevalidator.com/cell-or-landline) · [VoIP Checker](https://bulkphonevalidator.com/voip-number-checker) · [TextNow Lookup](https://bulkphonevalidator.com/textnow-number-lookup)

## Glama MCP Listing

<a href="https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator/badge" alt="BulkPhoneValidator MCP server" />
</a>

Visit the [BulkPhoneValidator MCP listing on Glama](https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator) to:

- Browse the server's exposed tools and check its quality score
- Test the server online before installing using [MCP Inspector](https://glama.ai/mcp/inspector)

## Official Zapier Integration (No-Code)

Connect BulkPhoneValidator to **HubSpot, Google Sheets, Typeform, GoHighLevel, Twilio**, and 7,000+ apps without writing glue code using our verified Zapier app:

- **Accept Official Zapier Invite:** https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **Included Actions:**
  - `Validate Phone Number` (`POST /v1/lookups`) — returns E.164 format, line type (`mobile` / `landline` / `voip`), live LRN carrier & porting status, 0–100 disposable VoIP risk score, and US state TCPA quiet hours.
  - `Validate Phone Numbers in Bulk` (`POST /v1/lookups/batch`) — validates up to 1,000 numbers in one step with automatic deduplication.
  - `Check Account Balance` (`GET /v1/account`) — monitors remaining free checks and prepaid balance.
- **Quick Setup:** Sign in at https://bulkphonevalidator.com/account (includes 100 free checks), copy your `bpv_live_` or `bpv_test_` API key, and connect directly in the Zapier Editor.

## Why BulkPhoneValidator?

- **245+ Countries E.164 Validation** + **364,000+ North American NANPA/CNAC exchanges**, **104,125 vacant exchange blocks**, and **3,066 carrier OCNs**.
- **Disposable VoIP & TextNow Risk Scoring (0–100):** Flags wholesale virtual pools such as TextNow, Sinch/Onvoy, Neutral Tandem, Bandwidth, Peerless, and Iristel.
- **Built-in Hygiene & Billing Clarity:** Invalid numbers, vacant ranges, fake `555-01xx` numbers, and duplicates are detected and flagged automatically. Each submitted non-empty phone record counts as 1 lookup credit (only blank lines, 24-hour `Idempotency-Key` network retries, and `5xx` errors are not billed).
- **100 Free Checks on Signup:** Sign in at https://bulkphonevalidator.com/account to claim 100 free lookups and generate `bpv_live_` / `bpv_test_` Bearer keys.

---

## Repository Structure

```text
.
├── packages/
│   ├── node-sdk/       # Zero-dependency Node.js 18+ SDK (native fetch)
│   ├── python-sdk/     # Zero-dependency Python 3.9+ SDK (stdlib urllib)
│   └── mcp-server/     # Zero-dependency MCP stdio server for Claude / Cursor / Windsurf
└── examples/
    ├── node-basic.mjs
    ├── python_basic.py
    └── test-mcp-stdio.mjs
```

---

## Quickstart: MCP Server (Claude Desktop / Cursor)

Set `BPV_API_KEY` in your MCP client config (never commit live keys to Git):

```json
{
  "mcpServers": {
    "bulkphonevalidator": {
      "command": "node",
      "args": ["/absolute/path/to/bulkphonevalidator/packages/mcp-server/index.js"],
      "env": {
        "BPV_API_KEY": "bpv_test_your_key_here"
      }
    }
  }
}
```

### Exposed MCP Tools

| Tool | Description |
| :--- | :--- |
| `validate_phone` | Validate a single phone number (E.164 format, line type, carrier, porting, VoIP risk, state TCPA). |
| `lookup_carrier` | Identify carrier brand, OCN mapping, cell vs. landline line type, and porting status. |
| `check_voip_textnow` | Score disposable VoIP / TextNow / virtual burner risk (0–100) with wholesale app hints. |
| `get_account_balance` | Inspect remaining free checks, prepaid wallet balance, and RPS limits. |

---

## Quickstart: Node.js SDK

```js
import { BulkPhoneValidatorClient } from './packages/node-sdk/index.js';

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY
});

const result = await client.validatePhone('(415) 858-6273', { defaultCountry: 'US' });
console.log(result);
```

## Quickstart: Python SDK

```python
import os
from packages.python_sdk.bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient(api_key=os.environ["BPV_API_KEY"])
result = client.validate_phone("(415) 858-6273", default_country="US")
print(result)
```

---

## License

MIT — see [LICENSE](./LICENSE). Support: support@bulkphonevalidator.com
