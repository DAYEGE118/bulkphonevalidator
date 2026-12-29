import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BulkPhoneValidatorClient } from '../packages/node-sdk/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpEntry = path.resolve(__dirname, '../packages/mcp-server/index.js');

async function testSdkHealth() {
  const client = new BulkPhoneValidatorClient({ apiKey: '' });
  const health = await client.health();
  assert.equal(health.ok, true, 'Live API health check should return ok: true');
  assert.equal(health.service, 'bulkphonevalidator-api');
  console.log('[PASS] Node SDK live /v1/health:', JSON.stringify(health));
}

async function testMcpHandshake() {
  const child = spawn(process.execPath, [mcpEntry], { stdio: ['pipe', 'pipe', 'pipe'] });
  const responses = [];

  child.stdout.setEncoding('utf8');
  let buf = '';
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
  child.stdin.end();

  await new Promise((resolve) => child.on('close', resolve));

  assert.equal(responses.length, 2, 'Expected 2 JSON-RPC responses');
  assert.equal(responses[0].result.serverInfo.name, 'bulkphonevalidator-mcp');
  const toolNames = responses[1].result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, ['validate_phone', 'lookup_carrier', 'check_voip_textnow', 'get_account_balance']);
  console.log('[PASS] MCP Server stdio handshake & 4 tools verified:', toolNames.join(', '));
}

await testSdkHealth();
await testMcpHandshake();
