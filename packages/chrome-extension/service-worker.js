'use strict';

/**
 * BulkPhoneValidator Official Chrome Extension (Manifest V3) — v1.3.0
 *
 * Security & Billing Design:
 * - Zero-login $0 local webpage phone extraction, E.164 normalization, deduplication, and 555 test filtering.
 * - Zero broad host permissions (<all_urls> is NOT requested); uses activeTab + contextMenus only on explicit user gesture.
 * - Strictly communicates only with https://api.bulkphonevalidator.com when the user explicitly runs live carrier/VoIP checks.
 * - Built-in 30-day local E.164 cache ($0 repeat lookups, max 2,000 numbers) + 24h SHA-256 Idempotency-Key protection.
 * - Zero third-party analytics, zero remote code, zero upstream telecom vendor disclosure.
 */

const API_BASE = 'https://api.bulkphonevalidator.com';
const CLIENT_HEADER = 'chrome-extension/1.3.0';
const CACHE_STORAGE_KEY = 'bpv_cache_v1';
const HISTORY_STORAGE_KEY = 'bpv_history_v1';
const SETTINGS_STORAGE_KEY = 'bpv_settings_v1';
const PENDING_LOOKUP_KEY = 'bpv_pending_lookup_v1';

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CACHE_MAX_ENTRIES = 2000;
const HISTORY_MAX_ENTRIES = 30;
const UNIT_RATE_USD = 0.0035;

const MENU_ID_SELECTION = 'bpv-lookup-selection';
const MENU_ID_TEL_LINK = 'bpv-lookup-tel-link';

function ensureContextMenus() {
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create({
      id: MENU_ID_SELECTION,
      title: 'Check Phone "%s" — Carrier, Line Type & VoIP',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: MENU_ID_TEL_LINK,
      title: 'Check tel: Phone Link — Carrier, Line Type & VoIP',
      contexts: ['link'],
      targetUrlPatterns: ['tel:*']
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  ensureContextMenus();
});

// ---------------- Storage Helpers ----------------

function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (res) => resolve(res || {}));
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    chrome.storage.local.set(obj, () => resolve());
  });
}

async function getSettings() {
  const data = await storageGet([SETTINGS_STORAGE_KEY]);
  const s = data[SETTINGS_STORAGE_KEY] || {};
  return {
    apiKey: String(s.apiKey || '').trim(),
    defaultCountry: String(s.defaultCountry || 'US').toUpperCase(),
    email: String(s.email || '').trim(),
    mode: String(s.mode || (String(s.apiKey || '').startsWith('bpv_live_') ? 'live' : 'test')),
    creditsRemaining: s.creditsRemaining != null ? Number(s.creditsRemaining) : null,
    walletUsd: s.walletUsd != null ? Number(s.walletUsd) : null,
    freeChecks: s.freeChecks != null ? Number(s.freeChecks) : null,
    tier: String(s.tier || '')
  };
}

