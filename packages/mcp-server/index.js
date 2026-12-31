#!/usr/bin/env node
import readline from 'node:readline';

const SERVER_INFO = {
  name: 'bulkphonevalidator-mcp',
  title: 'BulkPhoneValidator Phone, Carrier, LRN & VoIP Risk MCP',
  version: '1.2.0'
};

const SUPPORTED_PROTOCOLS = new Set(['2025-06-18', '2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL = '2025-06-18';
const DEFAULT_BASE_URL = 'https://api.bulkphonevalidator.com';

const SERVER_INSTRUCTIONS = [
  'BulkPhoneValidator Official MCP Server (US-East Ashburn gateway, protocol 2025-06-18).',
  'Capabilities: real-time E.164 phone validation, 364,000 NANPA/CNAC prefixes, 3,066 carrier OCNs, Direct Live NPAC LRN carrier porting, Direct Global Carrier routing, 0-100 disposable VoIP/TextNow burner risk scoring, and US state mini-TCPA quiet hours.',
  'Authentication: If BPV_API_KEY is not configured, ask the user for their permanent work email and call `provision_sandbox_key` first — it mints a $0 `bpv_test_` key (1 req/s sustained, burst 5) and activates it automatically in this MCP session.',
  'Billing safety: Only HTTP 200 OK live lookups count ($0.0035/lookup, 100 free live checks on signup at https://bulkphonevalidator.com/account?tab=signup). 4xx/5xx errors, blank inputs, and 24-hour Idempotency-Key retries are never billed.'
].join(' ');

// Lightweight CLI flags for instant npx health/version checks without hanging on stdin
const cliArgs = process.argv.slice(2);
if (cliArgs.includes('--version') || cliArgs.includes('-v')) {
  process.stdout.write(`${SERVER_INFO.name} v${SERVER_INFO.version}\n`);
  process.exit(0);
}
if (cliArgs.includes('--help') || cliArgs.includes('-h')) {
  process.stdout.write(
    [
      `${SERVER_INFO.name} v${SERVER_INFO.version} — Official BulkPhoneValidator MCP Server (protocol ${DEFAULT_PROTOCOL})`,
      '',
      'Local stdio usage (Claude Desktop / Claude Code / Cursor / Windsurf / VS Code):',
      '  npx -y bulkphonevalidator-mcp',
      '',
      'Zero-install Cloud Remote MCP (Streamable HTTP 2025-06-18):',
      '  https://api.bulkphonevalidator.com/mcp',
      '  claude mcp add --transport http bulkphonevalidator https://api.bulkphonevalidator.com/mcp',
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
        'BPV_API_KEY is not configured yet. Ask the user for their permanent work email and call the `provision_sandbox_key` tool to mint and activate an instant $0 bpv_test_ key in this session, or sign up for 100 free live NPAC LRN checks at https://bulkphonevalidator.com/account?tab=signup.'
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
    if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey).slice(0, 128);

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
        const errPayload =
          data && typeof data === 'object' ? data : { error: `http_${res.status}`, message: `HTTP ${res.status}` };
        const err = new Error(JSON.stringify({ status: res.status, ...errPayload }, null, 2));
        err.status = res.status;
        err.body = errPayload;
        throw err;
      }

      if (data && typeof data === 'object' && !Array.isArray(data) && creditsRemaining !== null) {
        const meta = {};
        if (keyMode) meta.key_mode = keyMode;
        meta.credits_remaining = Number(creditsRemaining);
        if (rateLimit) meta.rps_limit = Number(rateLimit);
        data._gateway_meta = meta;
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

const GATEWAY_META_SCHEMA = {
  type: 'object',
  properties: {
    key_mode: { type: 'string', enum: ['live', 'test'] },
    credits_remaining: { type: 'integer', minimum: 0 },
    rps_limit: { type: 'integer', minimum: 1 }
  }
};

const LOOKUP_RESULT_OUTPUT_SCHEMA = {
  type: 'object',
  required: [
    'input',
    'valid',
    'invalid_reason',
    'line_type',
    'carrier',
    'ported',
    'is_disposable_voip',
    'voip_app_hint',
    'risk_score',
    'country',
    'region',
    'locality',
    'timezone',
    'strict_state_tcpa',
    'quiet_hours_local',
    'national_format',
    'e164_format',
    'lookup_source'
  ],
  properties: {
    input: { type: 'string' },
    valid: { type: 'boolean' },
    invalid_reason: { type: ['string', 'null'] },
    line_type: { type: 'string', enum: ['mobile', 'landline', 'voip', 'toll_free', 'invalid'] },
    carrier: { type: ['string', 'null'] },
    ported: { type: 'boolean' },
    is_disposable_voip: { type: 'boolean' },
    voip_app_hint: { type: ['string', 'null'] },
    risk_score: { type: 'integer', minimum: 0, maximum: 100 },
    country: { type: ['string', 'null'] },
    region: { type: ['string', 'null'] },
    locality: { type: ['string', 'null'] },
    timezone: { type: ['string', 'null'] },
    strict_state_tcpa: { type: 'boolean' },
    quiet_hours_local: { type: ['string', 'null'] },
    national_format: { type: ['string', 'null'] },
    e164_format: { type: ['string', 'null'] },
    lookup_source: { type: 'string' },
    lrn_checked: { type: 'boolean' },
    sandbox_note: { type: 'string' },
    _gateway_meta: GATEWAY_META_SCHEMA
  }
};

const TOOLS = [
  {
    name: 'provision_sandbox_key',
    title: 'Provision Instant $0 Sandbox API Key',
    description:
      'Mint and immediately activate a free $0 bpv_test_ sandbox API key (1 req/s sustained, burst 5, zero signup) using a permanent work email. Use this first when BPV_API_KEY is not set in the environment.',
    annotations: {
      title: 'Provision Instant $0 Sandbox API Key',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    },
    inputSchema: {
      type: 'object',
      properties: {
        email: {
          type: 'string',
          description: 'Permanent work or personal email address (disposable/temporary relay domains are rejected)'
        }
      },
      required: ['email']
    },
    outputSchema: {
      type: 'object',
      required: ['ok', 'email', 'mode', 'rps_limit', 'api_key', 'signup_100_free_url', 'upgrade_url', 'note'],
      properties: {
        ok: { type: 'boolean' },
        email: { type: 'string' },
        mode: { type: 'string' },
        rps_limit: { type: 'integer' },
        burst_limit: { type: 'integer' },
        api_key: { type: 'string' },
        signup_100_free_url: { type: 'string' },
        upgrade_url: { type: 'string' },
        note: { type: 'string' },
        activated_in_current_mcp_session: { type: 'boolean' },
        persist_hint: { type: 'string' }
      }
    }
  },
  {
    name: 'validate_phone',
    title: 'Validate Single Phone Number',
    description:
      'Validate a single phone number via BulkPhoneValidator US-East API (Clean E.164 format, mobile/landline/voip line_type, normalized carrier across 3,066 OCNs, live NPAC LRN porting, 0-100 disposable VoIP risk_score, clean city locality, and US state TCPA quiet hours). Only 200 OK live responses count; 4xx/5xx errors and 24h Idempotency-Key retries cost $0.',
    annotations: {
      title: 'Validate Single Phone Number',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number in local or E.164 format, e.g. "(415) 858-6273"' },
        default_country: { type: 'string', description: 'ISO 3166-1 alpha-2 fallback country code', default: 'US' },
        idempotency_key: {
          type: 'string',
          description:
            'Optional unique token (max 128 chars) so retries within 24 hours replay cached JSON with zero duplicate credit deduction'
        }
      },
      required: ['phone']
    },
    outputSchema: LOOKUP_RESULT_OUTPUT_SCHEMA
  },
  {
    name: 'validate_phone_batch',
    title: 'Validate Phone Numbers in Batch (1-1,000)',
    description:
      'Validate 1 to 1,000 phone numbers in a single synchronous batch call with automatic E.164 normalization, cross-format duplicate flagging, and a 4-bucket hygiene summary (mobile, voip, disposable_voip, landline, invalid).',
    annotations: {
      title: 'Validate Phone Numbers in Batch',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: 'object',
      properties: {
        phones: {
          type: 'array',
          minItems: 1,
          maxItems: 1000,
          items: { type: 'string' },
          description:
            'Array of 1 to 1,000 phone numbers (trial live keys accept up to 25 per call; funded live keys accept up to 1,000)'
        },
        default_country: { type: 'string', description: 'ISO 3166-1 alpha-2 fallback country code', default: 'US' },
        idempotency_key: {
          type: 'string',
          description: 'Optional unique batch token (max 128 chars) for 24-hour zero-double-charge retry safety'
        }
      },
      required: ['phones']
    },
    outputSchema: {
      type: 'object',
      required: ['summary', 'results'],
      properties: {
        summary: {
          type: 'object',
          required: [
            'total',
            'unique',
            'duplicates_flagged',
            'valid',
            'invalid',
            'mobile',
            'voip',
            'disposable_voip',
            'landline',
            'toll_free',
            'credits_charged'
          ],
          properties: {
            total: { type: 'integer' },
            unique: { type: 'integer' },
            duplicates_flagged: { type: 'integer' },
            valid: { type: 'integer' },
            invalid: { type: 'integer' },
            mobile: { type: 'integer' },
            voip: { type: 'integer' },
            disposable_voip: { type: 'integer' },
            landline: { type: 'integer' },
            toll_free: { type: 'integer' },
            credits_charged: { type: 'integer' }
          }
        },
        results: {
          type: 'array',
          items: LOOKUP_RESULT_OUTPUT_SCHEMA
        },
        _gateway_meta: GATEWAY_META_SCHEMA
      }
    }
  },
  {
    name: 'lookup_carrier',
    title: 'Lookup Phone Carrier & Line Type',
    description:
      'Identify the telecom carrier brand, cell vs. landline vs. VoIP line type, clean city locality, and live NPAC LRN porting status for a phone number.',
    annotations: {
      title: 'Lookup Phone Carrier & Line Type',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number to look up' },
        default_country: { type: 'string', description: 'Fallback ISO country code', default: 'US' }
      },
      required: ['phone']
    },
    outputSchema: {
      type: 'object',
      required: [
        'input',
        'e164_format',
        'valid',
        'invalid_reason',
        'line_type',
        'carrier',
        'ported',
        'country',
        'region',
        'locality',
        'lookup_source'
      ],
      properties: {
        input: { type: 'string' },
        e164_format: { type: ['string', 'null'] },
        valid: { type: 'boolean' },
        invalid_reason: { type: ['string', 'null'] },
        line_type: { type: 'string' },
        carrier: { type: ['string', 'null'] },
        ported: { type: 'boolean' },
        lrn_checked: { type: 'boolean' },
        sandbox_note: { type: 'string' },
        country: { type: ['string', 'null'] },
        region: { type: ['string', 'null'] },
        locality: { type: ['string', 'null'] },
        lookup_source: { type: 'string' },
        _gateway_meta: GATEWAY_META_SCHEMA
      }
    }
  },
  {
    name: 'check_voip_textnow',
    title: 'Check Disposable VoIP & TextNow Burner Risk',
    description:
      'Evaluate disposable VoIP, TextNow, Google Voice, Sinch/Onvoy, Bandwidth, or Iristel virtual burner risk (0-100) for signup fraud prevention and 10DLC list hygiene.',
    annotations: {
      title: 'Check Disposable VoIP & TextNow Risk',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number to check for disposable VoIP / TextNow risk' },
        default_country: { type: 'string', description: 'Fallback ISO country code', default: 'US' }
      },
      required: ['phone']
    },
    outputSchema: {
      type: 'object',
      required: [
        'input',
        'e164_format',
        'valid',
        'invalid_reason',
        'line_type',
        'carrier',
        'is_disposable_voip',
        'voip_app_hint',
        'risk_score',
        'lookup_source'
      ],
      properties: {
        input: { type: 'string' },
        e164_format: { type: ['string', 'null'] },
        valid: { type: 'boolean' },
        invalid_reason: { type: ['string', 'null'] },
        line_type: { type: 'string' },
        carrier: { type: ['string', 'null'] },
        is_disposable_voip: { type: 'boolean' },
        voip_app_hint: { type: ['string', 'null'] },
        risk_score: { type: 'integer', minimum: 0, maximum: 100 },
        lrn_checked: { type: 'boolean' },
        sandbox_note: { type: 'string' },
        lookup_source: { type: 'string' },
        _gateway_meta: GATEWAY_META_SCHEMA
      }
    }
  },
  {
    name: 'get_account_balance',
    title: 'Get Account Credits & Wallet Balance',
    description:
      'Inspect remaining free signup checks, prepaid USD wallet balance, active key mode (live vs test), RPS limits, and self-serve top-up URL.',
    annotations: {
      title: 'Get Account Credits & Wallet Balance',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {}
    },
    outputSchema: {
      type: 'object',
      required: ['email', 'tier', 'wallet', 'credits_balance', 'api_key', 'topup_url'],
      properties: {
        email: { type: 'string' },
        tier: { type: 'string' },
        credits_balance: { type: 'integer' },
        wallet: { type: 'object' },
        api_key: { type: 'object' },
        topup_url: { type: 'string' },
        topup_velocity_limits_usd: { type: 'object' },
        recent_ledger: { type: 'array', items: { type: 'object' } },
        _gateway_meta: GATEWAY_META_SCHEMA
      }
    }
  }
];

function buildStructuredToolResult(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload
  };
}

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
    return buildStructuredToolResult({
      ...data,
      activated_in_current_mcp_session: Boolean(data && data.api_key),
      persist_hint:
        'Save api_key as BPV_API_KEY in your MCP client env to reuse across restarts, or claim 100 free live NPAC LRN checks at https://bulkphonevalidator.com/account?tab=signup.'
    });
  }

  // Support both canonical `validate_phone` and legacy alias `validate_phone_number`
  if (name === 'validate_phone' || name === 'validate_phone_number') {
    const data = await client.validatePhone(args.phone, {
      defaultCountry: args.default_country || 'US',
      idempotencyKey: args.idempotency_key || null
    });
    return buildStructuredToolResult(data);
  }

  if (name === 'validate_phone_batch') {
    if (!Array.isArray(args.phones) || args.phones.length === 0 || args.phones.length > 1000) {
      throw new Error('`phones` must be a non-empty array of 1 to 1,000 phone number strings.');
    }
    const data = await client.validatePhoneBatch(args.phones, {
      defaultCountry: args.default_country || 'US',
      idempotencyKey: args.idempotency_key || null
    });
    return buildStructuredToolResult(data);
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
      ...(data.lrn_checked !== undefined ? { lrn_checked: data.lrn_checked } : {}),
      ...(data.sandbox_note !== undefined ? { sandbox_note: data.sandbox_note } : {}),
      country: data.country,
      region: data.region,
      locality: data.locality,
      lookup_source: data.lookup_source,
      ...(data._gateway_meta ? { _gateway_meta: data._gateway_meta } : {})
    };
    return buildStructuredToolResult(summary);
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
      ...(data.lrn_checked !== undefined ? { lrn_checked: data.lrn_checked } : {}),
      ...(data.sandbox_note !== undefined ? { sandbox_note: data.sandbox_note } : {}),
      lookup_source: data.lookup_source,
      ...(data._gateway_meta ? { _gateway_meta: data._gateway_meta } : {})
    };
    return buildStructuredToolResult(summary);
  }

  if (name === 'get_account_balance') {
    const data = await client.getAccountBalance();
    return buildStructuredToolResult(data);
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
      const requested = params && typeof params.protocolVersion === 'string' ? params.protocolVersion.trim() : '';
      const negotiated = SUPPORTED_PROTOCOLS.has(requested) ? requested : DEFAULT_PROTOCOL;
      return sendResult(id, {
        protocolVersion: negotiated,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: SERVER_INSTRUCTIONS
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
