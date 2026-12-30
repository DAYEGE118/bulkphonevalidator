#!/usr/bin/env node
import readline from 'node:readline';

const SERVER_INFO = {
  name: 'bulkphonevalidator-mcp',
  version: '1.1.0'
};

const PROTOCOL_VERSION = '2024-11-05';
const DEFAULT_BASE_URL = 'https://api.bulkphonevalidator.com';

// Lightweight CLI flags for instant npx health/version checks without hanging on stdin
const cliArgs = process.argv.slice(2);
if (cliArgs.includes('--version') || cliArgs.includes('-v')) {
  process.stdout.write(`${SERVER_INFO.name} v${SERVER_INFO.version}\n`);
  process.exit(0);
}
if (cliArgs.includes('--help') || cliArgs.includes('-h')) {
  process.stdout.write(
    [
      `${SERVER_INFO.name} v${SERVER_INFO.version} — Official BulkPhoneValidator MCP stdio server`,
      '',
      'Usage (Claude Desktop / Claude Code / Cursor / Windsurf):',
      '  npx -y bulkphonevalidator-mcp',
      '',
      'Environment variables:',
      '  BPV_API_KEY   Optional bpv_live_ or bpv_test_ key (if omitted, call tool provision_sandbox_key in-session)',
      '  BPV_API_BASE  API gateway URL (default: https://api.bulkphonevalidator.com)',
      ''
    ].join('\n')
  );
  process.exit(0);
}

class SelfContainedBpvClient {
  constructor({ apiKey = '', baseUrl = DEFAULT_BASE_URL, timeoutMs = 20000 } = {}) {
    this.apiKey = String(apiKey || '').trim();
    this.baseUrl = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = Number(timeoutMs || 20000);
  }

  setApiKey(nextKey) {
    this.apiKey = String(nextKey || '').trim();
  }

