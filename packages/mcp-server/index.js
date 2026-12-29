#!/usr/bin/env node
import readline from 'node:readline';
import { BulkPhoneValidatorClient } from '../node-sdk/index.js';

const SERVER_INFO = {
  name: 'bulkphonevalidator-mcp',
  version: '1.0.0'
};

const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'validate_phone',
    description:
      'Validate a single phone number via BulkPhoneValidator API (E.164 format, line type, carrier, porting, 0-100 VoIP risk, state TCPA). Requires BPV_API_KEY env var.',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Phone number in local or E.164 format (e.g. (415) 858-6273)' },
        default_country: { type: 'string', description: 'ISO 3166-1 alpha-2 fallback country code', default: 'US' }
      },
      required: ['phone']
    }
  },
  {
    name: 'lookup_carrier',
    description:
      'Identify the telecom carrier brand, cell vs. landline line type, and porting status for a phone number. Requires BPV_API_KEY env var.',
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
      'Evaluate disposable VoIP, TextNow, Sinch/Onvoy, Bandwidth, or Iristel virtual burner risk (0-100) for a phone number. Requires BPV_API_KEY env var.',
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
      'Inspect remaining free lookups, prepaid wallet balance, and RPS limits for the configured BPV_API_KEY.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  }
];

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY || '',
  baseUrl: process.env.BPV_API_BASE || 'https://api.bulkphonevalidator.com'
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
  if (name === 'validate_phone') {
    const data = await client.validatePhone(args.phone, {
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
      line_type: data.line_type,
      carrier: data.carrier,
      ported: data.ported,
      country: data.country,
      region: data.region,
      locality: data.locality,
      lookup_source: data.lookup_source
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
      line_type: data.line_type,
      carrier: data.carrier,
      is_disposable_voip: data.is_disposable_voip,
      voip_app_hint: data.voip_app_hint,
      risk_score: data.risk_score,
      lookup_source: data.lookup_source
    };
    return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
  }

  if (name === 'get_account_balance') {
    const data = await client.getAccountBalance();
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  }

  throw new Error(`Unknown tool: ${name}`);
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
