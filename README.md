# BulkPhoneValidator Official SDK & MCP Server (`v1.2.0`)

Official zero-dependency **Node.js SDK** (`bulkphonevalidator`), **Python SDK**, and **Model Context Protocol (`2025-06-18`) Server** (`bulkphonevalidator-mcp@1.2.0` + zero-install Streamable HTTP Remote MCP) for [BulkPhoneValidator](https://bulkphonevalidator.com/) — real-time E.164 phone validation, carrier OCN identification, cell vs. landline checks, Direct Live NPAC LRN porting (`live_npac_lrn`), disposable VoIP / TextNow risk scoring (0–100), and 250,000-row async CSV scrubbing.

- **Website & Free Browser Validator:** https://bulkphonevalidator.com/
- **9-Client MCP Setup Hub & Remote MCP (`2025-06-18`):** https://bulkphonevalidator.com/mcp-server (`https://api.bulkphonevalidator.com/mcp`)
- **Official MCP Registry (`active`) & Server Card:** `io.github.DAYEGE118/bulkphonevalidator` | https://api.bulkphonevalidator.com/.well-known/mcp.json
- **API Reference & Instant `$0` Key Sandbox:** https://bulkphonevalidator.com/api-docs
- **GoHighLevel 10DLC Webhook Guide:** https://bulkphonevalidator.com/integrations/gohighlevel ([Markdown Doc](./docs/integrations/gohighlevel.md))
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

## Quickstart: Copy-Paste MCP Setup (Cloud Remote HTTP & Local `npx`)

> **Zero-Signup In-Session Minting:** You can omit `BPV_API_KEY` / `Authorization` headers below! Ask your AI agent to call `provision_sandbox_key` with your work email — it mints a `$0` `bpv_test_` key (`1 req/s` sustained, burst `5`) and activates it in the current MCP session immediately.

### 1. Claude Code CLI (Zero-Install Cloud Remote MCP or Local `npx`)

```bash
# Option A (Recommended): Zero-install Streamable HTTP Remote MCP (no Node.js required)
claude mcp add --transport http bulkphonevalidator https://api.bulkphonevalidator.com/mcp

# Option B: Local zero-dependency npx stdio package (SLSA Provenance v1)
claude mcp add bulkphonevalidator -e BPV_API_KEY=bpv_test_or_bpv_live_key_optional -- npx -y bulkphonevalidator-mcp
```

### 2. Claude Desktop (`claude_desktop_config.json`)

macOS: `~/Library/Application Support/Claude/claude_desktop_config.json` · Windows: `%APPDATA%\Claude\claude_desktop_config.json`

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

### 3. Cursor (`.cursor/mcp.json`) & Windsurf (`~/.codeium/windsurf/mcp_config.json`)

```json
{
  "mcpServers": {
    "bulkphonevalidator": {
      "url": "https://api.bulkphonevalidator.com/mcp",
      "headers": {
        "Authorization": "Bearer bpv_test_or_bpv_live_key_optional"
      }
    }
  }
}
```

*(Prefer local stdio? Use the same `"command": "npx", "args": ["-y", "bulkphonevalidator-mcp"]` snippet shown under Claude Desktop.)*

### 4. VS Code / GitHub Copilot Agent Mode (`.vscode/mcp.json`)

```json
{
  "servers": {
    "bulkphonevalidator": {
      "type": "http",
      "url": "https://api.bulkphonevalidator.com/mcp",
      "headers": {
        "Authorization": "Bearer bpv_test_or_bpv_live_key_optional"
      }
    }
  }
}
```

### Exposed MCP Tools (6 · Protocol `2025-06-18` with `outputSchema` & `readOnlyHint`)

| Tool | Read-Only | Description |
| :--- | :---: | :--- |
| `provision_sandbox_key` | `false` | Mint & activate an instant `$0` `bpv_test_` sandbox API key (`1 req/s` sustained, burst `5`, zero signup) in-session. |
| `validate_phone` | `true` | Validate a single phone number (E.164 format, line type, carrier, porting, VoIP risk, clean city locality, state TCPA). |
| `validate_phone_batch` | `true` | Validate `1–1,000` phone numbers synchronously with automatic E.164 normalization and duplicate flagging. |
| `lookup_carrier` | `true` | Identify carrier brand, OCN mapping, cell vs. landline vs. VoIP line type, clean city locality, and porting status. |
| `check_voip_textnow` | `true` | Score disposable VoIP / TextNow / virtual burner risk (0–100) with wholesale app hints. |
| `get_account_balance` | `true` | Inspect remaining free checks, prepaid wallet balance, and RPS limits. |

Full 9-client configuration guide (including Gemini CLI, Cline, Antigravity, and ChatGPT Custom GPT OpenAPI Actions): [`docs/integrations/mcp.md`](./docs/integrations/mcp.md) & https://bulkphonevalidator.com/mcp-server.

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

## Official Zapier, n8n & GoHighLevel Integrations

- **GoHighLevel 10DLC Webhook Guide:** https://bulkphonevalidator.com/integrations/gohighlevel ([`docs/integrations/gohighlevel.md`](./docs/integrations/gohighlevel.md))
- **Zapier:** https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **n8n Community / Verified Node:** Install `n8n-nodes-bulkphonevalidator` in n8n Community Nodes (`usableAsTool: true` for n8n AI Agents).

## Why BulkPhoneValidator?

- **245+ Countries E.164 Validation** + **364,000+ North American NANPA/CNAC exchanges**, **104,125 vacant exchange blocks**, and **3,066 carrier OCNs**.
- **Disposable VoIP & TextNow Risk Scoring (0–100):** Flags wholesale virtual pools such as TextNow, Sinch/Onvoy, Neutral Tandem, Bandwidth, Peerless, and Iristel.
- **Built-in Hygiene & Billing Clarity:** Invalid numbers, vacant ranges, fake `555-01xx` numbers, and duplicates are detected and flagged automatically. Each submitted non-empty phone record (`200 OK`) counts as 1 lookup credit (`$0.0035/lookup`, `$0.0033` at 250k+, `$0.0031` at 1M+; blank lines, `4xx/5xx` errors, and 24-hour `Idempotency-Key` network retries cost `$0`).
- **100 Free Checks on Signup:** Sign in at https://bulkphonevalidator.com/account to claim 100 free lookups and generate `bpv_live_` / `bpv_test_` Bearer keys.

## License

MIT — see [LICENSE](./LICENSE). Support: support@bulkphonevalidator.com
