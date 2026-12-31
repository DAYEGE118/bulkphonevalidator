# BulkPhoneValidator Official SDK & MCP Server

Official zero-dependency **Node.js SDK** (`bulkphonevalidator`), **Python SDK**, and **Model Context Protocol (MCP) Server** (`bulkphonevalidator-mcp`) for [BulkPhoneValidator](https://bulkphonevalidator.com/) — real-time phone validation, carrier OCN identification, cell vs. landline checks, disposable VoIP / TextNow risk scoring (0–100), and 250,000-row async CSV scrubbing.

- **Website & Free Browser Validator:** https://bulkphonevalidator.com/
- **9-Client MCP Setup Hub & Remote MCP (`2025-06-18`):** https://bulkphonevalidator.com/mcp-server (`https://api.bulkphonevalidator.com/mcp`)
- **API Reference & Instant `$0` Key Sandbox:** https://bulkphonevalidator.com/api-docs
- **GoHighLevel 10DLC Webhook Guide:** https://bulkphonevalidator.com/integrations/gohighlevel
- **US-East Agent Discovery & `/llms.txt`:** https://api.bulkphonevalidator.com/ | https://api.bulkphonevalidator.com/llms.txt
- **OpenAPI 3.1 Spec:** https://api.bulkphonevalidator.com/openapi.json
- **Official Zapier Integration (Instant Connect):** https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **Official n8n Node (`npmjs`):** https://www.npmjs.com/package/n8n-nodes-bulkphonevalidator
- **Glama MCP Directory:** https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator
- **Dedicated Free Lookup Tools:** [Phone Carrier Lookup](https://bulkphonevalidator.com/phone-carrier-lookup) · [Cell or Landline](https://bulkphonevalidator.com/cell-or-landline) · [VoIP Checker](https://bulkphonevalidator.com/voip-number-checker) · [TextNow Lookup](https://bulkphonevalidator.com/textnow-number-lookup)

## Glama MCP Listing

<a href="https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator/badge" alt="BulkPhoneValidator MCP server" />
</a>

Visit the [BulkPhoneValidator MCP listing on Glama](https://glama.ai/mcp/servers/DAYEGE118/bulkphonevalidator) to browse exposed tools or test online with [MCP Inspector](https://glama.ai/mcp/inspector).

---

## Quickstart: One-Line MCP Server (`npx`)

Run directly in **Claude Desktop**, **Claude Code**, **Cursor**, **Windsurf**, or **Antigravity** without cloning this repo:

```json
{
  "mcpServers": {
    "bulkphonevalidator": {
      "command": "npx",
      "args": ["-y", "bulkphonevalidator-mcp"],
      "env": {
        "BPV_API_KEY": "bpv_test_or_bpv_live_key_optional"
      }
    }
  }
}
```

> **Zero-Signup In-Session Minting:** If `BPV_API_KEY` is omitted, ask your AI agent to call `provision_sandbox_key` with your work email — it mints a `$0` `bpv_test_` key and activates it in the current MCP session immediately.

### Exposed MCP Tools (6)

| Tool | Description |
| :--- | :--- |
| `provision_sandbox_key` | Mint & activate an instant `$0` `bpv_test_` sandbox API key (`1 req/s`, zero signup) in-session. |
| `validate_phone` | Validate a single phone number (E.164 format, line type, carrier, porting, VoIP risk, state TCPA). |
| `validate_phone_batch` | Validate `1–1,000` phone numbers synchronously with automatic E.164 normalization and duplicate flagging. |
| `lookup_carrier` | Identify carrier brand, OCN mapping, cell vs. landline line type, and porting status. |
| `check_voip_textnow` | Score disposable VoIP / TextNow / virtual burner risk (0–100) with wholesale app hints. |
| `get_account_balance` | Inspect remaining free checks, prepaid wallet balance, and RPS limits. |

---

## Quickstart: Node.js SDK

```bash
npm install bulkphonevalidator
```

```js
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY
});

const result = await client.validatePhone('(415) 858-6273', { defaultCountry: 'US' });
console.log(result, client.lastRateMeta);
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

## Official Zapier & n8n Integrations (No-Code)

- **Zapier:** https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **n8n Community / Verified Node:** Install `n8n-nodes-bulkphonevalidator` in n8n Community Nodes (`usableAsTool: true` for n8n AI Agents).

## Why BulkPhoneValidator?

- **245+ Countries E.164 Validation** + **364,000+ North American NANPA/CNAC exchanges**, **104,125 vacant exchange blocks**, and **3,066 carrier OCNs**.
- **Disposable VoIP & TextNow Risk Scoring (0–100):** Flags wholesale virtual pools such as TextNow, Sinch/Onvoy, Neutral Tandem, Bandwidth, Peerless, and Iristel.
- **Built-in Hygiene & Billing Clarity:** Invalid numbers, vacant ranges, fake `555-01xx` numbers, and duplicates are detected and flagged automatically. Each submitted non-empty phone record counts as 1 lookup credit (`$0.0035/lookup`, `$0.0033` at 250k+, `$0.0031` at 1M+; only blank lines, 24-hour `Idempotency-Key` network retries, and `5xx` errors are not billed).
- **100 Free Checks on Signup:** Sign in at https://bulkphonevalidator.com/account to claim 100 free lookups and generate `bpv_live_` / `bpv_test_` Bearer keys.

## License

MIT — see [LICENSE](./LICENSE). Support: support@bulkphonevalidator.com
