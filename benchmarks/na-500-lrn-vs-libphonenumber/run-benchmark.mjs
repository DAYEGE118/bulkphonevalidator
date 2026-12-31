#!/usr/bin/env node
/**
 * Reproducible North American Phone Validation Benchmark Runner
 * Compares 3 layers on any CSV/TXT list of US & Canada (+1) phone numbers:
 *   1. libphonenumber-js/max (Google static regex & metadata library)
 *   2. Static NANPA/CNAC Original Block Table (BulkPhoneValidator sandbox bpv_test_ mode, lrn_checked=false)
 *   3. Live NPAC LRN Real-Time Carrier & Porting API (BulkPhoneValidator bpv_live_ mode, live_npac_lrn)
 *
 * Usage:
 *   BPV_LIVE_KEY=bpv_live_xxx BPV_TEST_KEY=bpv_test_xxx node run-benchmark.mjs --input phones.csv --out results-redacted.csv
 *   (If BPV_TEST_KEY is omitted, pass --sandbox-email you@company.com to auto-mint a $0 bpv_test_ key.)
 *
 * Privacy:
 *   Output CSV redacts the final 4 subscriber digits (+1-NPA-NXX-XXXX) by default so no PII is written to disk.
 *   Pass --no-redact only for private internal QA.
 */

import fs from 'node:fs';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

const API_BASE = process.env.BPV_API_BASE || 'https://api.bulkphonevalidator.com';

function parseArgs(argv) {
  const args = { input: null, out: 'results-redacted.csv', summary: 'summary.json', redact: true, concurrency: 4, defaultCountry: 'US', sandboxEmail: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input' || a === '-i') args.input = argv[++i];
    else if (a === '--out' || a === '-o') args.out = argv[++i];
    else if (a === '--summary') args.summary = argv[++i];
    else if (a === '--concurrency') args.concurrency = Math.max(1, Math.min(10, Number(argv[++i]) || 4));
    else if (a === '--default-country') args.defaultCountry = String(argv[++i] || 'US').toUpperCase();
    else if (a === '--sandbox-email') args.sandboxEmail = argv[++i];
    else if (a === '--no-redact') args.redact = false;
  }
  return args;
}

function redactPhone(raw, e164, enabled) {
  if (!enabled) return raw;
  if (e164 && /^\+1\d{10}$/.test(e164)) return `+1-${e164.slice(2, 5)}-${e164.slice(5, 8)}-XXXX`;
  const d = String(raw).replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) return `+1-${d.slice(1, 4)}-${d.slice(4, 7)}-XXXX`;
  if (d.length === 10) return `+1-${d.slice(0, 3)}-${d.slice(3, 6)}-XXXX`;
  if (d.length >= 7) return String(raw).slice(0, -4) + 'XXXX';
  return String(raw);
}

function classifySmsAction(r) {
  if (!r || !r.valid) return 'DROP_INVALID';
  if (r.is_disposable_voip || r.line_type === 'voip') return 'BLOCK_VOIP';
  if (r.line_type === 'mobile') return 'SEND_SMS';
  return 'VOICE_ONLY';
}

function csvEsc(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function quantile(arr, q) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.floor((s.length - 1) * q))].toFixed(1));
}

async function mintSandboxKey(email) {
  const res = await fetch(`${API_BASE}/v1/auth/sandbox-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, client: 'benchmark_script' })
  });
  const json = await res.json();
  if (!res.ok || !json.api_key) throw new Error(`Sandbox mint failed (${res.status}): ${JSON.stringify(json)}`);
  return json.api_key;
}

async function lookupOne(apiKey, phone, defaultCountry) {
  const t0 = performance.now();
  const res = await fetch(`${API_BASE}/v1/lookups`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'bpv-open-benchmark/1.0'
    },
    body: JSON.stringify({ phone, default_country: defaultCountry })
  });
  const ms = performance.now() - t0;
  const data = await res.json();
  if (res.status === 429) {
    const waitMs = Math.max(1100, Number(res.headers.get('retry-after') || 1) * 1000);
    await new Promise((r) => setTimeout(r, waitMs));
    return lookupOne(apiKey, phone, defaultCountry);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for lookup: ${JSON.stringify(data)}`);
  return { ms, data };
}

