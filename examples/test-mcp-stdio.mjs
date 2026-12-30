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
  assert.equal(verOut, 'bulkphonevalidator-mcp v1.1.0');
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
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
  // Test missing key guidance + legacy alias routing (`validate_phone_number`)
  child.stdin.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'validate_phone_number', arguments: { phone: '(415) 858-6273' } }
    }) + '\n'
  );
  child.stdin.end();

  await new Promise((resolve) => child.on('close', resolve));

  assert.equal(responses.length, 3, 'Expected 3 JSON-RPC responses');
  assert.equal(responses[0].result.serverInfo.name, 'bulkphonevalidator-mcp');
  assert.equal(responses[0].result.serverInfo.version, '1.1.0');
  const toolNames = responses[1].result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    'provision_sandbox_key',
    'validate_phone',
    'validate_phone_batch',
    'lookup_carrier',
    'check_voip_textnow',
    'get_account_balance'
  ]);
  assert.equal(responses[2].result.isError, true);
  assert.match(responses[2].result.content[0].text, /provision_sandbox_key/);
  console.log('[PASS] MCP Server v1.1.0 stdio handshake, 6 tools & self-healing guidance verified:', toolNames.join(', '));
}

await testSdkDiscoveryAndSelfHealing();
await testMcpCliAndHandshake();
