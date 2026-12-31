import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseDelimitedTable, serializeDelimitedTable } from '../packages/node-sdk/cli.js';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.resolve(__dirname, '../packages/node-sdk/cli.js');

// 1. CLI --version & --help
const ver = execFileSync(process.execPath, [cliEntry, '--version'], { encoding: 'utf8' }).trim();
assert.equal(ver, 'bulkphonevalidator v1.2.0');
console.log('[PASS] CLI --version:', ver);

const helpOut = execFileSync(process.execPath, [cliEntry, '--help'], { encoding: 'utf8' });
assert.match(helpOut, /npx -y bulkphonevalidator clean/);
assert.match(helpOut, /BILLING SAFETY GUARANTEE/);
console.log('[PASS] CLI --help includes clean syntax & billing safety guarantee');

// 2. RFC 4180 CSV quoted commas & escaped quotes round-trip
const sampleCsv = '\uFEFFcompany,lead_name,contact_phone,notes\n"Acme, Inc.","Jane ""CEO"" Doe","(415) 858-6273","VIP, West"\n"Burner Co",Bob,212-202-4410,"TextNow signup"\n"Copper LLC",Ann,212-736-3100,"Desk landline"\n"Dup Co",Sam,+14158586273,"Duplicate E164"\n"Trap Co",Eve,212-555-0192,"Fake 555"\n"Blank Co",Nil,,"Empty cell"\n';
const parsed = parseDelimitedTable(sampleCsv, ',');
assert.equal(parsed.length, 7);
assert.equal(parsed[1][0], 'Acme, Inc.');
assert.equal(parsed[1][1], 'Jane "CEO" Doe');
const reserialized = serializeDelimitedTable(parsed, ',');
assert.equal(parseDelimitedTable(reserialized, ',').length, 7);
console.log('[PASS] RFC 4180 quoted CSV & BOM parser/serializer verified');

// 3. Full CLI clean pipeline + 30-day local cache $0 replay against local mock gateway
let batchCalls = 0;
let lastIdemKey = '';
const server = http.createServer((req, res) => {
  if (req.url === '/v1/account' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        tier: 'funded',
        api_key: { mode: 'live', rps_limit: 30 },
        wallet: { free_checks_remaining: 100, wallet_balance_usd: '15.00' }
      })
    );
    return;
  }
  if (req.url === '/v1/lookups/batch' && req.method === 'POST') {
    batchCalls += 1;
    lastIdemKey = req.headers['idempotency-key'] || '';
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { phones } = JSON.parse(body);
      const results = phones.map((p) => {
        if (p.includes('858-6273') || p.includes('4158586273')) {
          return {
            input: p,
            e164_format: '+14158586273',
            valid: true,
            line_type: 'mobile',
            carrier: 'AT&T Mobility',
            ported: false,
            is_disposable_voip: false,
            risk_score: 5,
            quiet_hours_local: '21:00-08:00',
            lookup_source: 'live_npac_lrn'
          };
        }
        if (p.includes('202-4410')) {
          return {
            input: p,
            e164_format: '+12122024410',
            valid: true,
            line_type: 'voip',
            carrier: 'Sinch / Onvoy (Virtual VoIP)',
            ported: false,
            is_disposable_voip: true,
            risk_score: 86,
            quiet_hours_local: '21:00-08:00',
            lookup_source: 'live_npac_lrn'
          };
        }
        if (p.includes('736-3100')) {
          return {
            input: p,
            e164_format: '+12127363100',
            valid: true,
            line_type: 'landline',
            carrier: 'Verizon New York',
            ported: false,
            is_disposable_voip: false,
            risk_score: 15,
            quiet_hours_local: '21:00-08:00',
            lookup_source: 'live_npac_lrn'
          };
        }
        return {
          input: p,
          e164_format: null,
          valid: false,
          invalid_reason: 'reserved_fictional_555_trap',
          line_type: 'invalid',
          carrier: null,
          ported: false,
          is_disposable_voip: false,
          risk_score: 100
        };
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'X-Credits-Remaining': String(100 - phones.length)
      });
      res.end(JSON.stringify({ summary: { total: phones.length }, results }));
    });
    return;
  }
  res.writeHead(404).end();
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bpv-cli-test-'));

try {
  const inCsv = path.join(tmpRoot, 'leads.csv');
  const outCsv = path.join(tmpRoot, 'clean.csv');
  const rejCsv = path.join(tmpRoot, 'dropped.csv');
  const sumJson = path.join(tmpRoot, 'summary.json');
  const sumJson2 = path.join(tmpRoot, 'summary2.json');
  fs.writeFileSync(inCsv, sampleCsv, 'utf8');

  const envWithIsolatedHome = {
    ...process.env,
    HOME: tmpRoot,
    USERPROFILE: tmpRoot,
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
    HTTP_PROXY: '',
    HTTPS_PROXY: '',
    http_proxy: '',
    https_proxy: '',
    BPV_API_KEY: 'bpv_live_mock_unit_test_key',
    BPV_BASE_URL: `http://127.0.0.1:${port}`
  };

  await execFileAsync(
    process.execPath,
    [
      cliEntry,
      'clean',
      inCsv,
      '-o',
      outCsv,
      '--rejected',
      rejCsv,
      '--json-summary',
      sumJson,
      '--drop-voip',
      '--mobiles-only',
      '--drop-duplicates',
      '-y'
    ],
    { env: envWithIsolatedHome, encoding: 'utf8' }
  );

  assert.equal(batchCalls, 1, 'Expected 1 batch API call on cold run');
  assert.match(lastIdemKey, /^cli-[0-9a-f]{14}-c0-[0-9a-f]{16}$/, 'Expected deterministic SHA-256 Idempotency-Key');

  const sum1 = JSON.parse(fs.readFileSync(sumJson, 'utf8'));
  assert.equal(sum1.phone_column, 'contact_phone');
  assert.equal(sum1.counts.total_rows, 6);
  assert.equal(sum1.counts.blank_rows, 1);
  assert.equal(sum1.counts.kept_rows, 1, 'Only unique physical mobile row should survive --drop-voip --mobiles-only --drop-duplicates');
  assert.equal(sum1.counts.dropped_rows, 5);
  assert.equal(sum1.counts.duplicates_flagged, 1);

  const cleanRows = parseDelimitedTable(fs.readFileSync(outCsv, 'utf8'), ',');
  assert.equal(cleanRows.length, 2); // header + 1 clean mobile row
  assert.equal(cleanRows[1][0], 'Acme, Inc.');
  assert.equal(cleanRows[1][4], '+14158586273');
  assert.equal(cleanRows[1][12], 'SEND_SMS');

  // Second pass: verify 30-day local cache resolves 100% of rows with 0 network batch calls!
  const outCsv2 = path.join(tmpRoot, 'clean2.csv');
  await execFileAsync(
    process.execPath,
    [cliEntry, 'clean', inCsv, '-o', outCsv2, '--json-summary', sumJson2, '--drop-voip', '--mobiles-only', '-y'],
    { env: envWithIsolatedHome, encoding: 'utf8' }
  );
  const sum2 = JSON.parse(fs.readFileSync(sumJson2, 'utf8'));
  assert.equal(batchCalls, 1, 'Second pass within 30 days should hit local disk cache with 0 API batch calls');
  assert.equal(sum2.billing.net_api_lookups, 0);
  assert.ok(sum2.billing.cache_30d_hits_free >= 4);
  console.log('[PASS] CLI clean pipeline, column auto-detect, filters & 30d $0 local cache replay verified');
} finally {
  server.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
