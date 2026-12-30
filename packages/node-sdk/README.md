# bulkphonevalidator

Official zero-dependency **Node.js 18+ SDK** for **[BulkPhoneValidator](https://bulkphonevalidator.com/)** (`https://api.bulkphonevalidator.com`) — real-time phone validation, live North American NPAC LRN carrier porting, `0–100` disposable VoIP / TextNow risk scoring, and 250,000-row async CSV scrubbing.

## Install

```bash
npm install bulkphonevalidator
```

## Quickstart

```js
import { BulkPhoneValidatorClient } from 'bulkphonevalidator';

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY // bpv_live_... or bpv_test_...
});

// Optional zero-signup $0 sandbox key provisioning (auto-activates on client):
// await client.provisionSandboxKey('dev@yourcompany.com');

// 1. Single lookup (<100 ms median)
const res = await client.validatePhone('(415) 858-6273', {
  defaultCountry: 'US',
  idempotencyKey: 'signup-check-1001'
});
console.log(res.e164_format, res.line_type, res.carrier, res.risk_score);
console.log('Credits remaining:', client.lastRateMeta?.creditsRemaining);

// 2. Synchronous batch lookup (1 to 1,000 numbers with cross-format deduplication)
const batch = await client.validateBatch([
  '(415) 858-6273',
  '+14158586273',
  '212-202-4410',
  '212-555-0192'
]);
console.log(batch.summary);
```

## Links

- **Claim 100 Free Live Checks:** https://bulkphonevalidator.com/account?tab=signup
- **Interactive API Docs:** https://bulkphonevalidator.com/api-docs
- **OpenAPI 3.1 Schema:** https://api.bulkphonevalidator.com/openapi.json
- **MCP Server (`npx`):** `npx -y bulkphonevalidator-mcp`

## License

MIT — Support: support@bulkphonevalidator.com
