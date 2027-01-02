# BulkPhoneValidator Official SDK, Terminal CSV CLI & MCP Server (`v1.2.0`)

[![BulkPhoneValidator Status](https://dayege118.github.io/bulkphonevalidator-status/badge.svg)](https://dayege118.github.io/bulkphonevalidator-status/)

Official zero-dependency **1-Line Terminal CSV Scrubber CLI** (`npx -y bulkphonevalidator clean`), **Node.js SDK** (`bulkphonevalidator@1.2.0`), **Python SDK**, and **Model Context Protocol (`2025-06-18`) Server** (`bulkphonevalidator-mcp@1.2.0` + zero-install Streamable HTTP Remote MCP) for [BulkPhoneValidator](https://bulkphonevalidator.com/) — real-time E.164 phone validation, carrier OCN identification, cell vs. landline checks, Direct Live NPAC LRN porting (`live_npac_lrn`), disposable VoIP / TextNow risk scoring (0–100), and 250,000-row async CSV scrubbing.

- **Website & Free Browser Validator:** https://bulkphonevalidator.com/
- **Live Status Page & 90-Day Uptime Monitor:** https://dayege118.github.io/bulkphonevalidator-status/ ([JSON Feed](https://dayege118.github.io/bulkphonevalidator-status/status.json) · [Report Carrier / VoIP Misclassification](https://github.com/DAYEGE118/bulkphonevalidator/issues/new?template=carrier-misclassification.yml))
- **Open 500-Number North America Benchmark (`libphonenumber` vs. Live NPAC LRN):** [`benchmarks/na-500-lrn-vs-libphonenumber`](./benchmarks/na-500-lrn-vs-libphonenumber) (`51.22%` ported/pooled · `25.61%` line-type flips · `62.4 ms` p50 · redacted CSV + `$0` offline verifier · [Full Analysis](https://bulkphonevalidator.com/blog/libphonenumber-vs-live-lrn-benchmark))
- **Migrating from Unmaintained Phone Lookup / OSINT CLIs (Compliant Telecom Metadata Only):** https://bulkphonevalidator.com/blog/phoneinfoga-alternative (live NPAC LRN carrier, cell/landline & VoIP risk via browser, `npx`, `pip`, or REST API — zero people search or social scraping)
- **1-Line Terminal CSV Scrubber CLI (`SLSA Provenance v1`):** `npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only` ([CLI Guide](./docs/integrations/cli.md))
- **Docker CLI Container (`Docker Hub` & `GHCR`):** `docker run --rm bulkphonevalidator/bulkphonevalidator --help` ([Docker Hub](https://hub.docker.com/r/bulkphonevalidator/bulkphonevalidator)) · mirror: `ghcr.io/dayege118/bulkphonevalidator:latest` (zero-dependency Alpine CLI image)
- **Migration Guides:** [From Twilio Lookup v1/v2](./docs/migrations/from-twilio-lookup.md) · [From `libphonenumber`](./docs/migrations/from-libphonenumber.md) · [From FreeCarrierLookup & NumVerify](./docs/migrations/from-freecarrierlookup-and-numverify.md) · [From Unmaintained PhoneInfoga CLIs](https://bulkphonevalidator.com/blog/phoneinfoga-alternative)
- **Python SDK, Pandas DataFrame Scrubber & CLI (`v1.2.0`):** `pip install bulkphonevalidator` ([Python & Pandas Guide](./docs/integrations/python.md) · [`packages/python-sdk`](./packages/python-sdk))
- **Chrome Extension (MV3 Right-Click & CRM Page Scrubber `v1.2.0`):** Highlight/right-click lookup + active-tab batch scanner + 30-day `$0` local cache ([Chrome Extension Guide](./docs/integrations/chrome-extension.md) · [`packages/chrome-extension`](./packages/chrome-extension))
- **Microsoft Excel Add-in (Shared Runtime Scrubber & 6 `=BPV.*` Formulas `v1.2.0`):** 320px worksheet scrubber + 45ms micro-batch coalescer + 30-day `$0` cache + 1-click `$0` formula freeze lock ([Live Manifest XML](https://api.bulkphonevalidator.com/excel-addin/manifest.xml) · [`packages/excel-addin`](./packages/excel-addin))
- **9-Client MCP Setup Hub & Remote MCP (`2025-06-18`):** https://bulkphonevalidator.com/mcp-server (`https://api.bulkphonevalidator.com/mcp`)
- **AI Agent Skill (`skills.sh` / OpenClaw / Claude Code / Cursor):** `npx skills add DAYEGE118/bulkphonevalidator` ([`skills/bulkphonevalidator/SKILL.md`](./skills/bulkphonevalidator/SKILL.md))
- **Official MCP Registry (`active`) & Server Card:** `io.github.DAYEGE118/bulkphonevalidator` | https://api.bulkphonevalidator.com/.well-known/mcp.json
- **API Reference & Instant `$0` Key Sandbox:** https://bulkphonevalidator.com/api-docs
- **GoHighLevel 10DLC Webhook Guide:** https://bulkphonevalidator.com/integrations/gohighlevel ([Markdown Doc](./docs/integrations/gohighlevel.md))
- **Google Sheets Scrubber Sidebar & 6 `=BPV_*` Formulas (`v1.2.0`):** https://bulkphonevalidator.com/integrations/google-sheets ([Markdown Doc](./docs/integrations/google-sheets.md) · [`packages/google-sheets-addon`](./packages/google-sheets-addon))
- **Official Zapier 3-Action Guide (`App #254422`):** https://bulkphonevalidator.com/integrations/zapier ([Markdown Doc](./docs/integrations/zapier.md))
- **n8n Community Node & AI Agent Tool Guide:** https://bulkphonevalidator.com/integrations/n8n ([Markdown Doc](./docs/integrations/n8n.md))
- **Make.com HTTP & Batch Scenario Guide:** https://bulkphonevalidator.com/integrations/make ([Markdown Doc](./docs/integrations/make.md))
- **HubSpot Operations Hub & Zapier Guide:** https://bulkphonevalidator.com/integrations/hubspot ([Markdown Doc](./docs/integrations/hubspot.md))
- **Clay.com `0-Credit` HTTP API Column Guide:** https://bulkphonevalidator.com/integrations/clay ([Markdown Doc](./docs/integrations/clay.md))
- **ChatGPT Custom GPT Action & OpenAI Responses API Guide:** https://bulkphonevalidator.com/integrations/chatgpt ([Markdown Doc](./docs/integrations/chatgpt.md))
- **GPT-Optimized OpenAPI 3.1 Spec (`Always Allow`):** https://api.bulkphonevalidator.com/openapi-gpt.json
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

## Quickstart: 1-Line Terminal CSV Scrubber CLI (`npx`)

Scrub local `.csv` or `.tsv` lead exports directly in your terminal or CI/CD pipeline without uploading files to any browser UI (full flags & CI guide: [`docs/integrations/cli.md`](./docs/integrations/cli.md)):

```bash
# Keep clean mobile numbers, drop TextNow/VoIP burners, landlines & duplicates
BPV_API_KEY=bpv_live_xxx npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only --drop-duplicates

# Zero-signup $0 sandbox test run (auto-mints & caches a bpv_test_ key)
npx -y bulkphonevalidator clean leads.csv -o clean.csv --sandbox-email dev@yourcompany.com -y

# Offline column check & exact USD cost quote (0 API lookups executed)
npx -y bulkphonevalidator clean leads.csv --dry-run

# Or run via Docker (zero Node.js install required)
docker run --rm -v "$PWD:/work" -e BPV_API_KEY=bpv_live_xxx \
  ghcr.io/dayege118/bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only -y
```

- **Auto-Sniffs Phone Column & Preserves All Columns:** Automatically detects your phone column and appends `bpv_e164`, `bpv_valid`, `bpv_line_type`, `bpv_carrier`, `bpv_ported`, `bpv_disposable_voip`, `bpv_risk_score`, `bpv_quiet_hours`, and `bpv_sms_action` (`SEND_SMS` / `REVIEW_VOIP` / `SUPPRESS_SMS` / `DROP_INVALID`).
- **Zero-Waste Billing Safety Guarantee:** **`$0`** on blank rows, `4xx` validation errors, `429` rate limits, and `5xx` timeouts; **`$0`** on 24-hour interrupted retries (`Idempotency-Key` SHA-256 chunk replay); and **`$0`** on repeat numbers cleaned on your machine within **30 days** (built-in `~/.bulkphonevalidator/cache-v1.json` local cache).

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

## Quickstart: Python SDK, Pandas DataFrame Scrubber & `bpv` CLI (`v1.2.0`)

```bash
pip install bulkphonevalidator
```

```python
import pandas as pd
from bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient()  # Reads BPV_API_KEY or ~/.bulkphonevalidator/credentials.json
if not client.api_key:
    client.provision_sandbox_key("data@yourcompany.com")  # Instant $0 bpv_test_ key

# 1. Single lookup
result = client.validate_phone("(415) 858-6273", default_country="US")
print(result["e164_format"], result["line_type"], result["carrier"], result["risk_score"])

# 2. Clean a Pandas DataFrame in 1 line ($0 blank cells + 30-day local E.164 cache)
df = pd.read_csv("leads.csv")
clean_mobiles = client.clean_dataframe(df, column="phone", mobiles_only=True, drop_voip=True, drop_duplicates=True)
```

Full Python & Pandas reference: [`docs/integrations/python.md`](./docs/integrations/python.md).

---

## Looking for 2 Zapier Early Testers (1,000 Free Live LRN Credits)

Our official **Zapier integration (`v1.0.2`, App #254422)** passed all 45 Zapier technical checks and just needs **2 more real builders running a live Zap** (e.g., filtering out landlines & TextNow burners before Twilio / GoHighLevel / HubSpot 10DLC SMS) to unlock public Zapier directory listing:

1. Connect the public invite: https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
2. Follow the 3-step playbook (starts with **100 free live checks**, no credit card): https://bulkphonevalidator.com/integrations/zapier
3. Run a test Zap and email `support@bulkphonevalidator.com` (or reply in [GitHub Discussions](https://github.com/DAYEGE118/bulkphonevalidator/discussions)) with your test account email — we will add **1,000 free never-expiring live LRN credits** to your account as a thank-you.

## Official Zapier, Google Sheets, n8n, Make, HubSpot, Clay & GoHighLevel Integrations

- **GoHighLevel 10DLC Webhook Guide:** https://bulkphonevalidator.com/integrations/gohighlevel ([`docs/integrations/gohighlevel.md`](./docs/integrations/gohighlevel.md))
- **Google Sheets Scrubber Sidebar & 6 `=BPV_*` Formulas (`v1.2.0`):** https://bulkphonevalidator.com/integrations/google-sheets ([`docs/integrations/google-sheets.md`](./docs/integrations/google-sheets.md) · [`packages/google-sheets-addon`](./packages/google-sheets-addon))
- **Zapier (`App #254422`):** https://bulkphonevalidator.com/integrations/zapier ([`docs/integrations/zapier.md`](./docs/integrations/zapier.md)) · Invite: https://zapier.com/developer/public-invite/254422/2cac0ac17377cc4b872031faeb48e1aa/
- **n8n Community / Verified Node (`n8n-nodes-bulkphonevalidator`):** https://bulkphonevalidator.com/integrations/n8n ([`docs/integrations/n8n.md`](./docs/integrations/n8n.md))
- **Make.com HTTP & Batch Scenario Guide:** https://bulkphonevalidator.com/integrations/make ([`docs/integrations/make.md`](./docs/integrations/make.md))
- **HubSpot Operations Hub Custom Code & Zapier Guide:** https://bulkphonevalidator.com/integrations/hubspot ([`docs/integrations/hubspot.md`](./docs/integrations/hubspot.md))
- **Clay.com `0-Credit` HTTP API Column Guide:** https://bulkphonevalidator.com/integrations/clay ([`docs/integrations/clay.md`](./docs/integrations/clay.md))
- **ChatGPT Custom GPT Action & OpenAI Responses API Guide:** https://bulkphonevalidator.com/integrations/chatgpt ([`docs/integrations/chatgpt.md`](./docs/integrations/chatgpt.md))

## Migration Guides (Twilio Lookup, `libphonenumber`, FreeCarrierLookup, NumVerify & PhoneInfoga)

| Migrating From | Core Pain Point Solved | Guide |
| :--- | :--- | :--- |
| **Twilio Lookup v1 / v2** | Save **56%** (`$0.0035` vs. `$0.008/lookup` Line Type Intelligence) + 1,000-number sync batch + VoIP risk & TCPA in 1 call | [`docs/migrations/from-twilio-lookup.md`](./docs/migrations/from-twilio-lookup.md) |
| **Google `libphonenumber`** | Fix `FIXED_LINE_OR_MOBILE` blind spot & `51.22%` ported North American numbers with a hybrid client + Live NPAC LRN pattern | [`docs/migrations/from-libphonenumber.md`](./docs/migrations/from-libphonenumber.md) |
| **FreeCarrierLookup & NumVerify** | Replace manual web caps & expiring monthly quotas with `$10` never-expiring pay-as-you-go + CLI / Sheets / Excel / API | [`docs/migrations/from-freecarrierlookup-and-numverify.md`](./docs/migrations/from-freecarrierlookup-and-numverify.md) |
| **PhoneInfoga (Archived)** | Maintained, compliant telecom metadata only (live NPAC LRN carrier, cell/landline, VoIP risk — zero people search or scraping) | [PhoneInfoga Alternative (2027)](https://bulkphonevalidator.com/blog/phoneinfoga-alternative) |

## Migrating from Unmaintained Phone Lookup CLIs (Compliant Telecom Metadata Only)

Looking for a maintained **PhoneInfoga alternative** for automated phone number intelligence, carrier lookup, or VoIP risk triage? `BulkPhoneValidator` is built strictly for **lawful telecom routing & numbering metadata** — **no Google Dorks, no social-profile scraping, no owner names, addresses, or people-search background checks**.

| Capability | Unmaintained Static Phone CLIs | BulkPhoneValidator (`v1.2.0` CLI / SDK / API) |
| :--- | :--- | :--- |
| Maintenance & SLA | Archived / unmaintained | Actively maintained US-East API (`api.bulkphonevalidator.com`) + `npx` / `pip` / MCP |
| North America Ported Numbers | Static prefix guess only (misses `51.22%` ported/pooled numbers in our 500-number benchmark) | **Direct Live NPAC LRN (`live_npac_lrn`)** resolves current serving carrier & line type |
| Disposable VoIP / TextNow Triage | Manual heuristics | **0–100 VoIP Risk Score** + carrier OCN & wholesale VoIP flags |
| Bulk CSV & Automation | Single-number terminal runs | 1-line `npx` / `pip` CSV scrubber + 30-day `$0` local cache + Zapier / n8n / Sheets / Excel / MCP |
| Privacy & Compliance Boundary | Mixed web/dork scrapers | **100% telecom metadata only** — safe for B2B 10DLC SMS, CRM hygiene, and fraud pipelines |

Drop-in single-number & bulk migration examples:

```bash
# 1. Single-number live LRN, carrier & VoIP lookup (REST API)
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+14703002190","default_country":"US"}'

# 2. Bulk CSV scrubbing from the terminal (zero install, 30-day local $0 cache)
npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only
```

Full side-by-side comparison, compliance notes, and Python/Node migration guide: **[PhoneInfoga Alternative (2027): Compliant Online, CLI & API](https://bulkphonevalidator.com/blog/phoneinfoga-alternative)**.

## Why BulkPhoneValidator?

- **245+ Countries E.164 Validation** + **364,000+ North American NANPA/CNAC exchanges**, **104,125 vacant exchange blocks**, and **3,066 carrier OCNs**.
- **Disposable VoIP & TextNow Risk Scoring (0–100):** Flags wholesale virtual pools such as TextNow, Sinch/Onvoy, Neutral Tandem, Bandwidth, Peerless, and Iristel.
- **Built-in Hygiene & Billing Clarity:** Invalid numbers, vacant ranges, fake `555-01xx` numbers, and duplicates are detected and flagged automatically. Each submitted non-empty phone record (`200 OK`) counts as 1 lookup credit (`$0.0035/lookup`, `$0.0033` at 250k+, `$0.0031` at 1M+; blank lines, `4xx/5xx` errors, and 24-hour `Idempotency-Key` network retries cost `$0`).
- **100 Free Checks on Signup:** Sign in at https://bulkphonevalidator.com/account to claim 100 free lookups and generate `bpv_live_` / `bpv_test_` Bearer keys.

## License

MIT — see [LICENSE](./LICENSE). Support: support@bulkphonevalidator.com
