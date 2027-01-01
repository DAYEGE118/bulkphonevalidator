# bulkphonevalidator-mcp (`v1.2.0`)

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-dayege118-bulkphonevalidator-40dbb607/badge.svg)](https://www.tensorblock.co/mcp/servers/github-dayege118-bulkphonevalidator-40dbb607)

Official zero-dependency **Model Context Protocol (MCP `2025-06-18`)** server for **[BulkPhoneValidator](https://bulkphonevalidator.com/)** — real-time E.164 phone validation, 364,000+ NANPA/CNAC prefixes, 3,066 carrier OCNs, Direct Live NPAC LRN carrier porting (`live_npac_lrn`), `0–100` disposable VoIP / TextNow risk scoring, and 1,000-number synchronous batch scrubbing.

- **Website & Free 50-Row Validator:** https://bulkphonevalidator.com/
- **9-Client MCP Setup Hub (Claude, Cursor, Windsurf, VS Code, Gemini CLI, Cline, ChatGPT):** https://bulkphonevalidator.com/mcp-server
- **Zero-Install Streamable HTTP Remote MCP (`2025-06-18`):** `https://api.bulkphonevalidator.com/mcp`
- **MCP Server Card (`/.well-known`):** https://api.bulkphonevalidator.com/.well-known/mcp.json
- **Official MCP Registry ID:** `io.github.DAYEGE118/bulkphonevalidator`
- **Interactive API Docs & Instant Key Minting:** https://bulkphonevalidator.com/api-docs
- **OpenAPI 3.1 Spec:** https://api.bulkphonevalidator.com/openapi.json

## Option A: Zero-Install Cloud Remote MCP (Streamable HTTP `2025-06-18`)

No Node.js or Python installation needed — connect directly to `https://api.bulkphonevalidator.com/mcp`:

### Claude Code CLI
```bash
claude mcp add --transport http bulkphonevalidator https://api.bulkphonevalidator.com/mcp
```

### Cursor (`.cursor/mcp.json`) / Windsurf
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

### VS Code / GitHub Copilot (`.vscode/mcp.json`)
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

## Option B: Local Zero-Dependency Stdio (`npx`)

For **Claude Desktop** (`claude_desktop_config.json`), **Cursor**, **Windsurf**, **Cline**, **Gemini CLI**, or **Antigravity**:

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

> **Zero-Signup Mode:** You can omit `BPV_API_KEY` (or the `Authorization` header)! Simply ask your AI assistant: *"Mint a free BulkPhoneValidator sandbox key for dev@mycompany.com and check if 212-202-4410 is a disposable VoIP number."* The server calls `provision_sandbox_key` and activates the key in-session automatically.

## Exposed MCP Tools (6 · Typed `outputSchema` & `readOnlyHint` Annotations)

| Tool | Read-Only | Description |
| :--- | :---: | :--- |
| `provision_sandbox_key` | `false` | Mint & activate an instant `$0` `bpv_test_` sandbox API key (`1 req/s` sustained, burst `5`, zero signup) in the active MCP session. |
| `validate_phone` | `true` | Validate a single phone number (`e164_format`, `line_type`, `carrier`, `ported`, `0–100 risk_score`, clean city `locality`, `quiet_hours_local`). |
| `validate_phone_batch` | `true` | Validate `1–1,000` phone numbers synchronously with automatic E.164 normalization, duplicate flagging, and a 4-bucket hygiene summary. |
| `lookup_carrier` | `true` | Identify normalized telecom carrier brand, cell vs. landline vs. VoIP line type, clean city locality, and NPAC LRN porting status. |
| `check_voip_textnow` | `true` | Score disposable VoIP / TextNow / Google Voice / Sinch-Onvoy / Bandwidth virtual burner risk (`0–100`). |
| `get_account_balance` | `true` | Check remaining free signup lookups, prepaid USD balance, active key mode, and RPS limits. |

## Pricing & Live NPAC LRN Upgrade

- **Sandbox (`bpv_test_`)**: `$0`, `1 req/s` sustained (burst `5`), 364,000 NANPA/CNAC prefixes + 3,066 carrier OCNs (`lrn_checked: false`).
- **Free Live Account (`bpv_live_`)**: **100 free live NPAC LRN checks** on signup at https://bulkphonevalidator.com/account?tab=signup.
- **Pay-As-You-Go Prepaid Wallet**: `$0.0035/lookup` (`$0.0033` at 250k+, `$0.0031` at 1M+) from a `$10` Stripe prepaid balance that never expires (`30 req/s`). Blank inputs, `4xx/5xx` errors, and 24h `Idempotency-Key` retries cost `$0`.

## License

MIT — Support: support@bulkphonevalidator.com