  async request(method, endpoint, { body = null, requireAuth = true, idempotencyKey = null } = {}) {
    if (requireAuth && !this.apiKey) {
      const err = new Error(
        'BPV_API_KEY is not configured yet. Ask the user for their work email and call the `provision_sandbox_key` tool to mint and activate an instant $0 bpv_test_ key in this session, or sign up for 100 free live NPAC LRN checks at https://bulkphonevalidator.com/account?tab=signup.'
      );
      err.code = 'missing_api_key';
      throw err;
    }

    const headers = {
      Accept: 'application/json',
      'X-BPV-Client': `${SERVER_INFO.name}/${SERVER_INFO.version}`
    };
    if (requireAuth) headers.Authorization = `Bearer ${this.apiKey}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}${endpoint}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }

      const creditsRemaining = res.headers.get('x-credits-remaining');
      const keyMode = res.headers.get('x-key-mode');
      const rateLimit = res.headers.get('x-ratelimit-limit');

      if (!res.ok) {
        const errPayload = data && typeof data === 'object' ? data : { error: `http_${res.status}`, message: `HTTP ${res.status}` };
        const err = new Error(JSON.stringify({ status: res.status, ...errPayload }, null, 2));
        err.status = res.status;
        err.body = errPayload;
        throw err;
      }

      if (data && typeof data === 'object' && !Array.isArray(data) && creditsRemaining !== null) {
        data._gateway_meta = {
          key_mode: keyMode || undefined,
          credits_remaining: Number(creditsRemaining),
          rps_limit: rateLimit ? Number(rateLimit) : undefined
        };
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  provisionSandboxKey(email) {
    return this.request('POST', '/v1/auth/sandbox-key', {
      body: { email: String(email || '').trim(), client: 'mcp' },
      requireAuth: false
    });
  }

  validatePhone(phone, { defaultCountry = 'US', idempotencyKey = null } = {}) {
    return this.request('POST', '/v1/lookups', {
      body: { phone: String(phone || ''), default_country: defaultCountry },
      idempotencyKey
    });
  }

  validatePhoneBatch(phones, { defaultCountry = 'US', idempotencyKey = null } = {}) {
    return this.request('POST', '/v1/lookups/batch', {
      body: { default_country: defaultCountry, phones },
      idempotencyKey
    });
  }

  getAccountBalance() {
    return this.request('GET', '/v1/account');
  }
}

const TOOLS = [
  {
    name: 'provision_sandbox_key',
    description:
      'Mint and immediately activate a free $0 bpv_test_ sandbox API key (1 req/s, zero signup) using a permanent work email. Use this first when BPV_API_KEY is not set in the environment.',
    inputSchema: {
      type: 'object',
      properties: {
        email: {
          type: 'string',
          description: 'Permanent work or personal email address (disposable/temporary relay domains are rejected)'
        }
      },
      required: ['email']
    }
  },
  {
    name: 'validate_phone',
    description:
      'Validate a single phone number via BulkPhoneValidator US-East API (Clean E.164 format, mobile/landline/voip line_type, carrier across 3,066 OCNs, NPAC LRN porting, 0-100 disposable VoIP risk_score, and US state TCPA quiet hours).',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number in local or E.164 format, e.g. "(415) 858-6273"' },
        default_country: { type: 'string', description: 'ISO 3166-1 alpha-2 fallback country code', default: 'US' }
      },
      required: ['phone']
    }
  },
  {
    name: 'validate_phone_batch',
    description:
      'Validate 1 to 1,000 phone numbers in a single synchronous batch call with automatic E.164 normalization, cross-format duplicate flagging, and a 4-bucket hygiene summary.',
    inputSchema: {
      type: 'object',
      properties: {
        phones: {
          type: 'array',
          minItems: 1,
          maxItems: 1000,
          items: { type: 'string' },
          description: 'Array of 1 to 1,000 phone numbers (trial live keys accept up to 25 per call; funded live keys accept up to 1,000)'
        },
        default_country: { type: 'string', description: 'ISO 3166-1 alpha-2 fallback country code', default: 'US' }
      },
      required: ['phones']
    }
  },
  {
    name: 'lookup_carrier',
    description:
      'Identify the telecom carrier brand, cell vs. landline line type, and NPAC LRN porting status for a phone number.',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number to look up' },
        default_country: { type: 'string', description: 'Fallback ISO country code', default: 'US' }
      },
      required: ['phone']
    }
  },
  {
    name: 'check_voip_textnow',
    description:
      'Evaluate disposable VoIP, TextNow, Google Voice, Sinch/Onvoy, Bandwidth, or Iristel virtual burner risk (0-100) for signup fraud prevention.',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number to check for disposable VoIP / TextNow risk' },
        default_country: { type: 'string', description: 'Fallback ISO country code', default: 'US' }
      },
      required: ['phone']
    }
  },
  {
    name: 'get_account_balance',
    description:
      'Inspect remaining free signup checks, prepaid USD wallet balance, active key mode (live vs test), RPS limits, and self-serve top-up URL.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  }
];

const client = new SelfContainedBpvClient({
  apiKey: process.env.BPV_API_KEY || '',
  baseUrl: process.env.BPV_API_BASE || DEFAULT_BASE_URL
});

function writeMessage(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function sendResult(id, result) {
  writeMessage({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  writeMessage({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleToolCall(name, args = {}) {
  if (name === 'provision_sandbox_key') {
    const data = await client.provisionSandboxKey(args.email);
    if (data && data.api_key) {
      client.setApiKey(data.api_key);
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ...data,
              activated_in_current_mcp_session: Boolean(data && data.api_key),
              persist_hint: 'Save api_key as BPV_API_KEY in your MCP client env to reuse across restarts, or claim 100 free live NPAC LRN checks at https://bulkphonevalidator.com/account?tab=signup.'
            },
            null,
            2
          )
        }
      ]
    };
  }

  // Support both canonical `validate_phone` and legacy alias `validate_phone_number`
  if (name === 'validate_phone' || name === 'validate_phone_number') {
    const data = await client.validatePhone(args.phone, {
      defaultCountry: args.default_country || 'US'
    });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  }

  if (name === 'validate_phone_batch') {
    if (!Array.isArray(args.phones) || args.phones.length === 0 || args.phones.length > 1000) {
      throw new Error('`phones` must be a non-empty array of 1 to 1,000 phone number strings.');
    }
    const data = await client.validatePhoneBatch(args.phones, {
      defaultCountry: args.default_country || 'US'
    });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  }

  if (name === 'lookup_carrier') {
    const data = await client.validatePhone(args.phone, {
      defaultCountry: args.default_country || 'US'
    });
    const summary = {
      input: data.input,
      e164_format: data.e164_format,
      valid: data.valid,
      invalid_reason: data.invalid_reason,
      line_type: data.line_type,
      carrier: data.carrier,
      ported: data.ported,
      country: data.country,
      region: data.region,
      locality: data.locality,
      lookup_source: data.lookup_source,
      _gateway_meta: data._gateway_meta
    };
    return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
  }

  if (name === 'check_voip_textnow') {
    const data = await client.validatePhone(args.phone, {
      defaultCountry: args.default_country || 'US'
    });
    const summary = {
      input: data.input,
      e164_format: data.e164_format,
      valid: data.valid,
      invalid_reason: data.invalid_reason,
      line_type: data.line_type,
      carrier: data.carrier,
      is_disposable_voip: data.is_disposable_voip,
      voip_app_hint: data.voip_app_hint,
      risk_score: data.risk_score,
      lookup_source: data.lookup_source,
      _gateway_meta: data._gateway_meta
    };
    return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
  }

  if (name === 'get_account_balance') {
    const data = await client.getAccountBalance();
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  }

  throw new Error(`Unknown tool: ${name}. Available tools: ${TOOLS.map((t) => t.name).join(', ')}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return sendError(null, -32700, 'Parse error');
  }

  const { id, method, params } = msg;

  try {
    if (method === 'initialize') {
      return sendResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      });
    }
    if (method === 'notifications/initialized') {
      return;
    }
    if (method === 'ping') {
      return sendResult(id, {});
    }
    if (method === 'tools/list') {
      return sendResult(id, { tools: TOOLS });
    }
    if (method === 'tools/call') {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      try {
        const res = await handleToolCall(toolName, toolArgs);
        return sendResult(id, res);
      } catch (err) {
        return sendResult(id, {
          isError: true,
          content: [{ type: 'text', text: err && err.message ? err.message : String(err) }]
        });
      }
    }
    if (id !== undefined) {
      return sendError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    if (id !== undefined) {
      return sendError(id, -32603, err && err.message ? err.message : 'Internal error');
    }
  }
});