async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  if (next.apiKey) {
    next.mode = next.apiKey.startsWith('bpv_live_') ? 'live' : 'test';
  }
  await storageSet({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

// ---------------- Phone Normalization & 30-Day $0 Cache ----------------

function normalizeCandidateKey(raw, defaultCountry) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const hasPlus = s.startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return '+' + digits;
  const cc = String(defaultCountry || 'US').toUpperCase();
  if ((cc === 'US' || cc === 'CA') && digits.length === 10) {
    return '+1' + digits;
  }
  if ((cc === 'US' || cc === 'CA') && digits.length === 11 && digits.startsWith('1')) {
    return '+' + digits;
  }
  return `${cc}:${digits}`;
}

async function getValidCacheMap() {
  const data = await storageGet([CACHE_STORAGE_KEY]);
  const raw = (data[CACHE_STORAGE_KEY] && typeof data[CACHE_STORAGE_KEY] === 'object') ? data[CACHE_STORAGE_KEY] : {};
  const now = Date.now();
  const valid = {};
  for (const [k, entry] of Object.entries(raw)) {
    if (entry && typeof entry === 'object' && entry.payload && (now - Number(entry.ts || 0)) < CACHE_TTL_MS) {
      valid[k] = entry;
    }
  }
  return valid;
}

async function readFromLocalCache(rawPhone, defaultCountry, keyMode) {
  const candKey = normalizeCandidateKey(rawPhone, defaultCountry);
  if (!candKey) return null;
  const map = await getValidCacheMap();
  const modeTag = keyMode === 'live' ? 'live' : 'test';
  const entry = map[`${modeTag}|${candKey}`];
  if (!entry || !entry.payload) return null;
  return {
    ...entry.payload,
    input: String(rawPhone).trim(),
    _local_cache_hit: true,
    _cached_at: entry.ts
  };
}

async function writeToLocalCache(items, defaultCountry, keyMode) {
  if (!Array.isArray(items) || items.length === 0) return;
  const map = await getValidCacheMap();
  const modeTag = keyMode === 'live' ? 'live' : 'test';
  const now = Date.now();

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const cleanPayload = { ...item };
    delete cleanPayload._local_cache_hit;
    delete cleanPayload._cached_at;

    const candKey = normalizeCandidateKey(item.input || item.e164_format || '', defaultCountry);
    if (candKey) {
      map[`${modeTag}|${candKey}`] = { ts: now, payload: cleanPayload };
    }
    if (item.e164_format) {
      map[`${modeTag}|${String(item.e164_format).trim()}`] = { ts: now, payload: cleanPayload };
    }
  }

  // Enforce LRU cap
  const entries = Object.entries(map);
  if (entries.length > CACHE_MAX_ENTRIES) {
    entries.sort((a, b) => Number(b[1].ts || 0) - Number(a[1].ts || 0));
    const trimmed = Object.fromEntries(entries.slice(0, CACHE_MAX_ENTRIES));
    await storageSet({ [CACHE_STORAGE_KEY]: trimmed });
  } else {
    await storageSet({ [CACHE_STORAGE_KEY]: map });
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

async function appendHistory(resultObj) {
  if (!resultObj || typeof resultObj !== 'object') return;
  const data = await storageGet([HISTORY_STORAGE_KEY]);
  const list = Array.isArray(data[HISTORY_STORAGE_KEY]) ? data[HISTORY_STORAGE_KEY] : [];
  const key = resultObj.e164_format || resultObj.input || '';
  const filtered = list.filter((x) => (x.e164_format || x.input || '') !== key);
  filtered.unshift({
    input: resultObj.input || '',
    e164_format: resultObj.e164_format || '',
    national_format: resultObj.national_format || '',
    valid: Boolean(resultObj.valid),
    line_type: resultObj.line_type || 'invalid',
    carrier: resultObj.carrier || null,
    ported: Boolean(resultObj.ported),
    is_disposable_voip: Boolean(resultObj.is_disposable_voip),
    risk_score: Number(resultObj.risk_score || 0),
    recommended_action: deriveAction(resultObj),
    region: resultObj.region || null,
    locality: resultObj.locality || null,
    cached: Boolean(resultObj._local_cache_hit),
    checked_at: Date.now()
  });
  await storageSet({ [HISTORY_STORAGE_KEY]: filtered.slice(0, HISTORY_MAX_ENTRIES) });
}

async function sha256Hex(input) {
  const buf = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ---------------- Live API Calls ----------------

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
      client: 'chrome_extension',
      attribution: {
        source: 'chrome_extension',
        landing_page: '/chrome-extension',
        utm: {
          utm_source: 'chrome_web_store',
          utm_medium: 'browser_extension',
          utm_campaign: 'chrome_ext_v130'
        }
      }
    })
  });

  const body = await resp.json().catch(() => ({}));
  if (!resp.ok || !body.api_key) {
    throw new Error(body.message || `Sandbox provisioning failed (HTTP ${resp.status}).`);
  }

  const settings = await saveSettings({
    apiKey: body.api_key,
    email: body.email || cleanEmail,
    mode: 'test',
    tier: 'trial'
  });

  return { ok: true, api_key: body.api_key, email: settings.email, mode: 'test', note: body.note };
}

