#!/usr/bin/env node
/**
 * Offline CSV Verifier ($0, zero API key required)
 * Recomputes every benchmark statistic directly from results-500-redacted.csv
 * so any engineer or researcher can audit the published numbers locally.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = process.argv[2] || path.join(__dirname, 'results-500-redacted.csv');

function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

const lines = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
const headers = parseCsvLine(lines[0]);
const rows = lines.slice(1).map((l) => {
  const vals = parseCsvLine(l);
  const obj = {};
  headers.forEach((h, idx) => { obj[h] = vals[idx]; });
  return obj;
});

const isTrue = (v) => v === 'true';
const pct = (n, d) => d ? `${((n / d) * 100).toFixed(2)}%` : '0.00%';

const geo = rows.filter((r) => ['us_wireless_block', 'us_landline_block', 'us_voip_block', 'ca_nanpa_block'].includes(r.cohort) || r.sub_cohort === 'messy_crm_format');
const liveDips = rows.filter((r) => r.live_lookup_source === 'live_npac_lrn');
const lats = liveDips.map((r) => Number(r.live_latency_ms)).sort((a, b) => a - b);
const q = (p) => lats.length ? lats[Math.min(lats.length - 1, Math.floor((lats.length - 1) * p))] : 0;

const flips = {};
for (const r of rows) {
  if (isTrue(r.line_type_changed_vs_static)) {
    const k = `${r.static_line_type}->${r.live_line_type}`;
    flips[k] = (flips[k] || 0) + 1;
  }
}

console.log('=== Verified Offline Audit of results-500-redacted.csv ===');
console.log('Total rows:', rows.length);
console.log('libphonenumber-js valid:', rows.filter((r) => isTrue(r.lp_valid)).length);
console.log('libphonenumber-js ambiguous FIXED_LINE_OR_MOBILE:', rows.filter((r) => r.lp_type === 'FIXED_LINE_OR_MOBILE').length);
console.log('libphonenumber-js explicit MOBILE/FIXED_LINE/VOIP in NA:', rows.filter((r) => ['MOBILE', 'FIXED_LINE', 'VOIP'].includes(r.lp_type)).length);
console.log('libphonenumber-js false positives on vacant+555:', rows.filter((r) => r.cohort === 'unassigned_and_555_traps' && isTrue(r.lp_valid)).length, '/', rows.filter((r) => r.cohort === 'unassigned_and_555_traps').length);
console.log('libphonenumber-js failed on messy CRM formats:', rows.filter((r) => r.sub_cohort === 'messy_crm_format' && !isTrue(r.lp_valid)).length, '/', rows.filter((r) => r.sub_cohort === 'messy_crm_format').length);
console.log('Live NPAC LRN fresh dips:', liveDips.length);
console.log('Live NPAC LRN ported/pooled (geo cohort):', geo.filter((r) => isTrue(r.live_lrn_ported)).length, '/', geo.length, `(${pct(geo.filter((r) => isTrue(r.live_lrn_ported)).length, geo.length)})`);
console.log('Carrier diverged vs static NANPA block (geo):', geo.filter((r) => isTrue(r.carrier_changed_vs_static)).length, '/', geo.length, `(${pct(geo.filter((r) => isTrue(r.carrier_changed_vs_static)).length, geo.length)})`);
console.log('Line type flipped vs static NANPA block (geo):', geo.filter((r) => isTrue(r.line_type_changed_vs_static)).length, '/', geo.length, `(${pct(geo.filter((r) => isTrue(r.line_type_changed_vs_static)).length, geo.length)})`);
console.log('Line type flip breakdown:', flips);
console.log('Live disposable VoIP detected:', rows.filter((r) => isTrue(r.live_disposable_voip)).length);
console.log('Live latency (ms): p50=', q(0.5), 'p95=', q(0.95), 'p99=', q(0.99));
