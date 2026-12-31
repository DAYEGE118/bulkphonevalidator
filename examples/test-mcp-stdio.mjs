import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BulkPhoneValidatorClient, BulkPhoneValidatorError } from '../packages/node-sdk/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpEntry = path.resolve(__dirname, '../packages/mcp-server/index.js');

async function testSdkDiscoveryAndSelfHealing() {
  const client = new BulkPhoneValidatorClient({ apiKey: '' });

  const manifest = await client.discover();
  assert.equal(manifest.ok, true, 'GET / discovery manifest should return ok: true');
  assert.equal(manifest.mcp_server.npm_package, 'bulkphonevalidator-mcp');
  console.log('[PASS] Gateway GET / discovery manifest:', manifest.version, manifest.openapi_url);

  const health = await client.health();
  assert.equal(health.ok, true, 'Live API health check should return ok: true');
  assert.equal(health.service, 'bulkphonevalidator-api');
  console.log('[PASS] Node SDK live /v1/health:', health.version, 'OCNs:', health.ocn_dictionary_loaded);

  // Verify live /.well-known/mcp.json server card alignment
  const cardRes = await fetch('https://api.bulkphonevalidator.com/.well-known/mcp.json');
  assert.equal(cardRes.status, 200, 'Expected 200 OK from /.well-known/mcp.json');
  const card = await cardRes.json();
  assert.equal(card.protocolVersion, '2025-06-18');
  assert.equal(card.version, '1.2.0');
  console.log('[PASS] Live /.well-known/mcp.json server card:', card.name, card.version, card.protocolVersion);

  // Verify live 401 self-healing error payload when sending an invalid Bearer key
  const badClient = new BulkPhoneValidatorClient({ apiKey: 'bpv_test_invalid_probe_000' });
  let caught = null;
  try {
    await badClient.validatePhone('(415) 858-6273');
  } catch (err) {
    caught = err;
  }
  assert(caught instanceof BulkPhoneValidatorError, 'Expected BulkPhoneValidatorError on 401');
  assert.equal(caught.status, 401);
  assert.equal(caught.sandboxKeyEndpoint, 'https://api.bulkphonevalidator.com/v1/auth/sandbox-key');
  assert.equal(caught.signup100FreeUrl, 'https://bulkphonevalidator.com/account?tab=signup');
  console.log('[PASS] Gateway 401 self-healing fields verified:', caught.sandboxKeyEndpoint);
}

async function testMcpCliAndHandshake() {
  const verOut = execFileSync(process.execPath, [mcpEntry, '--version'], { encoding: 'utf8' }).trim();
  assert.equal(verOut, 'bulkphonevalidator-mcp v1.2.0');
  console.log('[PASS] MCP CLI --version:', verOut);

  const child = spawn(process.execPath, [mcpEntry], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, BPV_API_KEY: '' }
  });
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
  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2024-11-05' } }) + '\n'
  );
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }) + '\n');
  // Test missing key guidance + legacy alias routing (`validate_phone_number`)
  child.stdin.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'validate_phone_number', arguments: { phone: '(415) 858-6273' } }
    }) + '\n'
  );
  child.stdin.end();

  await new Promise((resolve) => child.on('close', resolve));

  assert.equal(responses.length, 4, 'Expected 4 JSON-RPC responses');
  assert.equal(responses[0].result.protocolVersion, '2025-06-18');
  assert.equal(responses[0].result.serverInfo.name, 'bulkphonevalidator-mcp');
  assert.equal(responses[0].result.serverInfo.version, '1.2.0');
  assert(typeof responses[0].result.instructions === 'string' && responses[0].result.instructions.length > 40);
  assert.equal(responses[1].result.protocolVersion, '2024-11-05', 'Expected backwards-compatible 2024-11-05 negotiation');

  const tools = responses[2].result.tools;
  const toolNames = tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    'provision_sandbox_key',
    'validate_phone',
    'validate_phone_batch',
    'lookup_carrier',
    'check_voip_textnow',
    'get_account_balance'
  ]);
  for (const t of tools) {
    assert(typeof t.title === 'string' && t.title.length > 0, `Tool ${t.name} missing title`);
    assert(t.annotations && typeof t.annotations.readOnlyHint === 'boolean', `Tool ${t.name} missing readOnlyHint`);
    assert(t.outputSchema && t.outputSchema.type === 'object', `Tool ${t.name} missing outputSchema`);
  }
  assert.equal(responses[3].result.isError, true);
  assert.match(responses[3].result.content[0].text, /provision_sandbox_key/);
  console.log('[PASS] MCP Server v1.2.0 (2025-06-18 + annotations + outputSchema) stdio handshake verified:', toolNames.join(', '));
}

await testSdkDiscoveryAndSelfHealing();
await testMcpCliAndHandshake();
