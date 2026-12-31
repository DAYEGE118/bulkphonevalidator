'use strict';

/**
 * BulkPhoneValidator — Official Microsoft Excel Add-in (Shared Runtime v1.2.0)
 *
 * Features:
 * - 320px Taskpane Phone Column Scrubber with $0 Pre-Run Cost Quote & Clean_Mobiles tab export
 * - 6 Cached Excel Custom Functions (=BPV.VALIDATE, =BPV.LINETYPE, =BPV.CARRIER, =BPV.VOIPRISK, =BPV.E164, =BPV.SMSSAFE)
 * - 45ms Micro-Batch Coalescer (combines multi-row/multi-column formula evaluations into 1 /v1/lookups/batch request)
 * - 30-Day Local E.164 $0 Cache + 24-Hour SHA-256 Idempotency-Key + 1-Click =BPV.* Formula $0 Freeze Lock
 * - Zero third-party analytics, zero upstream telecom vendor disclosure
 */

(function () {
  const API_BASE = 'https://api.bulkphonevalidator.com';
  const CLIENT_HEADER = 'excel-addin/1.2.0';
  const SETTINGS_KEY = 'bpv_excel_settings_v1';
  const CACHE_KEY = 'bpv_excel_cache_v1';
  const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
  const CACHE_MAX_ENTRIES = 5000;
  const UNIT_RATE_USD = 0.0035;

  const OUTPUT_HEADERS = [
    'BPV_Clean_E164',
    'BPV_Line_Type',
    'BPV_Live_Carrier',
    'BPV_Ported',
    'BPV_VoIP_Risk_0_100',
    'BPV_TCPA_Quiet_Hours',
    'BPV_SMS_Action'
  ];

  // ---------------- Settings & 30-Day $0 Local Cache ----------------

  function readJsonStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonStorage(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function getSettings() {
    const s = readJsonStorage(SETTINGS_KEY, {});
    const apiKey = String(s.apiKey || '').trim();
    return {
      apiKey,
      defaultCountry: String(s.defaultCountry || 'US').toUpperCase(),
      email: String(s.email || '').trim(),
      mode: apiKey.startsWith('bpv_live_') ? 'live' : 'test',
      creditsRemaining: s.creditsRemaining != null ? Number(s.creditsRemaining) : null,
      walletUsd: s.walletUsd != null ? Number(s.walletUsd) : null,
      freeChecks: s.freeChecks != null ? Number(s.freeChecks) : null
    };
  }

  function saveSettings(patch) {
    const cur = getSettings();
    const next = { ...cur, ...patch };
    if (next.apiKey) {
      next.mode = String(next.apiKey).startsWith('bpv_live_') ? 'live' : 'test';
    }
    writeJsonStorage(SETTINGS_KEY, next);
    if (typeof OfficeRuntime !== 'undefined' && OfficeRuntime.storage) {
      try { OfficeRuntime.storage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch (_) {}
    }
    return next;
  }

  function normalizeCandidateKey(raw, defaultCountry) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    const hasPlus = s.startsWith('+');
    const digits = s.replace(/\D/g, '');
    if (!digits) return '';
    if (hasPlus) return '+' + digits;
    const cc = String(defaultCountry || 'US').toUpperCase();
    if ((cc === 'US' || cc === 'CA') && digits.length === 10) return '+1' + digits;
    if ((cc === 'US' || cc === 'CA') && digits.length === 11 && digits.startsWith('1')) return '+' + digits;
    return `${cc}:${digits}`;
  }

  function getValidCacheMap() {
    const raw = readJsonStorage(CACHE_KEY, {});
    const now = Date.now();
    const valid = {};
    for (const [k, entry] of Object.entries(raw)) {
      if (entry && entry.payload && (now - Number(entry.ts || 0)) < CACHE_TTL_MS) {
        valid[k] = entry;
      }
    }
    return valid;
  }

  function countCachedEntries() {
    const map = getValidCacheMap();
    const seen = new Set();
    for (const entry of Object.values(map)) {
      const e164 = entry.payload && (entry.payload.e164_format || entry.payload.input);
      if (e164) seen.add(e164);
    }
    return seen.size;
  }

  function readFromLocalCache(rawPhone, defaultCountry, keyMode) {
    const candKey = normalizeCandidateKey(rawPhone, defaultCountry);
    if (!candKey) return null;
    const map = getValidCacheMap();
    const modeTag = keyMode === 'live' ? 'live' : 'test';
    const hit = map[`${modeTag}|${candKey}`];
    if (!hit || !hit.payload) return null;
    return {
      ...hit.payload,
      input: String(rawPhone).trim(),
      _local_cache_hit: true
    };
  }

  function writeToLocalCache(items, defaultCountry, keyMode) {
    if (!Array.isArray(items) || !items.length) return;
    const map = getValidCacheMap();
    const modeTag = keyMode === 'live' ? 'live' : 'test';
    const now = Date.now();

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const clean = { ...item };
      delete clean._local_cache_hit;
      const candKey = normalizeCandidateKey(item.input || item.e164_format || '', defaultCountry);
      if (candKey) map[`${modeTag}|${candKey}`] = { ts: now, payload: clean };
      if (item.e164_format) map[`${modeTag}|${String(item.e164_format).trim()}`] = { ts: now, payload: clean };
    }

    const entries = Object.entries(map);
    if (entries.length > CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => Number(b[1].ts || 0) - Number(a[1].ts || 0));
      writeJsonStorage(CACHE_KEY, Object.fromEntries(entries.slice(0, CACHE_MAX_ENTRIES)));
    } else {
      writeJsonStorage(CACHE_KEY, map);
    }
  }

  function deriveAction(r) {
    if (!r || !r.valid || r.line_type === 'invalid') return 'DROP_INVALID';
    if (r.recommended_action) return String(r.recommended_action);
    if (r.is_disposable_voip || Number(r.risk_score || 0) >= 65) return 'BLOCK_DISPOSABLE';
    if (r.line_type === 'voip') return 'REVIEW_VOIP';
    if (r.line_type === 'landline' || r.line_type === 'toll_free') return 'VOICE_ONLY';
    return 'SEND_SMS';
  }

  async function sha256Hex(str) {
    const buf = new TextEncoder().encode(String(str));
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // ---------------- Live API Client & 45ms Formula Micro-Batch Coalescer ----------------

  async function provisionSandboxKey(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      throw new Error('Enter a valid work email address to mint a $0 sandbox key.');
    }
    const resp = await fetch(`${API_BASE}/v1/auth/sandbox-key`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-BPV-Client': CLIENT_HEADER
      },
      body: JSON.stringify({
        email: cleanEmail,
        client: 'excel_addin',
        attribution: {
          source: 'excel_addin',
          landing_page: '/excel-addin',
          utm: {
            utm_source: 'microsoft_appsource',
            utm_medium: 'excel_addin',
            utm_campaign: 'stage35_caller_source'
          }
        }
      })
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok || !body.api_key) {
      throw new Error(body.message || `Sandbox key provisioning failed (HTTP ${resp.status}).`);
    }
    return saveSettings({
      apiKey: body.api_key,
      email: body.email || cleanEmail,
      mode: 'test'
    });
  }

  async function verifyAccountKey(overrideKey) {
    const cur = getSettings();
    const apiKey = String(overrideKey || cur.apiKey || '').trim();
    if (!apiKey) throw new Error('Enter an API key or mint a $0 sandbox key first.');
    const resp = await fetch(`${API_BASE}/v1/account`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'X-BPV-Client': CLIENT_HEADER
      }
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(body.message || `Key verification failed (HTTP ${resp.status}).`);
    const wallet = body.wallet || {};
    return saveSettings({
      apiKey,
      email: body.email || cur.email,
      mode: (body.api_key && body.api_key.mode) || (apiKey.startsWith('bpv_live_') ? 'live' : 'test'),
      creditsRemaining: body.credits_balance != null ? Number(body.credits_balance) : null,
      walletUsd: wallet.wallet_balance_usd != null ? Number(wallet.wallet_balance_usd) : null,
      freeChecks: wallet.free_checks_remaining != null ? Number(wallet.free_checks_remaining) : null
    });
  }

  async function executeBatchLookups(phones, countryOpt) {
    const settings = getSettings();
    if (!settings.apiKey) {
      throw new Error('Missing API key. Open BulkPhoneValidator taskpane to mint a $0 sandbox key.');
    }
    const country = String(countryOpt || settings.defaultCountry || 'US').toUpperCase();
    const resultsByCand = new Map();
    const toFetchMap = new Map(); // candKey -> representative raw phone

    for (const raw of phones) {
      const s = String(raw == null ? '' : raw).trim();
      if (!s) continue;
      const cand = normalizeCandidateKey(s, country);
      if (!cand || resultsByCand.has(cand)) continue;
      const cached = readFromLocalCache(s, country, settings.mode);
      if (cached) {
        resultsByCand.set(cand, cached);
      } else if (!toFetchMap.has(cand)) {
        toFetchMap.set(cand, s);
      }
    }

    const uncachedList = Array.from(toFetchMap.entries());
    const chunkSize = (settings.mode === 'live' && Number(settings.walletUsd || 0) > 0) ? 500 : 25;
    let netApiCalls = 0;

    for (let i = 0; i < uncachedList.length; i += chunkSize) {
      if (i > 0 && settings.mode !== 'live') {
        await new Promise((r) => setTimeout(r, 1050));
      }
      const slice = uncachedList.slice(i, i + chunkSize);
      const phoneInputs = slice.map(([, raw]) => raw);
      const dayBucket = new Date().toISOString().slice(0, 10);
      const idemHash = await sha256Hex(`excel|${dayBucket}|${settings.mode}|${country}|${phoneInputs.join('|')}`);

      const resp = await fetch(`${API_BASE}/v1/lookups/batch`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${settings.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `exb-${idemHash.slice(0, 40)}`,
          'X-BPV-Client': CLIENT_HEADER
        },
        body: JSON.stringify({
          phones: phoneInputs,
          default_country: country
        })
      });

      const rem = resp.headers.get('X-Credits-Remaining');
      if (rem != null && !Number.isNaN(Number(rem))) {
        saveSettings({ creditsRemaining: Number(rem) });
      }

      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body.message || `Batch lookup failed (HTTP ${resp.status}).`);
      }

      const arr = Array.isArray(body.results) ? body.results : [];
      netApiCalls += arr.length;
      writeToLocalCache(arr, country, settings.mode);

      for (let idx = 0; idx < slice.length; idx++) {
        const [candKey, rawPhone] = slice[idx];
        const item = arr[idx] || arr.find((x) => normalizeCandidateKey(x.input || x.e164_format, country) === candKey);
        if (item) {
          resultsByCand.set(candKey, { ...item, input: rawPhone, _local_cache_hit: false });
        }
      }
    }

    return { resultsByCand, netApiCalls, country };
  }

  // Coalescer queue for simultaneous =BPV.* cell formula evaluations
  let formulaQueue = [];
  let formulaTimer = null;

  function coalesceFormulaLookup(rawPhone, countryOpt) {
    const s = String(rawPhone == null ? '' : rawPhone).trim();
    if (!s) return Promise.resolve(null);
    const settings = getSettings();
    const country = String(countryOpt || settings.defaultCountry || 'US').toUpperCase();
    const cached = readFromLocalCache(s, country, settings.mode);
    if (cached) return Promise.resolve(cached);

    return new Promise((resolve, reject) => {
      formulaQueue.push({ rawPhone: s, country, resolve, reject });
      if (!formulaTimer) {
        formulaTimer = setTimeout(flushFormulaQueue, 45);
      }
    });
  }

  async function flushFormulaQueue() {
    const batch = formulaQueue;
    formulaQueue = [];
    formulaTimer = null;

    const byCountry = new Map();
    for (const item of batch) {
      if (!byCountry.has(item.country)) byCountry.set(item.country, []);
      byCountry.get(item.country).push(item);
    }

    for (const [country, items] of byCountry.entries()) {
      try {
        const { resultsByCand } = await executeBatchLookups(items.map((x) => x.rawPhone), country);
        for (const item of items) {
          const cand = normalizeCandidateKey(item.rawPhone, country);
          item.resolve(resultsByCand.get(cand) || null);
        }
        refreshHeaderUI();
      } catch (err) {
        for (const item of items) item.reject(err);
      }
    }
  }

  // ---------------- Register 6 =BPV.* Custom Functions ----------------

  const bpvCustomFunctions = {
    VALIDATE: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return [['', '', '', 0, '']];
      const r = await coalesceFormulaLookup(s, country);
      if (!r) return [['', 'invalid', '', 0, 'DROP_INVALID']];
      return [[
        r.e164_format || '',
        r.line_type || 'invalid',
        r.carrier || '',
        Number(r.risk_score || 0),
        deriveAction(r)
      ]];
    },
    LINETYPE: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return '';
      const r = await coalesceFormulaLookup(s, country);
      return r ? String(r.line_type || 'invalid') : 'invalid';
    },
    CARRIER: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return '';
      const r = await coalesceFormulaLookup(s, country);
      return r && r.carrier ? String(r.carrier) : '';
    },
    VOIPRISK: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return 0;
      const r = await coalesceFormulaLookup(s, country);
      return r ? Number(r.risk_score || 0) : 0;
    },
    E164: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return '';
      const r = await coalesceFormulaLookup(s, country);
      return r && r.e164_format ? String(r.e164_format) : '';
    },
    SMSSAFE: async function (phone, country) {
      const s = String(phone == null ? '' : phone).trim();
      if (!s) return '';
      const r = await coalesceFormulaLookup(s, country);
      return deriveAction(r);
    }
  };

  // Expose for CustomFunctions runtime AND deterministic E2E harness
  window.BPVExcel = {
    functions: bpvCustomFunctions,
    getSettings,
    saveSettings,
    provisionSandboxKey,
    verifyAccountKey,
    executeBatchLookups,
    countCachedEntries
  };

  let customFunctionsRegistered = false;
  function registerCustomFunctions() {
    if (customFunctionsRegistered) return;
    if (typeof CustomFunctions !== 'undefined' && typeof CustomFunctions.associate === 'function') {
      for (const [fnName, fnImpl] of Object.entries(bpvCustomFunctions)) {
        try { CustomFunctions.associate(fnName, fnImpl); } catch (_) {}
      }
      customFunctionsRegistered = true;
    }
  }
  registerCustomFunctions();

  // ---------------- Excel Worksheet Inspection, Scrubbing & $0 Freeze ----------------

  function colIndexToLetter(idx) {
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function hasExcelApi() {
    return typeof Excel !== 'undefined' && typeof Excel.run === 'function';
  }

  async function readActiveSheetSnapshot() {
    if (!hasExcelApi()) {
      return { sheetName: 'No Workbook Host', headers: [], rows: [] };
    }
    return Excel.run(async (context) => {
      const sheet = context.workbook.worksheets.getActiveWorksheet();
      sheet.load('name');
      const used = sheet.getUsedRangeOrNullObject();
      used.load(['isNullObject', 'values', 'rowCount', 'columnCount']);
      await context.sync();

      if (used.isNullObject || !Array.isArray(used.values) || used.values.length === 0) {
        return { sheetName: sheet.name, headers: [], rows: [] };
      }
      const headers = (used.values[0] || []).map((v, i) => String(v == null || v === '' ? `Column ${colIndexToLetter(i)}` : v).trim());
      const rows = used.values.slice(1);
      return { sheetName: sheet.name, headers, rows };
    });
  }

  function sniffBestPhoneCol(headers) {
    let bestIdx = 0;
    let bestScore = -1;
    headers.forEach((h, idx) => {
      if (/^BPV_/i.test(h)) return;
      const low = h.toLowerCase();
      let score = 0;
      if (/\b(phone|mobile|cell|whatsapp|tel|telephone|sms|contact_phone)\b/.test(low)) score = 10;
      else if (/number|num|did/.test(low)) score = 4;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  // ---------------- Taskpane DOM Interactions ----------------

  function $(id) { return document.getElementById(id); }

  function showStatus(id, msg, cls) {
    const el = $(id);
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.className = `status-msg ${cls || ''}`.trim();
    el.classList.remove('hidden');
  }

  function refreshHeaderUI() {
    const s = getSettings();
    const dot = $('walletModeDot');
    const txt = $('walletPillText');
    const banner = $('onboardBanner');
    if (!dot || !txt) return;

    if (!s.apiKey) {
      dot.className = 'mode-dot';
      txt.textContent = 'Setup $0 Key';
      if (banner) banner.classList.remove('hidden');
    } else {
      if (banner) banner.classList.add('hidden');
      if (s.mode === 'live') {
        dot.className = 'mode-dot live';
        txt.textContent = s.creditsRemaining != null ? `${s.creditsRemaining.toLocaleString()} checks` : 'LIVE LRN';
      } else {
        dot.className = 'mode-dot test';
        txt.textContent = 'SANDBOX · $0';
      }
    }

    if ($('apiKeyInput') && s.apiKey && !$('apiKeyInput').value) {
      $('apiKeyInput').value = s.apiKey;
    }
    if ($('countrySelect') && s.defaultCountry) {
      $('countrySelect').value = s.defaultCountry;
    }
    if ($('cacheStatsText')) {
      $('cacheStatsText').textContent = `${countCachedEntries()} numbers in 30d $0 cache`;
    }
  }

  let cachedSnapshot = { sheetName: '—', headers: [], rows: [] };

  async function detectColumnsAndQuote() {
    try {
      cachedSnapshot = await readActiveSheetSnapshot();
      const sel = $('phoneColSelect');
      if (sel) {
        sel.innerHTML = '';
        const usable = cachedSnapshot.headers
          .map((h, idx) => ({ h, idx }))
          .filter((x) => !/^BPV_/i.test(x.h));
        if (usable.length === 0) {
          const opt = document.createElement('option');
          opt.value = '0';
          opt.textContent = 'Col A (Empty sheet)';
          sel.appendChild(opt);
        } else {
          const bestIdx = sniffBestPhoneCol(cachedSnapshot.headers);
          for (const item of usable) {
            const opt = document.createElement('option');
            opt.value = String(item.idx);
            opt.textContent = `Col ${colIndexToLetter(item.idx)} — ${item.h}`;
            if (item.idx === bestIdx) opt.selected = true;
            sel.appendChild(opt);
          }
        }
      }
      recalculateDryRunQuote();
    } catch (err) {
      showStatus('scrubStatus', err.message || String(err), 'err');
    }
  }

  function recalculateDryRunQuote() {
    const settings = getSettings();
    const colIdx = Number($('phoneColSelect')?.value || 0);
    const country = String($('countrySelect')?.value || settings.defaultCountry || 'US').toUpperCase();

    let nonEmpty = 0;
    let blank = 0;
    let cachedHits = 0;
    let dupes = 0;
    let netApi = 0;
    const seenCand = new Set();

    for (const row of cachedSnapshot.rows) {
      const raw = String((row && row[colIdx]) == null ? '' : row[colIdx]).trim();
      if (!raw) {
        blank++;
        continue;
      }
      nonEmpty++;
      const cand = normalizeCandidateKey(raw, country);
      if (seenCand.has(cand)) {
        dupes++;
      } else {
        seenCand.add(cand);
        if (readFromLocalCache(raw, country, settings.mode)) {
          cachedHits++;
        } else {
          netApi++;
        }
      }
    }

    if ($('qSheetName')) $('qSheetName').textContent = cachedSnapshot.sheetName || 'Sheet1';
    if ($('qNonEmpty')) $('qNonEmpty').textContent = String(nonEmpty);
    if ($('qBlank')) $('qBlank').textContent = String(blank);
    if ($('qCached')) $('qCached').textContent = String(cachedHits);
    if ($('qDupes')) $('qDupes').textContent = String(dupes);
    if ($('qNetApi')) $('qNetApi').textContent = String(netApi);

    if ($('qEstCost')) {
      if (settings.mode !== 'live') {
        $('qEstCost').textContent = '$0.00 (Sandbox Pre-Scan)';
      } else {
        const freeRem = Number(settings.freeChecks || 0);
        const billable = Math.max(0, netApi - freeRem);
        const usd = (billable * UNIT_RATE_USD).toFixed(4);
        $('qEstCost').textContent = `$${usd} (${netApi} net × $${UNIT_RATE_USD})`;
      }
    }
  }

  async function runSheetScrubber() {
    const btn = $('runScrubBtn');
    try {
      showStatus('scrubStatus', '', '');
      if (!hasExcelApi()) throw new Error('Excel host API is not active.');
      const settings = getSettings();
      if (!settings.apiKey) throw new Error('Mint a $0 sandbox key above or paste your API key first.');

      btn.disabled = true;
      btn.textContent = 'Scrubbing via US-East Gateway…';

      cachedSnapshot = await readActiveSheetSnapshot();
      if (!cachedSnapshot.headers.length || !cachedSnapshot.rows.length) {
        throw new Error('Active worksheet has no phone rows to scrub.');
      }

      const colIdx = Number($('phoneColSelect')?.value || 0);
      const country = String($('countrySelect')?.value || 'US').toUpperCase();
      saveSettings({ defaultCountry: country });

      const rawColumnValues = cachedSnapshot.rows.map((r) => String((r && r[colIdx]) == null ? '' : r[colIdx]).trim());
      const { resultsByCand, netApiCalls } = await executeBatchLookups(rawColumnValues, country);

      let cntMobile = 0;
      let cntLandline = 0;
      let cntVoip = 0;
      let cntInvalid = 0;
      let cntCacheHits = 0;

      // Determine starting column for BPV_* output (reuse existing BPV_Clean_E164 column if already present)
      let startOutCol = cachedSnapshot.headers.findIndex((h) => h === 'BPV_Clean_E164');
      if (startOutCol < 0) startOutCol = cachedSnapshot.headers.length;
      const origColCount = startOutCol;

      const outMatrix = [OUTPUT_HEADERS];
      const rowActions = [];
      const cleanMobileRows = [];
      const seenCleanE164 = new Set();

      for (let rIdx = 0; rIdx < cachedSnapshot.rows.length; rIdx++) {
        const origRow = cachedSnapshot.rows[rIdx];
        const rawPhone = rawColumnValues[rIdx];
        if (!rawPhone) {
          outMatrix.push(['', '', '', '', '', '', 'SKIP_BLANK']);
          rowActions.push('SKIP_BLANK');
          continue;
        }
        const cand = normalizeCandidateKey(rawPhone, country);
        const res = resultsByCand.get(cand);
        if (!res) {
          cntInvalid++;
          outMatrix.push(['', 'invalid', '', 'NO', 0, '', 'DROP_INVALID']);
          rowActions.push('DROP_INVALID');
          continue;
        }
        if (res._local_cache_hit) cntCacheHits++;

        const action = deriveAction(res);
        const lt = String(res.line_type || 'invalid').toLowerCase();
        if (!res.valid || lt === 'invalid') cntInvalid++;
        else if (lt === 'mobile') cntMobile++;
        else if (lt === 'voip' || res.is_disposable_voip) cntVoip++;
        else cntLandline++;

        const quiet = (res.tcpa && res.tcpa.quiet_hours_local) || res.timezone || '';
        const outCols = [
          res.e164_format || '',
          lt,
          res.carrier || '',
          res.ported ? 'YES' : 'NO',
          Number(res.risk_score || 0),
          quiet,
          action
        ];
        outMatrix.push(outCols);
        rowActions.push(action);

        if (action === 'SEND_SMS' && res.e164_format && !seenCleanE164.has(res.e164_format)) {
          seenCleanE164.add(res.e164_format);
          const baseCols = origRow.slice(0, origColCount);
          while (baseCols.length < origColCount) baseCols.push('');
          cleanMobileRows.push([...baseCols, ...outCols]);
        }
      }

      const exportCleanTab = Boolean($('exportCleanTabChk')?.checked);

      await Excel.run(async (context) => {
        const sheet = context.workbook.worksheets.getActiveWorksheet();
        const writeRange = sheet.getRangeByIndexes(0, startOutCol, outMatrix.length, OUTPUT_HEADERS.length);
        writeRange.values = outMatrix;

        // Color-code BPV_SMS_Action column (last column of output)
        const actionColIdx = startOutCol + OUTPUT_HEADERS.length - 1;
        for (let i = 0; i < rowActions.length; i++) {
          const act = rowActions[i];
          const cell = sheet.getRangeByIndexes(i + 1, actionColIdx, 1, 1);
          if (act === 'SEND_SMS') cell.format.fill.color = '#DCFCE7';
          else if (act === 'VOICE_ONLY' || act === 'REVIEW_VOIP') cell.format.fill.color = '#FEF3C7';
          else if (act === 'BLOCK_DISPOSABLE' || act === 'DROP_INVALID') cell.format.fill.color = '#FFE4E6';
        }

        if (exportCleanTab && cleanMobileRows.length > 0) {
          const cleanHeaders = [...cachedSnapshot.headers.slice(0, origColCount), ...OUTPUT_HEADERS];
          const existing = context.workbook.worksheets.getItemOrNullObject('Clean_Mobiles');
          existing.load('isNullObject');
          await context.sync();

          const targetSheet = existing.isNullObject
            ? context.workbook.worksheets.add('Clean_Mobiles')
            : existing;
          if (!existing.isNullObject) {
            targetSheet.getUsedRangeOrNullObject().clear();
          }
          const cleanMatrix = [cleanHeaders, ...cleanMobileRows];
          const cleanRange = targetSheet.getRangeByIndexes(0, 0, cleanMatrix.length, cleanHeaders.length);
          cleanRange.values = cleanMatrix;
        }

        await context.sync();
      });

      $('sumMobile').textContent = String(cntMobile);
      $('sumLandline').textContent = String(cntLandline);
      $('sumVoip').textContent = String(cntVoip);
      $('sumInvalid').textContent = String(cntInvalid);
      $('sumDetailText').textContent =
        `Appended 7 BPV_* columns (${netApiCalls} net API lookups, ${cntCacheHits} from 30d $0 cache)` +
        (exportCleanTab && cleanMobileRows.length ? ` · Exported ${cleanMobileRows.length} clean mobile leads to Clean_Mobiles tab.` : '.');
      $('scrubSummaryCard').classList.remove('hidden');

      refreshHeaderUI();
      recalculateDryRunQuote();
      showStatus('scrubStatus', `Completed: ${cntMobile} SEND_SMS mobile leads verified.`, 'ok');
    } catch (err) {
      showStatus('scrubStatus', err.message || String(err), 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Scrub Sheet & Append 7 BPV_* Columns';
    }
  }

  async function freezeBpvFormulas() {
    const btn = $('freezeFormulasBtn');
    try {
      if (!hasExcelApi()) throw new Error('Excel host API is not active.');
      btn.disabled = true;
      let frozenCount = 0;
      let preservedOtherFormulas = 0;

      await Excel.run(async (context) => {
        const sheet = context.workbook.worksheets.getActiveWorksheet();
        const used = sheet.getUsedRangeOrNullObject();
        used.load(['isNullObject', 'formulas', 'values', 'rowIndex', 'columnIndex', 'rowCount', 'columnCount']);
        await context.sync();

        if (used.isNullObject || !Array.isArray(used.formulas)) return;

        for (let r = 0; r < used.rowCount; r++) {
          for (let c = 0; c < used.columnCount; c++) {
            const f = String((used.formulas[r] && used.formulas[r][c]) || '');
            if (/^=\s*(?:_xldudf_)?BPV\./i.test(f)) {
              const isValidateSpill = /^=\s*(?:_xldudf_)?BPV\.VALIDATE\s*\(/i.test(f);
              const width = isValidateSpill ? Math.min(5, used.columnCount - c) : 1;
              const staticRow = [];
              for (let k = 0; k < width; k++) {
                staticRow.push(used.values[r][c + k]);
              }
              const target = sheet.getRangeByIndexes(used.rowIndex + r, used.columnIndex + c, 1, width);
              target.values = [staticRow];
              frozenCount++;
            } else if (f.startsWith('=')) {
              preservedOtherFormulas++;
            }
          }
        }
        await context.sync();
      });

      showStatus(
        'freezeStatus',
        `Frozen ${frozenCount} =BPV.* formula cell(s) to static $0 values (${preservedOtherFormulas} non-BPV formula(s) preserved).`,
        'ok'
      );
    } catch (err) {
      showStatus('freezeStatus', err.message || String(err), 'err');
    } finally {
      btn.disabled = false;
    }
  }

  async function runSingleCheck() {
    const phone = String($('singlePhoneInput')?.value || '').trim();
    if (!phone) {
      showStatus('singleStatus', 'Enter a phone number first.', 'err');
      return;
    }
    try {
      showStatus('singleStatus', '', '');
      const country = String($('countrySelect')?.value || getSettings().defaultCountry || 'US').toUpperCase();
      const { resultsByCand } = await executeBatchLookups([phone], country);
      const r = resultsByCand.get(normalizeCandidateKey(phone, country));
      if (!r) throw new Error('No validation payload returned.');

      const act = deriveAction(r);
      $('srE164').textContent = r.e164_format || r.input || phone;
      $('srVerdict').textContent = act;
      $('srVerdict').className = `verdict-badge ${act === 'SEND_SMS' ? 'ok' : (act === 'VOICE_ONLY' || act === 'REVIEW_VOIP' ? 'warn' : 'bad')}`;
      $('srSub').textContent = r._local_cache_hit ? '$0 · 30-Day Local Cache Hit' : (r.lrn_checked === false ? '$0 · Sandbox Pre-Scan' : 'Live NPAC LRN Verified');
      $('srType').textContent = String(r.line_type || 'invalid').toUpperCase();
      $('srCarrier').textContent = r.carrier || '—';
      $('srRisk').textContent = `${Number(r.risk_score || 0)} / 100`;
      $('srPorted').textContent = `${r.ported ? 'Ported' : 'Native'} · ${r.region || country}`;
      $('singleResultBox').classList.remove('hidden');
      refreshHeaderUI();
    } catch (err) {
      showStatus('singleStatus', err.message || String(err), 'err');
    }
  }

  function bindTaskpaneEvents() {
    if (!$('walletPillBtn')) return;

    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.tab;
        document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
        ['scrub', 'formulas', 'wallet'].forEach((t) => {
          const p = $(`tab-${t}`);
          if (p) p.classList.toggle('hidden', t !== name);
        });
      });
    });

    $('walletPillBtn').addEventListener('click', () => {
      const wTab = document.querySelector('.tab[data-tab="wallet"]');
      if (wTab) wTab.click();
    });

    $('mintSandboxBtn')?.addEventListener('click', async () => {
      const btn = $('mintSandboxBtn');
      try {
        btn.disabled = true;
        showStatus('onboardStatus', 'Minting $0 bpv_test_ key…', '');
        const saved = await provisionSandboxKey($('sandboxEmailInput')?.value);
        if ($('apiKeyInput')) $('apiKeyInput').value = saved.apiKey;
        showStatus('onboardStatus', `Sandbox key linked (${saved.email}).`, 'ok');
        refreshHeaderUI();
        recalculateDryRunQuote();
      } catch (err) {
        showStatus('onboardStatus', err.message || String(err), 'err');
      } finally {
        btn.disabled = false;
      }
    });

    $('detectColsBtn')?.addEventListener('click', detectColumnsAndQuote);
    $('calcQuoteBtn')?.addEventListener('click', recalculateDryRunQuote);
    $('phoneColSelect')?.addEventListener('change', recalculateDryRunQuote);
    $('countrySelect')?.addEventListener('change', () => {
      saveSettings({ defaultCountry: $('countrySelect').value });
      recalculateDryRunQuote();
    });
    $('runScrubBtn')?.addEventListener('click', runSheetScrubber);
    $('freezeFormulasBtn')?.addEventListener('click', freezeBpvFormulas);
    $('singleCheckBtn')?.addEventListener('click', runSingleCheck);

    $('saveKeyBtn')?.addEventListener('click', async () => {
      const btn = $('saveKeyBtn');
      try {
        btn.disabled = true;
        const saved = await verifyAccountKey($('apiKeyInput')?.value);
        refreshHeaderUI();
        recalculateDryRunQuote();
        showStatus('walletStatus', `${saved.mode.toUpperCase()} key verified (${saved.email || 'connected'}).`, 'ok');
      } catch (err) {
        showStatus('walletStatus', err.message || String(err), 'err');
      } finally {
        btn.disabled = false;
      }
    });

    $('clearCacheBtn')?.addEventListener('click', () => {
      writeJsonStorage(CACHE_KEY, {});
      refreshHeaderUI();
      recalculateDryRunQuote();
      showStatus('walletStatus', 'Cleared 30-day local E.164 cache.', 'ok');
    });

    refreshHeaderUI();
    detectColumnsAndQuote();
  }

  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindTaskpaneEvents);
    } else {
      bindTaskpaneEvents();
    }
  }

  if (typeof Office !== 'undefined' && typeof Office.onReady === 'function') {
    let booted = false;
    Office.onReady(() => {
      registerCustomFunctions();
      if (!booted) { booted = true; boot(); }
    });
    // Fallback if loaded directly in browser / E2E harness outside Excel iframe
    setTimeout(() => {
      registerCustomFunctions();
      if (!booted) { booted = true; boot(); }
    }, 600);
  } else {
    boot();
  }
})();