async function fetchAccountWallet(overrideKey) {
  const settings = await getSettings();
  const apiKey = String(overrideKey || settings.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('Missing API key. Mint a 10-second $0 sandbox key or paste your bpv_live_ key.');
  }

  const resp = await fetch(`${API_BASE}/v1/account`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'X-BPV-Client': CLIENT_HEADER
    }
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(body.message || `API key verification failed (HTTP ${resp.status}).`);
  }

  const wallet = body.wallet || {};
  const saved = await saveSettings({
    apiKey,
    email: body.email || settings.email,
    mode: (body.api_key && body.api_key.mode) || (apiKey.startsWith('bpv_live_') ? 'live' : 'test'),
    tier: body.tier || 'trial',
    creditsRemaining: body.credits_balance != null ? Number(body.credits_balance) : null,
    walletUsd: wallet.wallet_balance_usd != null ? Number(wallet.wallet_balance_usd) : null,
    freeChecks: wallet.free_checks_remaining != null ? Number(wallet.free_checks_remaining) : null
  });

  return { ok: true, account: body, settings: saved };
}

async function lookupSingleNumber(rawPhone, countryOpt, bypassCache = false) {
  const phone = String(rawPhone || '').trim();
  if (!phone) {
    throw new Error('Enter or highlight a phone number first.');
  }
  const settings = await getSettings();
  if (!settings.apiKey) {
    const err = new Error('NO_API_KEY');
    err.code = 'NO_API_KEY';
    throw err;
  }
  const country = String(countryOpt || settings.defaultCountry || 'US').toUpperCase();

  if (!bypassCache) {
    const cached = await readFromLocalCache(phone, country, settings.mode);
    if (cached) {
      await appendHistory(cached);
      return { ok: true, result: cached, settings };
    }
  }

  const hourBucket = Math.floor(Date.now() / 3600000);
  const idemHash = await sha256Hex(`bpv-ext-single:${settings.apiKey.slice(0, 16)}:${country}:${phone}:${hourBucket}`);

  const resp = await fetch(`${API_BASE}/v1/lookups`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${settings.apiKey}`,
      'Content-Type': 'application/json',
      'X-BPV-Client': CLIENT_HEADER,
      'Idempotency-Key': `ext1_${idemHash.slice(0, 36)}`
    },
    body: JSON.stringify({
      phone,
      default_country: country
    })
  });

  const remHdr = resp.headers.get('X-Credits-Remaining');
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(body.message || `Lookup failed (HTTP ${resp.status}).`);
    err.status = resp.status;
    err.topup_url = body.topup_url || 'https://bulkphonevalidator.com/account';
    throw err;
  }

  let updatedSettings = settings;
  if (remHdr != null && remHdr !== '') {
    updatedSettings = await saveSettings({ creditsRemaining: Number(remHdr) });
  }

  const enriched = { ...body, _local_cache_hit: false };
  await writeToLocalCache([body], country, settings.mode);
  await appendHistory(enriched);

  return { ok: true, result: enriched, settings: updatedSettings };
}

async function previewBatchCost(rawPhones, countryOpt) {
  const settings = await getSettings();
  const country = String(countryOpt || settings.defaultCountry || 'US').toUpperCase();
  const cacheMap = await getValidCacheMap();
  const modeTag = settings.mode === 'live' ? 'live' : 'test';

  const nonBlank = (Array.isArray(rawPhones) ? rawPhones : [])
    .map((p) => String(p == null ? '' : p).trim())
    .filter(Boolean);

  const seenKeys = new Set();
  let duplicateRows = 0;
  let cacheHits = 0;
  let netApiLookups = 0;

  for (const raw of nonBlank) {
    const cand = normalizeCandidateKey(raw, country);
    if (!cand) continue;
    if (seenKeys.has(cand)) {
      duplicateRows++;
      continue;
    }
    seenKeys.add(cand);
    if (cacheMap[`${modeTag}|${cand}`]) {
      cacheHits++;
    } else {
      netApiLookups++;
    }
  }

  const isLive = settings.mode === 'live';
  const estimatedUsd = isLive ? Number((netApiLookups * UNIT_RATE_USD).toFixed(4)) : 0;

  return {
    ok: true,
    total_non_blank: nonBlank.length,
    unique_numbers: seenKeys.size,
    duplicates_skipped_locally: duplicateRows,
    local_cache_hits_0_usd: cacheHits,
    net_api_lookups: netApiLookups,
    mode: settings.mode,
    has_api_key: Boolean(settings.apiKey),
    unit_rate_usd: isLive ? UNIT_RATE_USD : 0,
    estimated_usd: estimatedUsd
  };
}

async function lookupBatchNumbers(rawPhones, countryOpt) {
  const settings = await getSettings();
  if (!settings.apiKey) {
    const err = new Error('NO_API_KEY');
    err.code = 'NO_API_KEY';
    throw err;
  }
  const country = String(countryOpt || settings.defaultCountry || 'US').toUpperCase();
  const nonBlank = (Array.isArray(rawPhones) ? rawPhones : [])
    .map((p) => String(p == null ? '' : p).trim())
    .filter(Boolean)
    .slice(0, 1000);

  if (nonBlank.length === 0) {
    throw new Error('No phone numbers found to validate.');
  }

  const cacheMap = await getValidCacheMap();
  const modeTag = settings.mode === 'live' ? 'live' : 'test';

  const uniqueUncachedMap = new Map(); // candKey -> rawPhone
  const itemKeys = [];

  for (const raw of nonBlank) {
    const cand = normalizeCandidateKey(raw, country);
    itemKeys.push({ raw, cand });
    if (cand && !cacheMap[`${modeTag}|${cand}`] && !uniqueUncachedMap.has(cand)) {
      uniqueUncachedMap.set(cand, raw);
    }
  }

  const toFetchRaws = Array.from(uniqueUncachedMap.values());
  const fetchedByCand = new Map();
  let latestCredits = settings.creditsRemaining;

  // Trial / Sandbox keys cap batch size at 25 per call; paid live keys support up to 1,000
  const chunkSize = (settings.mode === 'live' && settings.tier && settings.tier !== 'trial') ? 250 : 25;
  const hourBucket = Math.floor(Date.now() / 3600000);

  for (let offset = 0; offset < toFetchRaws.length; offset += chunkSize) {
    const chunk = toFetchRaws.slice(offset, offset + chunkSize);
    const idemSeed = `bpv-ext-batch:${settings.apiKey.slice(0, 16)}:${country}:${hourBucket}:${chunk.join(',')}`;
    const idemHash = await sha256Hex(idemSeed);

    const resp = await fetch(`${API_BASE}/v1/lookups/batch`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json',
        'X-BPV-Client': CLIENT_HEADER,
        'Idempotency-Key': `extb_${idemHash.slice(0, 36)}`
      },
      body: JSON.stringify({
        phones: chunk,
        default_country: country
      })
    });

    const remHdr = resp.headers.get('X-Credits-Remaining');
    if (remHdr != null && remHdr !== '') {
      latestCredits = Number(remHdr);
    }

    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(body.message || `Batch lookup failed (HTTP ${resp.status}).`);
    }

    const chunkResults = Array.isArray(body.results) ? body.results : [];
    await writeToLocalCache(chunkResults, country, settings.mode);
    for (const r of chunkResults) {
      const ck = normalizeCandidateKey(r.input || r.e164_format || '', country);
      if (ck) fetchedByCand.set(ck, r);
      if (r.e164_format) fetchedByCand.set(String(r.e164_format).trim(), r);
    }
  }

  if (latestCredits !== settings.creditsRemaining && latestCredits != null) {
    await saveSettings({ creditsRemaining: latestCredits });
  }

  let cacheHitsCount = 0;
  const mergedResults = [];
  const summary = {
    total: nonBlank.length,
    local_cache_hits: 0,
    net_api_lookups: toFetchRaws.length,
    valid: 0,
    invalid: 0,
    mobile: 0,
    voip: 0,
    disposable_voip: 0,
    landline: 0
  };

  for (const { raw, cand } of itemKeys) {
    let base = null;
    let fromCache = false;
    if (cacheMap[`${modeTag}|${cand}`]) {
      base = cacheMap[`${modeTag}|${cand}`].payload;
      fromCache = true;
      cacheHitsCount++;
    } else if (fetchedByCand.has(cand)) {
      base = fetchedByCand.get(cand);
    }

    const item = base
      ? { ...base, input: raw, _local_cache_hit: fromCache }
      : { input: raw, valid: false, line_type: 'invalid', recommended_action: 'DROP_INVALID', _local_cache_hit: false };

    if (!item.valid) {
      summary.invalid++;
    } else {
      summary.valid++;
      if (item.line_type === 'mobile') summary.mobile++;
      else if (item.line_type === 'voip') {
        summary.voip++;
        if (item.is_disposable_voip) summary.disposable_voip++;
      } else if (item.line_type === 'landline') summary.landline++;
    }
    mergedResults.push(item);
  }
  summary.local_cache_hits = cacheHitsCount;

  if (mergedResults.length > 0) {
    await appendHistory(mergedResults[0]);
  }

  return {
    ok: true,
    summary,
    results: mergedResults,
    credits_remaining: latestCredits
  };
}

// ---------------- Shadow-DOM On-Page Floating Card (activeTab only) ----------------

function renderOnPageShadowCard(statePayload) {
  const HOST_ID = 'bpv-ext-shadow-host-v1';
  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all: initial; position: fixed; top: 18px; right: 18px; z-index: 2147483647; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;';
    document.documentElement.appendChild(host);
  }
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  let innerHtml = '';
  if (statePayload.state === 'loading') {
    innerHtml = `
      <div class="body">
        <div class="spinner-row">
          <span class="dot"></span>
          <span>Checking <strong>${esc(statePayload.phone)}</strong> via Live Telecom Routing…</span>
        </div>
      </div>
    `;
  } else if (statePayload.state === 'no_key') {
    const cleanE164 = statePayload.localE164 || '';
    const localNote = statePayload.localWarning
      ? `<div class="nat" style="color:#991b1b;margin-bottom:8px;">${esc(statePayload.localWarning)}</div>`
      : (cleanE164 ? `<div class="num-row" style="margin-bottom:8px;"><div><div class="e164">${esc(cleanE164)}</div><div class="nat">Free Local E.164 Format ($0 · No Login)</div></div><span class="verdict ok">LOCAL_OK</span></div>` : '');
    innerHtml = `
      <div class="body">
        ${localNote}
        <div class="warn-box">
          <strong>Unlock Live Carrier, Cell vs. Landline &amp; VoIP Risk</strong>
          <p>Claim <strong>100 free live NPAC LRN checks</strong> or click the toolbar icon to mint an instant $0 Sandbox Key (no card).</p>
          <div style="display:flex;gap:6px;align-items:center;">
            <a class="cta-link" href="https://bulkphonevalidator.com/account?tab=signup&src=chrome_ext_v130&utm_source=chrome_extension&utm_medium=context_menu" target="_blank" rel="noopener">100 Free Live Checks →</a>
            ${cleanE164 ? `<button class="btn ghost" id="bpv-copy-local-e164" style="padding:5px 9px;">Copy E.164</button>` : ''}
          </div>
        </div>
      </div>
    `;
  } else if (statePayload.state === 'error') {
    innerHtml = `
      <div class="body">
        <div class="err-box">
          <strong>Lookup Error</strong>
          <p>${esc(statePayload.message)}</p>
          ${statePayload.topupUrl ? `<a class="cta-link" href="${esc(statePayload.topupUrl)}" target="_blank" rel="noopener">Open Account Wallet →</a>` : ''}
        </div>
      </div>
    `;
  } else if (statePayload.state === 'result') {
    const r = statePayload.result || {};
    const action = (!r || !r.valid || r.line_type === 'invalid') ? 'DROP_INVALID'
      : (r.recommended_action ? String(r.recommended_action)
      : (r.is_disposable_voip || Number(r.risk_score || 0) >= 65 ? 'BLOCK_DISPOSABLE'
      : (r.line_type === 'voip' ? 'REVIEW_VOIP'
      : (r.line_type === 'landline' || r.line_type === 'toll_free' ? 'VOICE_ONLY' : 'SEND_SMS'))));
    const pillClass = action === 'SEND_SMS' ? 'ok'
      : (action === 'VOICE_ONLY' ? 'info'
      : (action === 'REVIEW_VOIP' ? 'warn' : 'bad'));

    const carrierText = r.carrier || (r.valid ? 'Unlisted Carrier' : 'Invalid Number');
    const locParts = [r.locality, r.region, r.country].filter(Boolean).join(', ') || '—';
    const costLabel = r._local_cache_hit ? '$0 · 30d Local Cache' : (r.lrn_checked === false ? '$0 · Sandbox Pre-Scan' : 'Live LRN Verified');

    innerHtml = `
      <div class="body">
        <div class="num-row">
          <div>
            <div class="e164">${esc(r.e164_format || r.input || '—')}</div>
            <div class="nat">${esc(r.national_format || r.input || '')} · ${esc(costLabel)}</div>
          </div>
          <span class="verdict ${pillClass}">${esc(action)}</span>
        </div>
        <div class="grid">
          <div class="cell"><span class="k">Line Type</span><span class="v">${esc(String(r.line_type || 'invalid').toUpperCase())}</span></div>
          <div class="cell"><span class="k">VoIP Risk</span><span class="v">${esc(r.risk_score != null ? r.risk_score + '/100' : '—')}${r.is_disposable_voip ? ' (Burner)' : ''}</span></div>
          <div class="cell full"><span class="k">Live Carrier</span><span class="v">${esc(carrierText)}${r.ocn ? ' · OCN ' + esc(r.ocn) : ''}</span></div>
          <div class="cell"><span class="k">NPAC Ported</span><span class="v">${r.lrn_checked === false ? 'Sandbox (N/A)' : (r.ported ? 'Yes (Ported)' : 'No (Native)')}</span></div>
          <div class="cell"><span class="k">Location</span><span class="v">${esc(locParts)}</span></div>
        </div>
        <div class="actions">
          <button class="btn" id="bpv-copy-e164">Copy E.164</button>
          <button class="btn ghost" id="bpv-copy-json">Copy JSON</button>
          <a class="link" href="https://bulkphonevalidator.com/account?utm_source=chrome_extension" target="_blank" rel="noopener">Wallet${statePayload.credits != null ? ' (' + esc(statePayload.credits) + ')' : ''}</a>
        </div>
      </div>
    `;
  }

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .card { width: 348px; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22); overflow: hidden; }
      .hdr { background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%); color: #ffffff; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; }
      .brand { font-size: 13px; font-weight: 700; letter-spacing: -0.01em; display: flex; align-items: center; gap: 7px; }
      .dot-brand { width: 8px; height: 8px; border-radius: 999px; background: #38bdf8; display: inline-block; }
      .close-btn { background: rgba(255,255,255,0.14); border: none; color: #fff; width: 22px; height: 22px; border-radius: 6px; cursor: pointer; font-size: 14px; line-height: 1; }
      .close-btn:hover { background: rgba(255,255,255,0.28); }
      .body { padding: 12px 14px; font-size: 12.5px; }
      .spinner-row { display: flex; align-items: center; gap: 9px; color: #334155; padding: 6px 0; }
      .dot { width: 10px; height: 10px; border-radius: 50%; background: #1d4ed8; animation: pulse 1s infinite ease-in-out; flex-shrink: 0; }
      @keyframes pulse { 0%, 100% { opacity: 0.35; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.1); } }
      .num-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
      .e164 { font-size: 16px; font-weight: 800; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
      .nat { font-size: 11px; color: #64748b; margin-top: 2px; }
      .verdict { font-size: 10.5px; font-weight: 800; padding: 4px 8px; border-radius: 999px; letter-spacing: 0.03em; white-space: nowrap; }
      .verdict.ok { background: #dcfce7; color: #166534; }
      .verdict.info { background: #dbeafe; color: #1e40af; }
      .verdict.warn { background: #fef3c7; color: #92400e; }
      .verdict.bad { background: #fee2e2; color: #991b1b; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
      .cell { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; }
      .cell.full { grid-column: 1 / -1; }
      .k { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; margin-bottom: 2px; }
      .v { display: block; font-size: 12px; font-weight: 700; color: #0f172a; word-break: break-word; }
      .actions { display: flex; align-items: center; gap: 6px; }
      .btn { background: #1d4ed8; color: #fff; border: none; border-radius: 7px; padding: 6px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer; }
      .btn:hover { background: #1e40af; }
      .btn.ghost { background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; }
      .btn.ghost:hover { background: #e2e8f0; }
      .link { margin-left: auto; font-size: 11.5px; font-weight: 700; color: #1d4ed8; text-decoration: none; }
      .link:hover { text-decoration: underline; }
      .warn-box, .err-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px; color: #78350f; }
      .err-box { background: #fef2f2; border-color: #fecaca; color: #7f1d1d; }
      .warn-box p, .err-box p { margin: 6px 0 8px; line-height: 1.45; font-size: 12px; }
      .cta-link { display: inline-block; background: #1d4ed8; color: #fff; text-decoration: none; padding: 6px 10px; border-radius: 6px; font-weight: 700; font-size: 11.5px; }
    </style>
    <div class="card" role="dialog" aria-label="BulkPhoneValidator Result">
      <div class="hdr">
        <div class="brand"><span class="dot-brand"></span>BulkPhoneValidator</div>
        <button class="close-btn" id="bpv-close-card" title="Close">×</button>
      </div>
      ${innerHtml}
    </div>
  `;

  const closeBtn = shadow.getElementById('bpv-close-card');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => host.remove());
  }
  if (statePayload.state === 'no_key' && statePayload.localE164) {
    const copyLocal = shadow.getElementById('bpv-copy-local-e164');
    if (copyLocal) {
      copyLocal.addEventListener('click', () => {
        navigator.clipboard.writeText(String(statePayload.localE164)).then(() => {
          copyLocal.textContent = 'Copied!';
          setTimeout(() => { copyLocal.textContent = 'Copy E.164'; }, 1200);
        }).catch(() => {});
      });
    }
  }
  if (statePayload.state === 'result' && statePayload.result) {
    const r = statePayload.result;
    const copyE164 = shadow.getElementById('bpv-copy-e164');
    if (copyE164) {
      copyE164.addEventListener('click', () => {
        navigator.clipboard.writeText(String(r.e164_format || r.input || '')).then(() => {
          copyE164.textContent = 'Copied!';
          setTimeout(() => { copyE164.textContent = 'Copy E.164'; }, 1200);
        }).catch(() => {});
      });
    }
    const copyJson = shadow.getElementById('bpv-copy-json');
    if (copyJson) {
      copyJson.addEventListener('click', () => {
        const clean = { ...r };
        delete clean._local_cache_hit;
        delete clean._cached_at;
        navigator.clipboard.writeText(JSON.stringify(clean, null, 2)).then(() => {
          copyJson.textContent = 'Copied!';
          setTimeout(() => { copyJson.textContent = 'Copy JSON'; }, 1200);
        }).catch(() => {});
      });
    }
  }
}

