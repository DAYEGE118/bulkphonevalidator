# BulkPhoneValidator Official MCP Server & ChatGPT OpenAPI Action Guide

Connect live phone validation, **364,000+ NANPA/CNAC prefixes**, **3,066 carrier OCNs**, **Direct Live NPAC LRN carrier porting** (`live_npac_lrn`), global Tier-1 carrier routing (`live_global_carrier`), and **0–100 TextNow / disposable VoIP burner risk scoring** directly into **Claude Desktop, Claude Code, Cursor, Windsurf, VS Code Copilot, Gemini CLI, Cline, Google Antigravity, and ChatGPT Actions**.

- **Interactive 9-Client Web Hub & 10s `$0` Key Minter**: https://bulkphonevalidator.com/mcp-server
- **Zero-Install Cloud Remote MCP (Streamable HTTP `2025-06-18`)**: `https://api.bulkphonevalidator.com/mcp` (`https://api.bulkphonevalidator.com/.well-known/mcp.json`)
- **npm Package (SLSA Provenance v1)**: https://www.npmjs.com/package/bulkphonevalidator-mcp (`v1.2.0`)
- **Official MCP Registry (`active`)**: `io.github.DAYEGE118/bulkphonevalidator` (`https://registry.modelcontextprotocol.io/v0/servers?search=bulkphonevalidator`)
- **OpenAPI 3.1 Schema (ChatGPT / Dify / Relevance AI)**: https://api.bulkphonevalidator.com/openapi.json
- **Claim 100 Free Live NPAC LRN Checks**: https://bulkphonevalidator.com/account?tab=signup

---

## 1. Client Configurations

### Claude Desktop (`claude_desktop_config.json`), Cursor (`.cursor/mcp.json`), Windsurf, Gemini CLI, Antigravity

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

### Claude Code CLI (Zero-Install Remote HTTP or Local `npx`)

```bash
# Option A: Zero-install Streamable HTTP Remote MCP (no Node.js needed)
claude mcp add --transport http bulkphonevalidator https://api.bulkphonevalidator.com/mcp

# Option B: Local zero-dependency npx stdio package
claude mcp add bulkphonevalidator -e BPV_API_KEY=bpv_test_or_bpv_live_key_optional -- npx -y bulkphonevalidator-mcp
```

### VS Code (GitHub Copilot Agent Mode — `.vscode/mcp.json`)

```json
{
  "servers": {
    "bulkphonevalidator": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "bulkphonevalidator-mcp"],
      "env": {
        "BPV_API_KEY": "bpv_test_or_bpv_live_key_optional"
      }
    }
  }
}
```

### ChatGPT Custom GPT / OpenAI Actions
1. Open **Create a GPT → Configure → Create new action → Import from URL**.
2. Paste `https://api.bulkphonevalidator.com/openapi.json`.
3. Select **Authentication → API Key → Bearer** and paste your `bpv_live_` or `bpv_test_` key.

---

## 2. Exposed MCP Tools (6)

| Tool | Arguments | Description |
| :--- | :--- | :--- |
| `provision_sandbox_key` | `email` | Mint & activate an instant `$0` `bpv_test_` sandbox key (`1 req/s`, zero signup) in-session when `BPV_API_KEY` is omitted. |
| `validate_phone` | `phone`, `default_country="US"` | Full 18-field lookup (`e164_format`, `line_type`, `carrier`, `ported`, `is_disposable_voip`, `risk_score`, `quiet_hours_local`). |
| `validate_phone_batch` | `phones[]` (`1–1,000`), `default_country="US"` | Synchronous batch validation with E.164 normalization, `duplicates_flagged`, and 4-bucket hygiene summary. |
| `lookup_carrier` | `phone`, `default_country="US"` | Carrier brand, cell vs. landline vs. VoIP line type, and NPAC LRN porting check. |
| `check_voip_textnow` | `phone`, `default_country="US"` | 0–100 disposable VoIP / TextNow / virtual burner risk check (`voip_app_hint`). |
| `get_account_balance` | *(none)* | Remaining free checks, prepaid USD wallet balance, active key mode, and RPS limit. |

---

## 3. Billing & Retry Safety

- **Only `200 OK` lookups count** (`$0.0035`/lookup up to 249,999; `$0.0033` at 250k+; `$0.0031` at 1M+; **100 free live checks** on signup; `$10+` Stripe prepaid balance never expires, `$0` monthly fee).
- **Zero-error billing**: Blank inputs, `4xx / 5xx` errors, and 24-hour `Idempotency-Key` retries cost **`$0`**.
