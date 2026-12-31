#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { BulkPhoneValidatorClient, BulkPhoneValidatorError, SDK_VERSION } from './index.js';

const CONFIG_DIR = path.join(os.homedir(), '.bulkphonevalidator');
const CREDENTIALS_PATH = path.join(CONFIG_DIR, 'credentials.json');
const CACHE_PATH = path.join(CONFIG_DIR, 'cache-v1.json');

const PHONE_HEADER_PATTERNS = [
  /^(phone|phone_?number|phonenumber|mobile|mobile_?phone|cell|cell_?phone|telephone|tel|contact_?phone|lead_?phone|primary_?phone|sms_?phone|e164|e\.164|number)$/i,
  /(phone|mobile|cell|tel|e164|whatsapp|sms)/i
];

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex');
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRateUsdPerRecord(count) {
  if (count >= 1000000) return 0.0031;
  if (count >= 250000) return 0.0033;
  return 0.0035;
}

function normalizePhoneCacheKey(raw, country) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return `${country}:raw:${trimmed.toLowerCase()}`;
  return `${country}:${hasPlus ? '+' : ''}${digits}`;
}

function looksLikePhoneCell(val) {
  const s = String(val || '').trim();
  if (!s || s.length > 32) return false;
  if (/[a-zA-Z]{4,}/.test(s) && !/\b(ext|x)\b/i.test(s)) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return false; // ISO date
  const digits = s.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15 && /^[\d+\-().\s/xextEXT]+$/.test(s);
}