async function tryInjectCardOnTab(tabId, payload) {
  if (!tabId || tabId < 0) return false;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: renderOnPageShadowCard,
      args: [payload]
    });
    return true;
  } catch (_) {
    return false;
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let rawPhone = '';
  if (info.menuItemId === MENU_ID_SELECTION && info.selectionText) {
    rawPhone = String(info.selectionText).trim();
  } else if (info.menuItemId === MENU_ID_TEL_LINK && info.linkUrl) {
    rawPhone = decodeURIComponent(String(info.linkUrl).replace(/^tel:/i, '')).split('?')[0].trim();
  }
  if (!rawPhone) return;

  const tabId = tab && tab.id ? tab.id : null;
  const settings = await getSettings();

  if (!settings.apiKey) {
    await storageSet({ [PENDING_LOOKUP_KEY]: { phone: rawPhone, ts: Date.now() } });
    const cand = normalizeCandidateKey(rawPhone, settings.defaultCountry);
    let localE164 = cand.startsWith('+') ? cand : '';
    let localWarning = '';
    if (localE164.startsWith('+1') && localE164.length === 12) {
      const nxx = localE164.slice(5, 8);
      const lineNum = Number(localE164.slice(8, 12));
      if (nxx === '555' && ((lineNum >= 100 && lineNum <= 199) || localE164.endsWith('5555') || localE164.endsWith('1212'))) {
        localWarning = 'Local check ($0): Reserved fictional 555 test number.';
        localE164 = '';
      }
    }
    const injected = await tryInjectCardOnTab(tabId, { state: 'no_key', phone: rawPhone, localE164, localWarning });
    if (!injected) {
      chrome.windows.create({
        url: chrome.runtime.getURL('popup.html?standalone=1'),
        type: 'popup',
        width: 408,
        height: 590
      });
    }
    return;
  }

  const loadingInjected = await tryInjectCardOnTab(tabId, { state: 'loading', phone: rawPhone });

  try {
    const out = await lookupSingleNumber(rawPhone, settings.defaultCountry, false);
    if (loadingInjected) {
      await tryInjectCardOnTab(tabId, {
        state: 'result',
        result: out.result,
        credits: out.settings ? out.settings.creditsRemaining : null
      });
    } else {
      await storageSet({ [PENDING_LOOKUP_KEY]: { phone: rawPhone, result: out.result, ts: Date.now() } });
      chrome.windows.create({
        url: chrome.runtime.getURL('popup.html?standalone=1'),
        type: 'popup',
        width: 404,
        height: 590
      });
    }
  } catch (err) {
    if (loadingInjected) {
      await tryInjectCardOnTab(tabId, {
        state: 'error',
        message: err.message || 'Lookup failed.',
        topupUrl: err.topup_url || null
      });
    }
  }
});

