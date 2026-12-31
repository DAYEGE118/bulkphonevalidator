# bulkphonevalidator-mcp

Official zero-dependency **Model Context Protocol (MCP)** stdio server for **[BulkPhoneValidator](https://bulkphonevalidator.com/)** — real-time phone validation, 364,000+ NANPA/CNAC prefixes, 3,066 carrier OCNs, live NPAC LRN porting, `0–100` disposable VoIP / TextNow risk scoring, and 1,000-number synchronous batch scrubbing.

- **Website & Free 50-Row Validator:** https://bulkphonevalidator.com/
- **9-Client MCP Setup Hub (Claude, Cursor, Windsurf, VS Code, Gemini CLI, Cline, ChatGPT):** https://bulkphonevalidator.com/mcp-server
- **Zero-Install Streamable HTTP Remote MCP (`2025-06-18`):** `https://api.bulkphonevalidator.com/mcp` (`/.well-known/mcp.json`)
- **Interactive API Docs & Instant Key Minting:** https://bulkphonevalidator.com/api-docs
- **Agent Discovery & `/llms.txt`:** https://api.bulkphonevalidator.com/llms.txt
- **OpenAPI 3.1 Spec:** https://api.bulkphonevalidator.com/openapi.json

## One-Line Quickstart (`npx`)

Add to **Claude Desktop**, **Claude Code**, **Cursor**, **Windsurf**, or **Antigravity** (`mcp_config.json` / `.cursor/mcp.json`):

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

> **Zero-Signup Mode:** You can omit `BPV_API_KEY`! Simply ask your AI assistant: *"Mint a free BulkPhoneValidator sandbox key for dev@mycompany.com and check if 212-202-4410 is a disposable VoIP number."* The server calls `provision_sandbox_key` and activates the key in-session automatically.

## Exposed MCP Tools (6)

| Tool | Description |
| :--- | :--- |
| `provision_sandbox_key` | Mint & activate an instant `$0` `bpv_test_` sandbox API key (`1 req/s`, zero signup) in the active MCP session using a permanent work email. |
| `validate_phone` | Validate a single phone number (`e164_format`, `line_type`, `carrier`, `ported`, `0–100 risk_score`, `strict_state_tcpa`, `quiet_hours_local`). |
| `validate_phone_batch` | Validate `1–1,000` phone numbers synchronously with automatic E.164 normalization, duplicate flagging, and a 4-bucket hygiene summary. |
| `lookup_carrier` | Identify normalized telecom carrier brand, cell vs. landline line type, and NPAC LRN porting status. |
| `check_voip_textnow` | Score disposable VoIP / TextNow / Google Voice / Sinch-Onvoy / Bandwidth virtual burner risk (`0–100`). |
| `get_account_balance` | Check remaining free signup lookups, prepaid USD balance, active key mode, and RPS limits. |

## Pricing & Live NPAC LRN Upgrade

- **Sandbox (`bpv_test_`)**: `$0`, `1 req/s`, 364,000 NANPA/CNAC prefixes + 3,066 carrier OCNs.
- **Free Live Account (`bpv_live_`)**: **100 free live NPAC LRN checks** on signup at https://bulkphonevalidator.com/account?tab=signup.
- **Pay-As-You-Go Prepaid Wallet**: `$0.0035/lookup` (`$0.0033` at 250k+, `$0.0031` at 1M+) from a `$10` Stripe prepaid balance that never expires (`30 req/s`).

## License

MIT — Support: support@bulkphonevalidator.com
