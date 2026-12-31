# ChatGPT Custom GPT Action & OpenAI Responses API Phone Validation Guide

> **Live Guide URL**: `https://bulkphonevalidator.com/integrations/chatgpt`
> **GPT-Optimized OpenAPI 3.1 Schema**: `https://api.bulkphonevalidator.com/openapi-gpt.json` (`x-openai-isConsequential: false` · `US-East v1.5.6`)
> **Verified E2E Receipt**: `reports/stage35-chatgpt-action-e2e-20261231.json`

## 1. Why Connect a Live Telecom Action to ChatGPT & OpenAI Agents?

LLMs have zero visibility into live North American NPAC LRN carrier porting or wholesale virtual VoIP burner pools (`TextNow`, `Sinch / Onvoy`, `Google Voice`, `Bandwidth`, `Iristel`). Connecting **BulkPhoneValidator** via **ChatGPT Actions** (`https://api.bulkphonevalidator.com/openapi-gpt.json`) or OpenAI's **Responses / Assistants API** gives ChatGPT direct read-only access to **364,000+ NANPA/CNAC prefixes**, **3,066 carrier OCNs**, live North American NPAC LRN porting (`live_npac_lrn`), US state mini-TCPA calling windows, and global Tier-1 carrier routing (`live_global_carrier`) across **245+ countries** at **$0.0035 per lookup**.

## 2. 3-Minute Setup in ChatGPT (`Create a GPT → Actions`)

1. **Get API Key**: Claim **100 free live checks** at `https://bulkphonevalidator.com/account?tab=signup` (`bpv_live_`) or mint an instant `$0` `bpv_test_` sandbox key on `https://bulkphonevalidator.com/api-docs`.
2. **Import GPT-Verified OpenAPI 3.1 URL**:
   - Open **ChatGPT → Explore GPTs → `+ Create` → Configure → Actions → Create new action → Import from URL**.
   - Paste: `https://api.bulkphonevalidator.com/openapi-gpt.json`
   - Loads 5 non-consequential operations (`validateSinglePhone`, `validatePhoneBatchSync`, `getAccountBalance`, `provisionSandboxApiKey`, `getGatewayHealth`) with **Always Allow** support (`x-openai-isConsequential: false`).
3. **Configure Bearer Auth & Privacy Policy**:
   - **Authentication**: `API Key` → `Auth Type: Bearer` → paste your `bpv_live_` or `bpv_test_` key.
   - **Privacy policy URL**: `https://bulkphonevalidator.com/privacy`
4. **Paste Custom GPT System Instructions**:

```markdown
You are a Telecom Hygiene & 10DLC Lead Analyst powered by the BulkPhoneValidator API.
- For 1 phone number, call `validateSinglePhone` (`default_country: "US"` unless specified).
- For 2+ phone numbers (up to 1,000; chunk by 25 on trial keys), ALWAYS call `validatePhoneBatchSync` in one batch call.
- Never guess carrier names or VoIP status from memory—always call the action first.
- Render a Markdown table with: `Input`, `Clean E.164`, `Line Type`, `Live Carrier`, `Ported`, `VoIP Risk (0-100)`, `TCPA Quiet Hours`, and `SMS Verdict` (`SEND_SMS` / `REVIEW_VOIP` / `SUPPRESS_SMS` / `DROP_INVALID`).
```

## 3. OpenAI Responses API Function-Calling Snippet (Node.js)

```javascript
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const BPV_API_KEY = process.env.BPV_API_KEY;

const tools = [{
  type: 'function',
  name: 'validate_phone_batch',
  description: 'Validate 1 to 1,000 phone numbers for live NPAC LRN carrier, mobile/landline/voip type, and 0-100 TextNow VoIP risk.',
  parameters: {
    type: 'object',
    required: ['phones'],
    additionalProperties: false,
    properties: {
      default_country: { type: 'string' },
      phones: { type: 'array', items: { type: 'string' } }
    }
  }
}];

const first = await openai.responses.create({
  model: 'gpt-4.1-mini',
  input: 'Check (415) 858-6273, 212-202-4410, and 212-736-3100 for 10DLC SMS readiness.',
  tools
});
```

## 4. Returned Action Fields & GPT Decision Mapping

| Action JSON Field | Example Output | Recommended GPT Verdict / Rule |
| :--- | :--- | :--- |
| `valid` & `invalid_reason` | `false`, `"reserved_fictional_555_trap"` | `DROP_INVALID`: Remove dead prefixes & `555-01xx` traps |
| `e164_format` | `"+14158586273"` | Clean ITU-T E.164 CRM key |
| `line_type` | `"mobile"`, `"landline"`, `"voip"` | `SEND_SMS` (`mobile` & risk `<70`) vs. `SUPPRESS_SMS` (`landline`) |
| `carrier` & `ported` | `"AT&T Mobility"`, `false` | Live serving network (`live_npac_lrn`) |
| `is_disposable_voip` & `risk_score` | `true`, `86` (`TextNow` / `Onvoy`) | `REVIEW_VOIP`: Divert `risk_score >= 70` to Email OTP |
| `strict_state_tcpa` & `quiet_hours_local` | `true`, `"20:00-08:00"` | Enforce state mini-TCPA calling hours (`FL`, `OK`, `MD`, `WA`, `CT`) |

## 5. Pricing & Zero-Waste Billing Guarantee

- **$0.0035 per `200 OK` lookup** ($0.0033 at 250k+, $0.0031 at 1M+); **100 free live checks** on signup; prepaid balance from **$10** never expires ($0 monthly fee).
- Blank inputs, `4xx/5xx` errors, and 24-hour `Idempotency-Key` retries cost **$0**.