// ---------------- Message Bus for Popup UI ----------------

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    const action = msg && msg.action;
    if (action === 'get_state') {
      const [settings, cacheMap, histData, pendingData] = await Promise.all([
        getSettings(),
        getValidCacheMap(),
        storageGet([HISTORY_STORAGE_KEY]),
        storageGet([PENDING_LOOKUP_KEY])
      ]);
      const pending = pendingData[PENDING_LOOKUP_KEY] || null;
      if (pending) {
        await storageSet({ [PENDING_LOOKUP_KEY]: null });
      }
      return {
        ok: true,
        settings,
        cacheCount: Object.keys(cacheMap).length,
        history: Array.isArray(histData[HISTORY_STORAGE_KEY]) ? histData[HISTORY_STORAGE_KEY] : [],
        pendingLookup: pending
      };
    }

    if (action === 'save_settings') {
      const next = await saveSettings(msg.patch || {});
      return { ok: true, settings: next };
    }

    if (action === 'provision_sandbox') {
      return await provisionSandboxKey(msg.email);
    }

    if (action === 'verify_key') {
      return await fetchAccountWallet(msg.apiKey);
    }

    if (action === 'lookup_single') {
      return await lookupSingleNumber(msg.phone, msg.country, Boolean(msg.bypassCache));
    }

    if (action === 'preview_batch') {
      return await previewBatchCost(msg.phones, msg.country);
    }

    if (action === 'lookup_batch') {
      return await lookupBatchNumbers(msg.phones, msg.country);
    }

    if (action === 'clear_cache_and_history') {
      const toClear = {};
      if (msg.clearCache) toClear[CACHE_STORAGE_KEY] = {};
      if (msg.clearHistory) toClear[HISTORY_STORAGE_KEY] = [];
      await storageSet(toClear);
      return { ok: true };
    }

    throw new Error(`Unknown action: ${action}`);
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({
      ok: false,
      code: err.code || 'ERROR',
      status: err.status || null,
      error: err.message || String(err),
      topup_url: err.topup_url || null
    }));

  return true; // keep async sendResponse channel open
});