function detectDelimiter(text, filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.tsv' || ext === '.tab') return '\t';
  const firstLine = (text.split(/\r?\n/)[0] || '').trim();
  const tabs = (firstLine.match(/\t/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  const semis = (firstLine.match(/;/g) || []).length;
  if (tabs > commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > 0 && commas === 0) return ';';
  return ',';
}

export function parseDelimitedTable(rawText, delimiter = ',') {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Drop trailing completely empty EOF line created by trailing newline
  while (rows.length > 1 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }
  return rows;
}

export function serializeDelimitedTable(rows, delimiter = ',') {
  return (
    rows
      .map((row) =>
        row
          .map((val) => {
            const s = val == null ? '' : String(val);
            if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r')) {
              return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
          })
          .join(delimiter)
      )
      .join('\n') + '\n'
  );
}

function detectPhoneColumn(headers, dataRows, explicitCol) {
  if (explicitCol != null && String(explicitCol).trim() !== '') {
    const raw = String(explicitCol).trim();
    const exactIdx = headers.findIndex((h) => h.trim().toLowerCase() === raw.toLowerCase());
    if (exactIdx !== -1) return { index: exactIdx, name: headers[exactIdx], reason: '--column match' };
    if (/^\d+$/.test(raw)) {
      const n = Number(raw);
      if (n >= 0 && n < headers.length) return { index: n, name: headers[n], reason: '--column index' };
      if (n >= 1 && n <= headers.length) return { index: n - 1, name: headers[n - 1], reason: '--column 1-based index' };
    }
    throw new Error(`Column "${raw}" not found in headers: [${headers.join(', ')}]`);
  }

  for (const rx of PHONE_HEADER_PATTERNS) {
    const idx = headers.findIndex((h) => rx.test(String(h || '').trim()));
    if (idx !== -1) {
      return { index: idx, name: headers[idx], reason: 'header auto-detect' };
    }
  }

  const sample = dataRows.slice(0, 40);
  let bestIdx = 0;
  let bestScore = -1;
  for (let c = 0; c < headers.length; c++) {
    let nonEmpty = 0;
    let hits = 0;
    for (const r of sample) {
      const v = String(r[c] == null ? '' : r[c]).trim();
      if (!v) continue;
      nonEmpty += 1;
      if (looksLikePhoneCell(v)) hits += 1;
    }
    const score = nonEmpty > 0 ? hits / nonEmpty + Math.min(hits, 10) * 0.02 : 0;
    if (hits > 0 && score > bestScore) {
      bestScore = score;
      bestIdx = c;
    }
  }
  return { index: bestIdx, name: headers[bestIdx] || `Column_${bestIdx + 1}`, reason: 'digit-pattern auto-detect' };
}

function loadSavedApiKey() {
  try {
    if (!fs.existsSync(CREDENTIALS_PATH)) return '';
    const parsed = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
    return String(parsed.api_key || '').trim();
  } catch {
    return '';
  }
}

function saveApiKeyToDisk(apiKey, meta = {}) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  const payload = {
    api_key: String(apiKey).trim(),
    saved_at: new Date().toISOString(),
    ...meta
  };
  fs.writeFileSync(CREDENTIALS_PATH, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
}

function loadLocalCache(cacheDays) {
  if (!cacheDays || cacheDays <= 0) return new Map();
  try {
    if (!fs.existsSync(CACHE_PATH)) return new Map();
    const raw = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    const entries = (raw && raw.entries) || {};
    const cutoff = Date.now() - cacheDays * 86400 * 1000;
    const map = new Map();
    for (const [k, v] of Object.entries(entries)) {
      if (v && typeof v === 'object' && Number(v.ts || 0) >= cutoff && v.payload) {
        map.set(k, v);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

function saveLocalCache(cacheMap, cacheDays) {
  if (!cacheDays || cacheDays <= 0) return;
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
    const cutoff = Date.now() - cacheDays * 86400 * 1000;
    const entries = {};
    // Cap disk cache at 100,000 most recent entries to keep JSON fast
    const recent = [...cacheMap.entries()]
      .filter(([, v]) => v && Number(v.ts || 0) >= cutoff)
      .sort((a, b) => Number(b[1].ts || 0) - Number(a[1].ts || 0))
      .slice(0, 100000);
    for (const [k, v] of recent) entries[k] = v;
    const tmpPath = `${CACHE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ version: 1, updated_at: new Date().toISOString(), entries }), { mode: 0o600 });
    fs.renameSync(tmpPath, CACHE_PATH);
  } catch {
    // Non-fatal if home dir is read-only in sandboxed CI containers
  }
}

function classifySmsAction(r, isDuplicate) {
  if (isDuplicate) return 'DUPLICATE';
  if (!r || !r.valid) return 'DROP_INVALID';
  if (r.line_type === 'mobile' && !r.is_disposable_voip && Number(r.risk_score || 0) < 70) return 'SEND_SMS';
  if (r.line_type === 'voip' || r.is_disposable_voip || Number(r.risk_score || 0) >= 70) return 'REVIEW_VOIP';
  return 'SUPPRESS_SMS';
}

function evaluateRowFilter(r, isBlank, isDuplicate, opts) {
  if (isBlank) {
    if (opts.mobilesOnly || opts.dropInvalid) return { keep: false, reason: 'blank_phone' };
    return { keep: true, reason: null };
  }
  if (opts.dropDuplicates && isDuplicate) return { keep: false, reason: 'duplicate_phone' };
  if (!r || !r.valid) {
    if (opts.mobilesOnly || opts.dropInvalid) return { keep: false, reason: (r && r.invalid_reason) || 'invalid_number' };
    return { keep: true, reason: null };
  }
  if (opts.dropVoip && (r.line_type === 'voip' || r.is_disposable_voip)) {
    return { keep: false, reason: r.is_disposable_voip ? 'disposable_voip' : 'voip_line' };
  }
  if (opts.dropDisposable && r.is_disposable_voip) {
    return { keep: false, reason: 'disposable_voip' };
  }
  if (opts.dropLandline && r.line_type === 'landline') {
    return { keep: false, reason: 'landline' };
  }
  if (opts.mobilesOnly && r.line_type !== 'mobile') {
    return { keep: false, reason: `non_mobile_${r.line_type || 'unknown'}` };
  }
  if (opts.maxRisk != null && Number(r.risk_score || 0) > opts.maxRisk) {
    return { keep: false, reason: `risk_score_gt_${opts.maxRisk}` };
  }
  return { keep: true, reason: null };
}

function printHelp() {
  process.stdout.write(`BulkPhoneValidator Official CLI v${SDK_VERSION} (https://bulkphonevalidator.com)
Live North American NPAC LRN Porting, 3,066 Carrier OCNs & 0-100 VoIP Burner Risk

USAGE:
  npx -y bulkphonevalidator clean <input.csv|tsv> [options]
  npx -y bulkphonevalidator lookup "<phone>" [--country US] [--json]
  npx -y bulkphonevalidator balance [--json]
  npx -y bulkphonevalidator sandbox-key <work@company.com>

EXAMPLES:
  # Scrub a CSV in 1 line: keep clean mobile numbers, drop VoIP/TextNow burners & landlines
  npx -y bulkphonevalidator clean leads.csv -o clean.csv --drop-voip --mobiles-only

  # Non-interactive CI/CD run with explicit column, rejected audit CSV & JSON summary
  BPV_API_KEY=bpv_live_xxx npx -y bulkphonevalidator clean leads.csv -o clean.csv \\
    --rejected dropped.csv --column phone --drop-voip --drop-invalid --drop-duplicates -y

  # Zero-signup $0 sandbox test run (auto-mints & caches a bpv_test_ key)
  npx -y bulkphonevalidator clean sample.csv --sandbox-email dev@yourcompany.com -y

CLEAN OPTIONS:
  -o, --output <file>         Output cleaned CSV/TSV path (default: <input>.clean.csv)
  --rejected <file>           Optional CSV capturing dropped rows + bpv_drop_reason
  -c, --column <name|index>   Phone column header name or index (auto-detected if omitted)
  --country <ISO2>            Default country code for national numbers (default: US)
  --mobiles-only              Keep only valid mobile rows (drops invalid, landline, VoIP, toll-free)
  --drop-voip                 Drop all VoIP & disposable burner numbers (TextNow, Onvoy, Google Voice)
  --drop-disposable           Drop only high-turnover disposable VoIP burners (keep fixed enterprise VoIP)
  --drop-landline             Drop copper/fixed landline rows
  --drop-invalid              Drop unassigned exchanges, fictional 555-01xx traps & malformed rows
  --drop-duplicates           Keep first occurrence of each canonical E.164 number, drop duplicates
  --max-risk <0-100>          Drop rows whose VoIP/fraud risk_score exceeds threshold (e.g. 69)
  --batch-size <1-1000>       Override batch chunk size (auto: 25 trial/sandbox, 500 funded live)
  --cache-days <days>         Local E.164 result cache TTL in days (default: 30; --no-cache disables)
  --api-key <bpv_key>         API key (or set BPV_API_KEY env var / ~/.bulkphonevalidator/credentials.json)
  --sandbox-email <email>     Auto-mint a $0 bpv_test_ sandbox key if no API key is configured
  --no-save-key               Do not persist auto-minted --sandbox-email key to ~/.bulkphonevalidator
  --json-summary <file>       Write machine-readable run summary JSON for CI/CD pipelines
  --dry-run                   Inspect file, show offline counts & exact USD quote without calling lookups
  -y, --yes                   Skip interactive confirmation prompt (recommended for CI/CD)

BILLING SAFETY GUARANTEE ($0.0035/lookup · 100 Free Live Checks at https://bulkphonevalidator.com/account):
  * $0 on blank spreadsheet rows, malformed 4xx requests, 429 rate limits, and 5xx server timeouts.
  * $0 on interrupted retries within 24h (deterministic file-hash Idempotency-Key replay).
  * $0 on repeat numbers cleaned on your machine within 30 days (built-in local E.164 disk cache).
`);
}

function parseCliArgs(argv) {
  const positionals = [];
  const opts = {
    output: null,
    rejected: null,
    column: null,
    country: 'US',
    mobilesOnly: false,
    dropVoip: false,
    dropDisposable: false,
    dropLandline: false,
    dropInvalid: false,
    dropDuplicates: false,
    maxRisk: null,
    batchSize: null,
    cacheDays: 30,
    apiKey: null,
    baseUrl: process.env.BPV_BASE_URL || 'https://api.bulkphonevalidator.com',
    sandboxEmail: null,
    saveKey: true,
    jsonSummary: null,
    dryRun: false,
    yes: false,
    json: false,
    help: false,
    version: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-v' || a === '--version') opts.version = true;
    else if (a === '-y' || a === '--yes') opts.yes = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--mobiles-only') opts.mobilesOnly = true;
    else if (a === '--drop-voip') opts.dropVoip = true;
    else if (a === '--drop-disposable') opts.dropDisposable = true;
    else if (a === '--drop-landline') opts.dropLandline = true;
    else if (a === '--drop-invalid') opts.dropInvalid = true;
    else if (a === '--drop-duplicates') opts.dropDuplicates = true;
    else if (a === '--no-cache') opts.cacheDays = 0;
    else if (a === '--no-save-key') opts.saveKey = false;
    else if (a === '-o' || a === '--output') opts.output = argv[++i];
    else if (a.startsWith('--output=')) opts.output = a.split('=').slice(1).join('=');
    else if (a === '--rejected') opts.rejected = argv[++i];
    else if (a.startsWith('--rejected=')) opts.rejected = a.split('=').slice(1).join('=');
    else if (a === '-c' || a === '--column') opts.column = argv[++i];
    else if (a.startsWith('--column=')) opts.column = a.split('=').slice(1).join('=');
    else if (a === '--country') opts.country = String(argv[++i] || 'US').toUpperCase();
    else if (a.startsWith('--country=')) opts.country = String(a.split('=')[1] || 'US').toUpperCase();
    else if (a === '--max-risk') opts.maxRisk = Number(argv[++i]);
    else if (a.startsWith('--max-risk=')) opts.maxRisk = Number(a.split('=')[1]);
    else if (a === '--batch-size') opts.batchSize = Number(argv[++i]);
    else if (a.startsWith('--batch-size=')) opts.batchSize = Number(a.split('=')[1]);
    else if (a === '--cache-days') opts.cacheDays = Number(argv[++i]);
    else if (a.startsWith('--cache-days=')) opts.cacheDays = Number(a.split('=')[1]);
    else if (a === '--api-key') opts.apiKey = argv[++i];
    else if (a.startsWith('--api-key=')) opts.apiKey = a.split('=').slice(1).join('=');
    else if (a === '--base-url') opts.baseUrl = argv[++i];
    else if (a.startsWith('--base-url=')) opts.baseUrl = a.split('=').slice(1).join('=');
    else if (a === '--sandbox-email') opts.sandboxEmail = argv[++i];
    else if (a.startsWith('--sandbox-email=')) opts.sandboxEmail = a.split('=').slice(1).join('=');
    else if (a === '--json-summary') opts.jsonSummary = argv[++i];
    else if (a.startsWith('--json-summary=')) opts.jsonSummary = a.split('=').slice(1).join('=');
    else if (a.startsWith('-')) throw new Error(`Unknown flag: ${a}. Run with --help for usage.`);
    else positionals.push(a);
  }
  return { positionals, opts };
}

async function resolveClientWithKey(opts) {
  let key = String(opts.apiKey || process.env.BPV_API_KEY || loadSavedApiKey() || '').trim();
  const client = new BulkPhoneValidatorClient({
    apiKey: key,
    baseUrl: opts.baseUrl,
    clientHeader: `bulkphonevalidator-cli/${SDK_VERSION}`,
    maxRetries: 3
  });

  if (!key && opts.sandboxEmail) {
    const minted = await client.provisionSandboxKey(opts.sandboxEmail, {
      activate: true,
      client: 'cli_clean',
      attribution: { source: 'cli_clean', landing_page: '/cli' }
    });
    if (opts.saveKey && minted && minted.api_key) {
      saveApiKeyToDisk(minted.api_key, { mode: 'test', email: opts.sandboxEmail });
    }
    process.stderr.write(
      `[BPV] Minted $0 sandbox key (${minted.key_prefix || 'bpv_test_'}...) for ${opts.sandboxEmail}${opts.saveKey ? ` -> saved to ${CREDENTIALS_PATH}` : ''}\n`
    );
    return client;
  }

  if (!key && process.stdin.isTTY && !opts.yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try {
      const ans = (
        await rl.question(
          '[BPV] No BPV_API_KEY found. Paste a bpv_live_/bpv_test_ key, or enter your work email for an instant $0 sandbox key: '
        )
      ).trim();
      if (ans.startsWith('bpv_')) {
        client.setApiKey(ans);
        if (opts.saveKey) saveApiKeyToDisk(ans);
        return client;
      }
      if (ans.includes('@')) {
        const minted = await client.provisionSandboxKey(ans, {
          activate: true,
          client: 'cli_clean',
          attribution: { source: 'cli_clean', landing_page: '/cli' }
        });
        if (opts.saveKey && minted && minted.api_key) {
          saveApiKeyToDisk(minted.api_key, { mode: 'test', email: ans });
        }
        process.stderr.write(`[BPV] Activated $0 sandbox key (${minted.key_prefix || 'bpv_test_'}...)\n`);
        return client;
      }
    } finally {
      rl.close();
    }
  }

  if (!client.apiKey) {
    throw new BulkPhoneValidatorError(
      'No API key configured. Set BPV_API_KEY=bpv_live_..., pass --sandbox-email you@company.com for a $0 test key, or claim 100 free live checks at https://bulkphonevalidator.com/account?tab=signup',
      { code: 'missing_api_key' }
    );
  }
  return client;
}

function renderProgressBar(done, total, stats, creditsRem) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 100;
  const width = 22;
  const filled = Math.round((pct / 100) * width);
  const bar = `${'#'.repeat(filled)}${'-'.repeat(width - filled)}`;
  const credTxt = creditsRem != null ? ` | rem:${creditsRem}` : '';
  return `[${bar}] ${String(pct).padStart(3)}% (${done}/${total}) mob:${stats.mobile} voip:${stats.voip} land:${stats.landline} inv:${stats.invalid}${credTxt}`;
}

async function runCleanCommand(inputPath, opts) {
  if (!inputPath) {
    throw new Error('Missing input CSV/TSV file. Example: npx bulkphonevalidator clean leads.csv -o clean.csv --drop-voip');
  }
  const absIn = path.resolve(inputPath);
  if (!fs.existsSync(absIn)) {
    throw new Error(`Input file not found: ${absIn}`);
  }

  const ext = path.extname(absIn) || '.csv';
  const defaultOut = path.join(path.dirname(absIn), `${path.basename(absIn, ext)}.clean${ext}`);
  const absOut = path.resolve(opts.output || defaultOut);
  if (absOut === absIn) {
    throw new Error('Output path must differ from input path to protect your original file.');
  }

  const rawText = fs.readFileSync(absIn, 'utf8');
  const delimiter = detectDelimiter(rawText, absIn);
  const table = parseDelimitedTable(rawText, delimiter);
  if (table.length < 2) {
    throw new Error(`File "${inputPath}" has no data rows beneath the header row.`);
  }

  const headers = table[0];
  const dataRows = table.slice(1);
  const colInfo = detectPhoneColumn(headers, dataRows, opts.column);

  const localCache = loadLocalCache(opts.cacheDays);
  const resultsByNormKey = new Map();
  const uniqueToFetch = [];
  let blankRows = 0;
  let cacheHits = 0;
  let inFileDuplicates = 0;

  const rowNormKeys = new Array(dataRows.length);
  for (let i = 0; i < dataRows.length; i++) {
    const rawCell = String(dataRows[i][colInfo.index] == null ? '' : dataRows[i][colInfo.index]).trim();
    if (!rawCell) {
      blankRows += 1;
      rowNormKeys[i] = '';
      continue;
    }
    const normKey = normalizePhoneCacheKey(rawCell, opts.country);
    rowNormKeys[i] = normKey;
    if (resultsByNormKey.has(normKey)) {
      inFileDuplicates += 1;
      continue;
    }
    const cached = localCache.get(normKey);
    if (cached && cached.payload) {
      resultsByNormKey.set(normKey, cached.payload);
      cacheHits += 1;
    } else {
      resultsByNormKey.set(normKey, null);
      uniqueToFetch.push({ normKey, rawPhone: rawCell });
    }
  }

  const nonEmptyRows = dataRows.length - blankRows;
  let acct = null;
  let client = null;

  if (uniqueToFetch.length > 0 || !opts.dryRun) {
    client = await resolveClientWithKey(opts);
    try {
      acct = await client.getAccountBalance();
    } catch (err) {
      if (opts.dryRun && err.code === 'missing_api_key') {
        acct = null;
      } else {
        throw err;
      }
    }
  }

  const keyMode = (acct && acct.api_key && acct.api_key.mode) || (client && client.apiKey.startsWith('bpv_test_') ? 'test' : 'live');
  const tier = (acct && acct.tier) || 'trial';
  const rpsLimit = Number((acct && acct.api_key && acct.api_key.rps_limit) || (keyMode === 'test' ? 1 : tier === 'funded' ? 30 : 5));
  const freeRem = Number((acct && acct.wallet && acct.wallet.free_checks_remaining) ?? (acct && acct.credits_balance) ?? 0);
  const walletUsd = (acct && acct.wallet && acct.wallet.wallet_balance_usd) || '0.00';

  const netLookups = uniqueToFetch.length;
  const rateUsd = getRateUsdPerRecord(netLookups);
  const freeApplied = keyMode === 'test' ? 0 : Math.min(freeRem, netLookups);
  const paidLookups = keyMode === 'test' ? 0 : Math.max(0, netLookups - freeApplied);
  const estChargeUsd = keyMode === 'test' ? 0 : paidLookups * rateUsd;

  const maxAllowedBatch = tier === 'trial' ? 25 : 1000;
  const defaultBatch = tier === 'trial' ? 25 : 500;
  const batchSize = Math.max(1, Math.min(maxAllowedBatch, Number(opts.batchSize || defaultBatch)));

  process.stderr.write(`\n=== BulkPhoneValidator CLI Pre-Flight Quote ===
  Input file       : ${absIn} (${dataRows.length.toLocaleString()} rows)
  Phone column     : "${colInfo.name}" (col #${colInfo.index + 1}, ${colInfo.reason})
  Default country  : ${opts.country}
  Blank skipped    : ${blankRows.toLocaleString()} ($0.00)
  30d local cache  : ${cacheHits.toLocaleString()} ($0.00)
  In-file reused   : ${inFileDuplicates.toLocaleString()} ($0.00)
  Net API lookups  : ${netLookups.toLocaleString()} (batch size ${batchSize}, ${rpsLimit} req/s ${keyMode.toUpperCase()} key)
  Account balance  : ${freeRem.toLocaleString()} free checks + $${walletUsd} prepaid USD
  Estimated charge : ${
    keyMode === 'test'
      ? '$0.00 (Sandbox bpv_test_ mode)'
      : `$${estChargeUsd.toFixed(4)} (${freeApplied.toLocaleString()} free + ${paidLookups.toLocaleString()} x $${rateUsd.toFixed(4)})`
  }
  Billing safety   : $0 on blank rows, 4xx/5xx errors, 24h Idempotency-Key retries & 30d local cache
===============================================\n`);

  if (opts.dryRun) {
    process.stderr.write('[BPV] --dry-run complete. Zero API lookup calls executed.\n');
    return;
  }

  if (keyMode === 'live' && estChargeUsd > Number(walletUsd) + 1e-6) {
    throw new BulkPhoneValidatorError(
      `Insufficient prepaid balance: estimated $${estChargeUsd.toFixed(2)} required after ${freeApplied} free checks, but wallet has $${walletUsd}. Top up from $10 at https://bulkphonevalidator.com/account`,
      { status: 402, code: 'insufficient_credits' }
    );
  }

  if (keyMode === 'live' && estChargeUsd > 0 && !opts.yes && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try {
      const confirm = (await rl.question(`Proceed with cleaning ${netLookups.toLocaleString()} numbers (~$${estChargeUsd.toFixed(2)})? [Y/n] `)).trim();
      if (confirm && !/^y(es)?$/i.test(confirm)) {
        process.stderr.write('[BPV] Aborted by user. $0.00 charged.\n');
        process.exitCode = 1;
        return;
      }
    } finally {
      rl.close();
    }
  }

  const fileFingerprint = sha256Hex(`${path.basename(absIn)}:${dataRows.length}:${nonEmptyRows}:${opts.country}`).slice(0, 14);
  const liveStats = { mobile: 0, voip: 0, disposable_voip: 0, landline: 0, toll_free: 0, invalid: 0, idempotentReplays: 0 };
  const startedAt = Date.now();
  let processedNet = 0;

  for (let offset = 0; offset < uniqueToFetch.length; offset += batchSize) {
    const slice = uniqueToFetch.slice(offset, offset + batchSize);
    const phones = slice.map((item) => item.rawPhone);
    const chunkIdx = Math.floor(offset / batchSize);
    const chunkHash = sha256Hex(phones.join('\n')).slice(0, 16);
    const idemKey = `cli-${fileFingerprint}-c${chunkIdx}-${chunkHash}`;

    const reqStart = Date.now();
    const resp = await client.validateBatch(phones, { defaultCountry: opts.country, idempotencyKey: idemKey });
    if (client.lastRateMeta && client.lastRateMeta.idempotentReplayed) {
      liveStats.idempotentReplays += 1;
    }

    const nowTs = Date.now();
    for (let j = 0; j < slice.length; j++) {
      const r = (resp && resp.results && resp.results[j]) || { valid: false, invalid_reason: 'empty_result', line_type: 'invalid' };
      resultsByNormKey.set(slice[j].normKey, r);
      localCache.set(slice[j].normKey, { ts: nowTs, payload: r });
      if (r.e164_format) {
        localCache.set(normalizePhoneCacheKey(r.e164_format, opts.country), { ts: nowTs, payload: r });
      }
      if (!r.valid) liveStats.invalid += 1;
      else if (r.line_type === 'mobile') liveStats.mobile += 1;
      else if (r.line_type === 'voip') {
        liveStats.voip += 1;
        if (r.is_disposable_voip) liveStats.disposable_voip += 1;
      } else if (r.line_type === 'landline') liveStats.landline += 1;
      else if (r.line_type === 'toll_free') liveStats.toll_free += 1;
    }

    processedNet += slice.length;
    const line = renderProgressBar(
      processedNet,
      uniqueToFetch.length,
      liveStats,
      client.lastRateMeta ? client.lastRateMeta.creditsRemaining : null
    );
    if (process.stderr.isTTY) {
      process.stderr.write(`\r${line}`);
    } else {
      process.stderr.write(`${line}\n`);
    }

    if (offset + batchSize < uniqueToFetch.length && rpsLimit <= 5) {
      const minIntervalMs = rpsLimit <= 1 ? 1060 : Math.ceil(1000 / rpsLimit) + 40;
      const elapsed = Date.now() - reqStart;
      if (elapsed < minIntervalMs) await sleepMs(minIntervalMs - elapsed);
    }
  }
  if (uniqueToFetch.length > 0 && process.stderr.isTTY) process.stderr.write('\n');

  saveLocalCache(localCache, opts.cacheDays);

  const appendedCols = [
    'bpv_e164',
    'bpv_valid',
    'bpv_line_type',
    'bpv_carrier',
    'bpv_ported',
    'bpv_disposable_voip',
    'bpv_risk_score',
    'bpv_quiet_hours',
    'bpv_sms_action'
  ];
  const keptTable = [[...headers, ...appendedCols]];
  const rejectedTable = [[...headers, ...appendedCols, 'bpv_drop_reason']];

  const seenCanonical = new Set();
  const finalCounts = {
    total_rows: dataRows.length,
    blank_rows: blankRows,
    kept_rows: 0,
    dropped_rows: 0,
    duplicates_flagged: 0,
    mobile: 0,
    landline: 0,
    voip: 0,
    disposable_voip: 0,
    toll_free: 0,
    invalid: 0
  };

  for (let i = 0; i < dataRows.length; i++) {
    const origRow = headers.map((_, cIdx) => (dataRows[i][cIdx] == null ? '' : dataRows[i][cIdx]));
    const normKey = rowNormKeys[i];
    const isBlank = !normKey;
    const r = isBlank ? null : resultsByNormKey.get(normKey);

    const canonical = (r && r.e164_format) || normKey;
    let isDuplicate = false;
    if (!isBlank && canonical) {
      if (seenCanonical.has(canonical)) {
        isDuplicate = true;
        finalCounts.duplicates_flagged += 1;
      } else {
        seenCanonical.add(canonical);
      }
    }

    if (r) {
      if (!r.valid) finalCounts.invalid += 1;
      else if (r.line_type === 'mobile') finalCounts.mobile += 1;
      else if (r.line_type === 'landline') finalCounts.landline += 1;
      else if (r.line_type === 'voip') {
        finalCounts.voip += 1;
        if (r.is_disposable_voip) finalCounts.disposable_voip += 1;
      } else if (r.line_type === 'toll_free') finalCounts.toll_free += 1;
    }

    const enrichedCols = r
      ? [
          r.e164_format || '',
          r.valid ? 'true' : 'false',
          r.line_type || 'invalid',
          r.carrier || '',
          r.ported ? 'true' : 'false',
          r.is_disposable_voip ? 'true' : 'false',
          r.valid && r.risk_score != null ? String(r.risk_score) : r.risk_score != null ? String(r.risk_score) : '',
          r.quiet_hours_local || '',
          classifySmsAction(r, isDuplicate)
        ]
      : ['', '', '', '', '', '', '', '', 'BLANK'];

    const decision = evaluateRowFilter(r, isBlank, isDuplicate, opts);
    if (decision.keep) {
      keptTable.push([...origRow, ...enrichedCols]);
      finalCounts.kept_rows += 1;
    } else {
      rejectedTable.push([...origRow, ...enrichedCols, decision.reason || 'filtered']);
      finalCounts.dropped_rows += 1;
    }
  }

  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, serializeDelimitedTable(keptTable, delimiter), 'utf8');

  let absRejected = null;
  if (opts.rejected) {
    absRejected = path.resolve(opts.rejected);
    fs.mkdirSync(path.dirname(absRejected), { recursive: true });
    fs.writeFileSync(absRejected, serializeDelimitedTable(rejectedTable, delimiter), 'utf8');
  }

  const elapsedMs = Date.now() - startedAt;
  const summaryPayload = {
    ok: true,
    cli_version: SDK_VERSION,
    input_file: absIn,
    output_file: absOut,
    rejected_file: absRejected,
    phone_column: colInfo.name,
    default_country: opts.country,
    key_mode: keyMode,
    elapsed_ms: elapsedMs,
    billing: {
      net_api_lookups: netLookups,
      cache_30d_hits_free: cacheHits,
      in_file_reused_free: inFileDuplicates,
      blank_rows_free: blankRows,
      idempotent_replays_free: liveStats.idempotentReplays,
      credits_remaining: client && client.lastRateMeta ? client.lastRateMeta.creditsRemaining : null
    },
    counts: finalCounts
  };

  if (opts.jsonSummary) {
    const absJson = path.resolve(opts.jsonSummary);
    fs.mkdirSync(path.dirname(absJson), { recursive: true });
    fs.writeFileSync(absJson, JSON.stringify(summaryPayload, null, 2) + '\n', 'utf8');
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify(summaryPayload, null, 2) + '\n');
  } else {
    process.stdout.write(
      `Done in ${(elapsedMs / 1000).toFixed(2)}s -> ${absOut}\n` +
        `  Kept: ${finalCounts.kept_rows.toLocaleString()} | Dropped: ${finalCounts.dropped_rows.toLocaleString()} | ` +
        `Mobile: ${finalCounts.mobile.toLocaleString()} | Landline: ${finalCounts.landline.toLocaleString()} | ` +
        `VoIP: ${finalCounts.voip.toLocaleString()} (${finalCounts.disposable_voip.toLocaleString()} disposable) | ` +
        `Invalid: ${finalCounts.invalid.toLocaleString()} | Duplicates: ${finalCounts.duplicates_flagged.toLocaleString()}\n` +
        (absRejected ? `  Rejected audit file: ${absRejected}\n` : '')
    );
  }
}

async function main() {
  const { positionals, opts } = parseCliArgs(process.argv.slice(2));
  if (opts.version) {
    process.stdout.write(`bulkphonevalidator v${SDK_VERSION}\n`);
    return;
  }
  const cmd = (positionals[0] || '').toLowerCase();
  if (opts.help || !cmd || cmd === 'help') {
    printHelp();
    return;
  }

  if (cmd === 'clean' || cmd === 'scrub') {
    await runCleanCommand(positionals[1], opts);
    return;
  }

  if (cmd === 'lookup' || cmd === 'check') {
    const phone = positionals[1];
    if (!phone) throw new Error('Provide a phone number. Example: npx bulkphonevalidator lookup "(415) 858-6273"');
    const client = await resolveClientWithKey(opts);
    const res = await client.validatePhone(phone, { defaultCountry: opts.country });
    if (opts.json) {
      process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    } else {
      process.stdout.write(
        `${res.e164_format || res.input} | valid:${res.valid} | type:${res.line_type} | carrier:${res.carrier || '-'} | ported:${res.ported} | risk:${res.risk_score}/100${res.is_disposable_voip ? ' (DISPOSABLE VOIP)' : ''}\n`
      );
    }
    return;
  }

  if (cmd === 'balance' || cmd === 'account') {
    const client = await resolveClientWithKey(opts);
    const acct = await client.getAccountBalance();
    process.stdout.write(JSON.stringify(acct, null, 2) + '\n');
    return;
  }

  if (cmd === 'sandbox-key' || cmd === 'init') {
    const email = positionals[1] || opts.sandboxEmail;
    if (!email) throw new Error('Provide your work email. Example: npx bulkphonevalidator sandbox-key dev@yourcompany.com');
    const client = new BulkPhoneValidatorClient({
      baseUrl: opts.baseUrl,
      clientHeader: `bulkphonevalidator-cli/${SDK_VERSION}`
    });
    const data = await client.provisionSandboxKey(email, {
      activate: true,
      client: 'cli_clean',
      attribution: { source: 'cli_clean', landing_page: '/cli' }
    });
    if (opts.saveKey && data && data.api_key) {
      saveApiKeyToDisk(data.api_key, { mode: 'test', email });
    }
    process.stdout.write(JSON.stringify({ ...data, saved_to: opts.saveKey ? CREDENTIALS_PATH : null }, null, 2) + '\n');
    return;
  }

  if (cmd === 'cache-clear') {
    if (fs.existsSync(CACHE_PATH)) fs.unlinkSync(CACHE_PATH);
    process.stdout.write(`Cleared local 30-day CLI cache (${CACHE_PATH})\n`);
    return;
  }

  throw new Error(`Unknown command "${cmd}". Run "npx bulkphonevalidator --help" for usage.`);
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isExecutedDirectly()) {
  main().catch((err) => {
    if (err instanceof BulkPhoneValidatorError) {
      process.stderr.write(`[BPV Error ${err.status || err.code}] ${err.message}\n`);
      if (err.topupUrl) process.stderr.write(`  Top up from $10: ${err.topupUrl}\n`);
      if (err.signup100FreeUrl) process.stderr.write(`  Claim 100 free live checks: ${err.signup100FreeUrl}\n`);
      process.exit(err.status === 402 ? 3 : 2);
    }
    process.stderr.write(`[BPV Error] ${(err && err.message) || String(err)}\n`);
    process.exit(1);
  });
}