function loadInputRows(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('Input file is empty');
  const firstLower = lines[0].toLowerCase();
  const hasHeader = firstLower.includes('phone') || firstLower.includes('number') || firstLower.includes('cohort');
  const start = hasHeader ? 1 : 0;
  return lines.slice(start).map((line, i) => {
    const parts = line.split(',');
    const raw = parts[0].replace(/^"|"$/g, '').trim();
    const cohort = parts[1] ? parts[1].replace(/^"|"$/g, '').trim() : 'custom';
    return { row_id: i + 1, raw, cohort };
  });
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.input) {
    console.error('Usage: BPV_LIVE_KEY=bpv_live_xxx [BPV_TEST_KEY=bpv_test_xxx | --sandbox-email you@co.com] node run-benchmark.mjs --input phones.csv');
    process.exit(1);
  }

  let testKey = process.env.BPV_TEST_KEY || '';
  const liveKey = process.env.BPV_LIVE_KEY || '';
  if (!testKey && args.sandboxEmail) {
    testKey = await mintSandboxKey(args.sandboxEmail);
  }
  if (!liveKey) {
    console.error('Missing BPV_LIVE_KEY environment variable (claim 100 free live checks at https://bulkphonevalidator.com/account).');
    process.exit(1);
  }

  const inputs = loadInputRows(args.input);
  console.log(`Loaded ${inputs.length} phone rows from ${args.input}`);

  const rows = [];
  for (const item of inputs) {
    // 1. Offline libphonenumber-js/max
    let p = null;
    try {
      p = /^\+/.test(item.raw)
        ? parsePhoneNumberFromString(item.raw)
        : parsePhoneNumberFromString(item.raw, args.defaultCountry);
    } catch (_) {}
    const lpValid = Boolean(p && p.isValid());
    const lpType = lpValid ? (p.getType() || 'UNKNOWN') : 'INVALID';

    // 2. Optional Static NANPA/CNAC Original Block baseline (bpv_test_)
    const st = testKey ? (await lookupOne(testKey, item.raw, args.defaultCountry)).data : null;

    // 3. Live NPAC LRN Lookup (bpv_live_)
    const lvRes = await lookupOne(liveKey, item.raw, args.defaultCountry);
    const lv = lvRes.data;

    const e164 = lv.e164_format || (st && st.e164_format) || '';
    const carrierChanged = Boolean(st && st.valid && lv.valid && st.carrier && lv.carrier && st.carrier !== lv.carrier);
    const lineTypeChanged = Boolean(st && st.valid && lv.valid && st.line_type && lv.line_type && st.line_type !== lv.line_type);

    rows.push({
      row_id: item.row_id,
      cohort: item.cohort,
      redacted_number: redactPhone(item.raw, e164, args.redact),
      npa_nxx: /^\+1\d{10}$/.test(e164) ? e164.slice(2, 8) : '',
      country: lv.country || '',
      region: lv.region || '',
      lp_valid: lpValid,
      lp_type: lpType,
      static_valid: st ? Boolean(st.valid) : '',
      static_line_type: st ? (st.line_type || '') : '',
      static_carrier: st ? (st.carrier || '') : '',
      live_valid: Boolean(lv.valid),
      live_invalid_reason: lv.invalid_reason || '',
      live_line_type: lv.line_type || '',
      live_carrier: lv.carrier || '',
      live_lrn_ported: Boolean(lv.ported),
      carrier_changed_vs_static: carrierChanged,
      line_type_changed_vs_static: lineTypeChanged,
      live_disposable_voip: Boolean(lv.is_disposable_voip),
      live_voip_risk_score: Number(lv.risk_score ?? 0),
      live_sms_action: classifySmsAction(lv),
      live_lookup_source: lv.lookup_source || '',
      live_latency_ms: Number(lvRes.ms.toFixed(1))
    });
  }

  const headers = Object.keys(rows[0]);
  const csvOut = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEsc(r[h])).join(','))].join('\n') + '\n';
  fs.writeFileSync(args.out, csvOut, 'utf8');

  const liveLats = rows.filter((r) => r.live_lookup_source === 'live_npac_lrn').map((r) => r.live_latency_ms);
  const summary = {
    total_rows: rows.length,
    lp_valid: rows.filter((r) => r.lp_valid).length,
    lp_ambiguous_fixed_or_mobile: rows.filter((r) => r.lp_type === 'FIXED_LINE_OR_MOBILE').length,
    live_valid: rows.filter((r) => r.live_valid).length,
    live_mobile: rows.filter((r) => r.live_line_type === 'mobile').length,
    live_landline: rows.filter((r) => r.live_line_type === 'landline').length,
    live_voip: rows.filter((r) => r.live_line_type === 'voip').length,
    live_disposable_voip: rows.filter((r) => r.live_disposable_voip).length,
    live_lrn_ported: rows.filter((r) => r.live_lrn_ported).length,
    carrier_changed_vs_static: rows.filter((r) => r.carrier_changed_vs_static).length,
    line_type_changed_vs_static: rows.filter((r) => r.line_type_changed_vs_static).length,
    live_latency_p50_ms: quantile(liveLats, 0.5),
    live_latency_p95_ms: quantile(liveLats, 0.95)
  };
  fs.writeFileSync(args.summary, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log('Benchmark complete:', JSON.stringify(summary, null, 2));
}

main().catch((err) => { console.error(err); process.exit(1); });
