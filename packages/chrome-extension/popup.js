'use strict';

let currentSettings = { apiKey: '', defaultCountry: 'US', mode: 'test', creditsRemaining: null };
let currentActiveTab = 'batch';
let currentSingleResult = null;
let currentLocalSingle = null;
let currentLocalClean = null;
let currentBatchResults = [];
let currentBatchFilter = 'all';
let currentHistory = [];
let onboardDismissed = false;
let quoteDebounceTimer = null;

const COUNTRY_DIAL_CODES = {
  US: '1',
  CA: '1',
  GB: '44',
  AU: '61',
  DE: '49',
  FR: '33',
  MX: '52',
  IN: '91',
  BR: '55'
};

function sendBg(action, payload = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action, ...payload }, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(res || { ok: false, error: 'Empty response from background worker.' });
    });
  });
}

function $(id) {
  return document.getElementById(id);
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setStatus(elId, text, type = '') {
  const el = $(elId);
  if (!el) return;
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = text;
  el.className = `status-msg ${type}`.trim();
  el.classList.remove('hidden');
}

function syncOnboardBannerVisibility() {
  const banner = $('onboardBanner');
  if (!banner) return;
  if (currentSettings.apiKey || onboardDismissed) {
    banner.classList.add('hidden');
    return;
  }
  // Free Local Scan tab stays zero-friction with zero login wall on top
  banner.classList.toggle('hidden', currentActiveTab !== 'single');
}

function switchTab(tabName) {
  currentActiveTab = tabName;
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  ['batch', 'single', 'wallet'].forEach((name) => {
    const panel = $(`tab-${name}`);
    if (panel) panel.classList.toggle('hidden', name !== tabName);
  });
  syncOnboardBannerVisibility();
  if (tabName === 'batch' && currentSettings.apiKey) {
    updateBatchQuote();
  }
}

function updateWalletHeader(settings, cacheCount) {
  currentSettings = settings || currentSettings;
  const dot = $('walletModeDot');
  const txt = $('walletPillText');

  if (!currentSettings.apiKey) {
    dot.className = 'mode-dot';
    txt.textContent = 'Free Local Mode';
  } else if (currentSettings.mode === 'live') {
    dot.className = 'mode-dot live';
    const cred = currentSettings.creditsRemaining != null ? `${currentSettings.creditsRemaining.toLocaleString()} checks` : 'LIVE LRN';
    txt.textContent = cred;
  } else {
    dot.className = 'mode-dot test';
    txt.textContent = 'SANDBOX · $0';
  }

  syncOnboardBannerVisibility();
  updateUpgradeBarMode();

  if ($('apiKeyInput') && currentSettings.apiKey && !$('apiKeyInput').value) {
    $('apiKeyInput').value = currentSettings.apiKey;
  }
  if ($('countrySelect') && currentSettings.defaultCountry) {
    $('countrySelect').value = currentSettings.defaultCountry;
  }
  if ($('cacheStatsText') && cacheCount != null) {
    $('cacheStatsText').textContent = `${cacheCount} numbers cached ($0 repeat lookups)`;
  }
}

function updateUpgradeBarMode() {
  const noKeyBox = $('upgradeNoKeyActions');
  const hasKeyBox = $('upgradeHasKeyActions');
  const subEl = $('upgradeSubText');
  if (!noKeyBox || !hasKeyBox) return;
  const hasKey = Boolean(currentSettings.apiKey);
  noKeyBox.classList.toggle('hidden', hasKey);
  hasKeyBox.classList.toggle('hidden', !hasKey);
  if (subEl) {
    subEl.textContent = hasKey
      ? 'Preview exact cost (30d local cache = $0) and run live carrier / VoIP screening on your clean list.'
      : 'Local E.164 cleanup is 100% free ($0). Unlock live carrier, porting & VoIP screening with 100 free checks.';
  }
}

// ---------------- 100% Local Free Phone Normalization & Anti-555 Cleaner ($0 Upstream Cost) ----------------

function normalizeSinglePhoneLocally(rawInput, defaultCountry = 'US') {
  const raw = String(rawInput == null ? '' : rawInput).trim();
  if (!raw) return { ok: false, reason: 'blank', raw };
  // Reject ISO dates, pixel dimensions, or obvious currency strings
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw) || /\d+x\d+/i.test(raw) || /^\$[\d,.]+$/.test(raw)) {
    return { ok: false, reason: 'invalid_format', raw };
  }
  // Strip trailing phone extension (e.g. "ext 123", "x104") before counting digits
  const core = raw.replace(/\s*(?:ext\.?|extension|x)\s*\d{1,6}\s*$/i, '').trim();
  // Reject scientific notation or strings containing unexpected letters
  if (/[a-zA-Z]/.test(core)) {
    return { ok: false, reason: 'invalid_chars', raw };
  }

  const cc = String(defaultCountry || 'US').toUpperCase();
  const dialCode = COUNTRY_DIAL_CODES[cc] || '1';
  const hasPlus = core.startsWith('+');
  const digits = core.replace(/\D/g, '');
  let e164Digits = '';

  if (hasPlus) {
    if (digits.length < 7 || digits.length > 15 || digits.startsWith('0')) {
      return { ok: false, reason: 'invalid_length', raw };
    }
    e164Digits = digits;
  } else if (core.startsWith('00') && digits.length >= 9 && digits.length <= 17) {
    const stripped = digits.slice(2);
    if (stripped.length < 7 || stripped.length > 15 || stripped.startsWith('0')) {
      return { ok: false, reason: 'invalid_length', raw };
    }
    e164Digits = stripped;
  } else if (cc === 'US' || cc === 'CA') {
    if (digits.length === 10) {
      e164Digits = '1' + digits;
    } else if (digits.length === 11 && digits.startsWith('1')) {
      e164Digits = digits;
    } else {
      return { ok: false, reason: 'invalid_length', raw };
    }
  } else {
    let localDigits = digits.replace(/^0+/, '');
    if (!localDigits) return { ok: false, reason: 'invalid_length', raw };
    if (localDigits.startsWith(dialCode) && localDigits.length >= 9 && localDigits.length <= 15) {
      e164Digits = localDigits;
    } else {
      e164Digits = dialCode + localDigits;
    }
    if (e164Digits.length < 8 || e164Digits.length > 15) {
      return { ok: false, reason: 'invalid_length', raw };
    }
  }

  // NANPA (+1) structural & fictional 555 test-range filter
  if (e164Digits.startsWith('1')) {
    if (e164Digits.length !== 11) {
      return { ok: false, reason: 'invalid_length', raw };
    }
    const npa = e164Digits.slice(1, 4);
    const nxx = e164Digits.slice(4, 7);
    const line = e164Digits.slice(7, 11);
    const ten = e164Digits.slice(1);

    if (!/^[2-9]\d{2}$/.test(npa) || !/^[2-9]\d{2}$/.test(nxx)) {
      return { ok: false, reason: 'invalid_nanpa', raw };
    }
    if (/^[2-9]11$/.test(npa) || /^[2-9]11$/.test(nxx)) {
      return { ok: false, reason: 'invalid_service_code', raw };
    }
    // Reserved fictional NANPA 555-0100..555-0199 + classic dummy 555-5555 / 555-1212
    const lineNum = Number(line);
    if (nxx === '555' && ((lineNum >= 100 && lineNum <= 199) || line === '5555' || line === '1212')) {
      return { ok: false, reason: 'fictional_555', raw, candidateE164: '+' + e164Digits };
    }
    if (/^(\d)\1{9}$/.test(ten) || ten === '1234567890' || ten === '9876543210') {
      return { ok: false, reason: 'invalid_dummy', raw };
    }
  } else {
    const sub = e164Digits.slice(dialCode.length);
    if (sub.length >= 6 && /^(\d)\1+$/.test(sub)) {
      return { ok: false, reason: 'invalid_dummy', raw };
    }
  }

  const countryGuess = e164Digits.startsWith('1') ? 'US/CA' : (hasPlus ? 'INTL' : cc);
  return {
    ok: true,
    raw,
    e164: '+' + e164Digits,
    countryGuess
  };
}

function cleanAndNormalizePhonesLocally(rawEntries, defaultCountry = 'US') {
  const seenE164 = new Set();
  const cleanItems = [];
  const droppedItems = [];
  const stats = {
    totalInput: 0,
    cleanCount: 0,
    duplicatesRemoved: 0,
    fictional555Removed: 0,
    invalidRemoved: 0
  };

  for (const entry of (Array.isArray(rawEntries) ? rawEntries : [])) {
    const raw = typeof entry === 'string' ? entry : String(entry && entry.raw ? entry.raw : '');
    const source = (entry && typeof entry === 'object' && entry.source) ? String(entry.source) : 'paste';
    if (!raw.trim()) continue;
    stats.totalInput++;

    const norm = normalizeSinglePhoneLocally(raw, defaultCountry);
    if (!norm.ok) {
      if (norm.reason === 'fictional_555') {
        stats.fictional555Removed++;
      } else {
        stats.invalidRemoved++;
      }
      droppedItems.push({ raw, reason: norm.reason, source });
      continue;
    }

    if (seenE164.has(norm.e164)) {
      stats.duplicatesRemoved++;
      droppedItems.push({ raw, e164: norm.e164, reason: 'duplicate', source });
      continue;
    }

    seenE164.add(norm.e164);
    cleanItems.push({
      raw: norm.raw,
      e164: norm.e164,
      countryGuess: norm.countryGuess,
      source
    });
  }

  stats.cleanCount = cleanItems.length;
  return { cleanItems, droppedItems, stats };
}

function renderLocalCleanPanel(cleanResult) {
  currentLocalClean = cleanResult;
  const wrap = $('localCleanWrap');
  const listEl = $('localCleanList');
  if (!wrap || !listEl) return;

  if (!cleanResult || cleanResult.stats.totalInput === 0) {
    wrap.classList.add('hidden');
    return;
  }

  wrap.classList.remove('hidden');
  const { cleanItems, stats } = cleanResult;
  $('locCntClean').textContent = String(stats.cleanCount);
  $('locCntDup').textContent = String(stats.duplicatesRemoved);
  $('locCntDrop').textContent = String(stats.fictional555Removed + stats.invalidRemoved);

  $('copyLocalCleanBtn').disabled = cleanItems.length === 0;
  $('exportLocalCsvBtn').disabled = cleanItems.length === 0;

  if (cleanItems.length === 0) {
    listEl.innerHTML = '<div class="empty-hint" style="padding:8px 10px;">All extracted items were fictional 555 test numbers or invalid lengths.</div>';
  } else {
    listEl.innerHTML = cleanItems.map((item) => `
      <div class="b-row">
        <div>
          <div class="b-num">${esc(item.e164)}</div>
          <div class="b-meta">Raw: ${esc(item.raw)} · ${esc(item.countryGuess)} · Local E.164 ($0)</div>
        </div>
        <span class="src-badge">${esc(item.source === 'tel' ? 'tel: link' : (item.source === 'page' ? 'page text' : 'cleaned'))}</span>
      </div>
    `).join('');
  }

  updateUpgradeBarMode();
}

function exportLocalCleanCsv(cleanItems, filename) {
  const escCsv = (val) => {
    const s = String(val == null ? '' : val);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ['e164_format,raw_input,country_guess,source,local_status'];
  for (const item of cleanItems) {
    lines.push([item.e164, item.raw, item.countryGuess, item.source, 'LOCAL_CLEAN_E164'].map(escCsv).join(','));
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------- Live Lookup Rendering ----------------

function deriveAction(r) {
  if (!r || !r.valid || r.line_type === 'invalid') return 'DROP_INVALID';
  if (r.recommended_action) return String(r.recommended_action);
  if (r.is_disposable_voip || Number(r.risk_score || 0) >= 65) return 'BLOCK_DISPOSABLE';
  if (r.line_type === 'voip') return 'REVIEW_VOIP';
  if (r.line_type === 'landline' || r.line_type === 'toll_free') return 'VOICE_ONLY';
  return 'SEND_SMS';
}

function verdictClass(action) {
  if (action === 'SEND_SMS') return 'ok';
  if (action === 'VOICE_ONLY') return 'info';
  if (action === 'REVIEW_VOIP') return 'warn';
  return 'bad';
}

function renderLocalSinglePreview(norm) {
  currentLocalSingle = norm;
  const card = $('localSingleCard');
  $('singleResultCard').classList.add('hidden');
  if (!norm) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  const badge = $('locSingleBadge');
  if (norm.ok) {
    $('locSingleE164').textContent = norm.e164;
    $('locSingleSub').textContent = `Raw: ${norm.raw} · Free Local E.164 Check ($0 · No Login)`;
    badge.textContent = 'VALID_FORMAT';
    badge.className = 'verdict ok';
    $('copyLocalSingleBtn').classList.remove('hidden');
  } else {
    $('locSingleE164').textContent = norm.candidateE164 || norm.raw;
    $('locSingleSub').textContent = norm.reason === 'fictional_555'
      ? 'Detected reserved fictional 555 test number (filtered locally at $0).'
      : `Invalid phone format/length (${norm.reason}) · Free Local Check ($0).`;
    badge.textContent = norm.reason === 'fictional_555' ? 'FICTIONAL_555' : 'INVALID_FORMAT';
    badge.className = 'verdict bad';
    $('copyLocalSingleBtn').classList.add('hidden');
  }
}

function renderSingleResult(r) {
  currentSingleResult = r;
  $('localSingleCard').classList.add('hidden');
  const card = $('singleResultCard');
  if (!r) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');

  const action = deriveAction(r);
  $('resE164').textContent = r.e164_format || r.input || '—';

  const billingTag = r._local_cache_hit
    ? '$0 · 30d Local Cache'
    : (r.lrn_checked === false ? '$0 · Sandbox Pre-Scan' : 'Live LRN Verified');
  $('resSub').textContent = `${r.national_format || r.input || ''} · ${billingTag}`;

  const vEl = $('resVerdict');
  vEl.textContent = action;
  vEl.className = `verdict ${verdictClass(action)}`;

  $('resLineType').textContent = String(r.line_type || 'invalid').toUpperCase();
  const riskStr = r.risk_score != null ? `${r.risk_score} / 100` : '—';
  $('resRisk').textContent = r.is_disposable_voip ? `${riskStr} (Disposable)` : riskStr;

  const carrierStr = r.carrier || (r.valid ? 'Unlisted Carrier' : 'Invalid Number');
  $('resCarrier').textContent = r.ocn ? `${carrierStr} · OCN ${r.ocn}` : carrierStr;

  $('resPorted').textContent = r.lrn_checked === false
    ? 'Sandbox (N/A)'
    : (r.ported ? 'Yes (NPAC Ported)' : 'No (Native Block)');

  const locParts = [r.locality, r.region, r.country].filter(Boolean).join(', ');
  const tzPart = r.timezone ? ` (${r.timezone.replace(/^America\//, '')})` : '';
  $('resLocation').textContent = (locParts || '—') + tzPart;

  $('sandboxUpgradeNote').classList.toggle('hidden', r.lrn_checked !== false);
}

function renderHistory(list) {
  currentHistory = Array.isArray(list) ? list : [];
  const box = $('historyList');
  if (!box) return;
  if (currentHistory.length === 0) {
    box.innerHTML = '<div class="empty-hint">No lookups yet. Scan any webpage free or check a number above.</div>';
    return;
  }
  box.innerHTML = currentHistory.map((item, idx) => {
    const act = deriveAction(item);
    return `
      <div class="h-row" data-idx="${idx}">
        <div>
          <div class="b-num">${esc(item.e164_format || item.input)}</div>
          <div class="b-meta">${esc(String(item.line_type || '').toUpperCase())} · ${esc(item.carrier || '—')}</div>
        </div>
        <span class="verdict ${verdictClass(act)}">${esc(act)}</span>
      </div>
    `;
  }).join('');

  box.querySelectorAll('.h-row').forEach((row) => {
    row.addEventListener('click', () => {
      const item = currentHistory[Number(row.dataset.idx)];
      if (!item) return;
      $('phoneInput').value = item.e164_format || item.input || '';
      switchTab('single');
      runSingleLookup(false);
    });
  });
}

async function refreshState() {
  const res = await sendBg('get_state');
  if (!res.ok) return res;
  updateWalletHeader(res.settings, res.cacheCount);
  renderHistory(res.history);
  return res;
}

async function runSingleLookup(bypassCache = false) {
  const phone = $('phoneInput').value.trim();
  const country = $('countrySelect').value;
  if (!phone) {
    setStatus('singleStatus', 'Enter or highlight a phone number to validate.', 'err');
    return;
  }

  // Zero-login graceful local check when no API key is saved yet
  if (!currentSettings.apiKey) {
    const localNorm = normalizeSinglePhoneLocally(phone, country);
    renderLocalSinglePreview(localNorm);
    onboardDismissed = false;
    syncOnboardBannerVisibility();
    setStatus('singleStatus', 'Local E.164 format checked ($0). Connect a free key above for live carrier & VoIP routing.', 'ok');
    return;
  }

  setStatus('singleStatus', 'Querying telecom routing…');
  $('checkSingleBtn').disabled = true;

  const res = await sendBg('lookup_single', { phone, country, bypassCache });
  $('checkSingleBtn').disabled = false;

  if (!res.ok) {
    if (res.code === 'NO_API_KEY') {
      const localNorm = normalizeSinglePhoneLocally(phone, country);
      renderLocalSinglePreview(localNorm);
      onboardDismissed = false;
      syncOnboardBannerVisibility();
      setStatus('singleStatus', 'Local format checked ($0). Mint a $0 Sandbox Key above for live carrier/VoIP lookup.', 'err');
      return;
    }
    setStatus('singleStatus', res.error || 'Lookup failed.', 'err');
    return;
  }

  setStatus('singleStatus', '');
  renderSingleResult(res.result);
  await refreshState();
}

// ---------------- Active-Tab Selection & Page Phone Scanner ----------------

function parsePhoneListText(rawText) {
  const lines = String(rawText || '')
    .split(/[\r\n,;|\t]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return lines.slice(0, 1000);
}

async function tryGrabActiveTabSelection() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) return '';
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(window.getSelection ? window.getSelection().toString() : '').trim().slice(0, 80)
    });
    const text = String(result || '').trim();
    const digits = text.replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return text;
    }
  } catch (_) {}
  return '';
}

function extractPhonesFromDomInTab() {
  const found = [];

  const pushCandidate = (raw, source) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    // Exclude ISO dates (2027-01-01), dimensions (1280x800), currency amounts
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean) || /\d+x\d+/i.test(clean) || /^\$[\d,.]+$/.test(clean)) return;
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return;
    found.push({ raw: clean, source });
  };

  // 1. Explicit tel: links
  document.querySelectorAll('a[href^="tel:"]').forEach((a) => {
    const raw = decodeURIComponent(String(a.getAttribute('href') || '').replace(/^tel:/i, '')).split('?')[0];
    pushCandidate(raw, 'tel');
  });

  // 2. Visible formatted phone numbers (US/CA NANPA & International E.164 with spaces/hyphens)
  const bodyText = (document.body && document.body.innerText) ? document.body.innerText.slice(0, 250000) : '';
  const regex = /(?:\+[1-9]\d{0,2}[ .-]?)?\([2-9]\d{2}\)[ .-]?\d{3}[ .-]?\d{4}\b|\b(?:\+?1[ .-])?[2-9]\d{2}[ .-]\d{3}[ .-]\d{4}\b|\+[1-9](?:[ .-]?\d){7,14}\b/g;
  let m;
  while ((m = regex.exec(bodyText)) !== null && found.length < 1000) {
    pushCandidate(m[0], 'page');
  }
  return found;
}

async function runLocalCleanerOnTextarea(entriesOverride = null) {
  const country = $('countrySelect') ? $('countrySelect').value : currentSettings.defaultCountry;
  const entries = entriesOverride || parsePhoneListText($('batchTextarea').value).map((raw) => ({ raw, source: 'paste' }));

  if (!entries.length) {
    renderLocalCleanPanel(null);
    setStatus('batchStatus', '');
    await updateBatchQuote([]);
    return null;
  }

  const cleaned = cleanAndNormalizePhonesLocally(entries, country);
  renderLocalCleanPanel(cleaned);

  const s = cleaned.stats;
  const dropTotal = s.fictional555Removed + s.invalidRemoved;
  if (entriesOverride) {
    $('batchTextarea').value = cleaned.cleanItems.map((x) => x.e164).join('\n');
    setStatus(
      'batchStatus',
      `Free local clean done ($0): ${s.cleanCount} clean E.164 · ${s.duplicatesRemoved} duplicate(s) removed · ${dropTotal} fake 555/invalid dropped.`,
      s.cleanCount > 0 ? 'ok' : 'err'
    );
  }

  await updateBatchQuote(cleaned.cleanItems.map((x) => x.e164));
  return cleaned;
}

async function updateBatchQuote(explicitPhones = null) {
  const phones = Array.isArray(explicitPhones)
    ? explicitPhones
    : (currentLocalClean && currentLocalClean.cleanItems.length
        ? currentLocalClean.cleanItems.map((x) => x.e164)
        : parsePhoneListText($('batchTextarea').value));
  const btn = $('runBatchBtn');
  const qText = $('batchQuoteText');
  if (!btn || !qText) return;

  if (phones.length === 0) {
    qText.textContent = '0 clean numbers · 30d local cache = $0.';
    btn.disabled = true;
    return;
  }

  const res = await sendBg('preview_batch', { phones, country: $('countrySelect').value });
  if (!res.ok) return;

  btn.disabled = false;
  const costPart = res.mode === 'live'
    ? `Est. $${res.estimated_usd.toFixed(4)}`
    : '$0.00 (Sandbox)';
  qText.textContent = `${res.unique_numbers} clean · ${res.local_cache_hits_0_usd} in 30d $0 cache · Net ${res.net_api_lookups} API (${costPart})`;
}

function renderBatchTable() {
  const wrap = $('batchResultsWrap');
  const body = $('batchTableBody');
  if (!currentBatchResults.length) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');

  const cleanMobiles = currentBatchResults.filter((r) => r.valid && r.line_type === 'mobile' && !r.is_disposable_voip);
  const flagged = currentBatchResults.filter((r) => !(r.valid && r.line_type === 'mobile' && !r.is_disposable_voip));

  $('cntAll').textContent = String(currentBatchResults.length);
  $('cntMobile').textContent = String(cleanMobiles.length);
  $('cntFlagged').textContent = String(flagged.length);

  const rows = currentBatchFilter === 'mobile'
    ? cleanMobiles
    : (currentBatchFilter === 'flagged' ? flagged : currentBatchResults);

  body.innerHTML = rows.map((r) => {
    const act = deriveAction(r);
    const tag = r._local_cache_hit ? ' · $0 Cache' : '';
    return `
      <div class="b-row">
        <div>
          <div class="b-num">${esc(r.e164_format || r.input)}</div>
          <div class="b-meta">${esc(String(r.line_type || 'invalid').toUpperCase())} · ${esc(r.carrier || 'Invalid')}${esc(tag)}</div>
        </div>
        <span class="verdict ${verdictClass(act)}">${esc(act)}</span>
      </div>
    `;
  }).join('');
}

function toCsvDownload(rows, filename) {
  const headers = [
    'input',
    'e164_format',
    'valid',
    'line_type',
    'carrier',
    'ported',
    'is_disposable_voip',
    'risk_score',
    'recommended_action',
    'region',
    'locality',
    'local_cache_hit'
  ];
  const escCsv = (val) => {
    const s = String(val == null ? '' : val);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      r.input,
      r.e164_format || '',
      Boolean(r.valid),
      r.line_type || '',
      r.carrier || '',
      Boolean(r.ported),
      Boolean(r.is_disposable_voip),
      r.risk_score != null ? r.risk_score : '',
      deriveAction(r),
      r.region || '',
      r.locality || '',
      Boolean(r._local_cache_hit || r.cached)
    ].map(escCsv).join(','));
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------- Event Bindings ----------------

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('walletPill').addEventListener('click', () => switchTab('wallet'));
  $('jumpPasteKeyBtn').addEventListener('click', () => {
    switchTab('wallet');
    $('apiKeyInput').focus();
  });
  $('dismissOnboardBtn').addEventListener('click', () => {
    onboardDismissed = true;
    syncOnboardBannerVisibility();
  });
  $('openSandboxFromScanBtn').addEventListener('click', () => {
    onboardDismissed = false;
    $('onboardBanner').classList.remove('hidden');
    $('quickSandboxEmail').focus();
  });

  $('countrySelect').addEventListener('change', async () => {
    await sendBg('save_settings', { patch: { defaultCountry: $('countrySelect').value } });
    if ($('batchTextarea').value.trim()) {
      await runLocalCleanerOnTextarea();
    }
  });

  $('checkSingleBtn').addEventListener('click', () => runSingleLookup(false));
  $('refreshLiveBtn').addEventListener('click', () => runSingleLookup(true));
  $('phoneInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSingleLookup(false);
  });

  $('copyLocalSingleBtn').addEventListener('click', () => {
    if (!currentLocalSingle || !currentLocalSingle.e164) return;
    navigator.clipboard.writeText(currentLocalSingle.e164).then(() => {
      $('copyLocalSingleBtn').textContent = 'Copied!';
      setTimeout(() => { $('copyLocalSingleBtn').textContent = 'Copy E.164'; }, 1200);
    });
  });

  $('copyE164Btn').addEventListener('click', () => {
    if (!currentSingleResult) return;
    navigator.clipboard.writeText(String(currentSingleResult.e164_format || currentSingleResult.input || '')).then(() => {
      $('copyE164Btn').textContent = 'Copied!';
      setTimeout(() => { $('copyE164Btn').textContent = 'Copy E.164'; }, 1200);
    });
  });

  $('copyJsonBtn').addEventListener('click', () => {
    if (!currentSingleResult) return;
    const clean = { ...currentSingleResult };
    delete clean._local_cache_hit;
    delete clean._cached_at;
    navigator.clipboard.writeText(JSON.stringify(clean, null, 2)).then(() => {
      $('copyJsonBtn').textContent = 'Copied!';
      setTimeout(() => { $('copyJsonBtn').textContent = 'Copy JSON'; }, 1200);
    });
  });

  // Sandbox minting (both top banner and wallet tab)
  async function handleMintSandbox(inputId, btnId, statusId) {
    const email = $(inputId).value.trim();
    $(btnId).disabled = true;
    setStatus(statusId, 'Minting instant $0 Sandbox Key…');
    const res = await sendBg('provision_sandbox', { email });
    $(btnId).disabled = false;
    if (!res.ok) {
      setStatus(statusId, res.error || 'Failed to mint sandbox key.', 'err');
      return;
    }
    $('apiKeyInput').value = res.api_key;
    setStatus(statusId, 'Sandbox key active ($0/lookup)! Ready to validate.', 'ok');
    await refreshState();
    await updateBatchQuote();
    if (currentActiveTab === 'single' && $('phoneInput').value.trim()) {
      runSingleLookup(false);
    }
  }

  $('quickSandboxBtn').addEventListener('click', () => handleMintSandbox('quickSandboxEmail', 'quickSandboxBtn', 'onboardMsg'));
  $('walletSandboxBtn').addEventListener('click', () => handleMintSandbox('walletSandboxEmail', 'walletSandboxBtn', 'keyStatusMsg'));

  // API Key Save & Verify
  $('toggleKeyVisBtn').addEventListener('click', () => {
    const inp = $('apiKeyInput');
    const isPwd = inp.type === 'password';
    inp.type = isPwd ? 'text' : 'password';
    $('toggleKeyVisBtn').textContent = isPwd ? 'Hide' : 'Show';
  });

  $('saveKeyBtn').addEventListener('click', async () => {
    const key = $('apiKeyInput').value.trim();
    if (!key) {
      setStatus('keyStatusMsg', 'Paste a valid bpv_live_ or bpv_test_ API key.', 'err');
      return;
    }
    $('saveKeyBtn').disabled = true;
    setStatus('keyStatusMsg', 'Verifying API key with Ashburn gateway…');
    const res = await sendBg('verify_key', { apiKey: key });
    $('saveKeyBtn').disabled = false;
    if (!res.ok) {
      setStatus('keyStatusMsg', res.error || 'Invalid API key.', 'err');
      return;
    }
    const modeLabel = res.settings.mode === 'live'
      ? `LIVE LRN connected (${res.settings.creditsRemaining} lookups available)`
      : 'SANDBOX ($0 pre-scan) connected';
    setStatus('keyStatusMsg', modeLabel, 'ok');
    await refreshState();
    await updateBatchQuote();
  });

  // Free Local Scanner & Batch Scrubber
  $('batchTextarea').addEventListener('input', () => {
    clearTimeout(quoteDebounceTimer);
    quoteDebounceTimer = setTimeout(() => {
      runLocalCleanerOnTextarea();
    }, 180);
  });

  $('cleanLocalBtn').addEventListener('click', async () => {
    const rawList = parsePhoneListText($('batchTextarea').value);
    if (!rawList.length) {
      setStatus('batchStatus', 'Paste phone numbers below or click "Scan & Clean Active Tab (Free)".', 'err');
      return;
    }
    await runLocalCleanerOnTextarea(rawList.map((raw) => ({ raw, source: 'paste' })));
  });

  $('scanPageBtn').addEventListener('click', async () => {
    setStatus('batchStatus', 'Scanning active tab locally ($0 · no network request)…');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
        setStatus('batchStatus', 'Open a standard webpage (directory, CRM, or lead list) to scan locally.', 'err');
        return;
      }
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPhonesFromDomInTab
      });
      const list = Array.isArray(result) ? result : [];
      if (list.length === 0) {
        setStatus('batchStatus', 'No formatted phone numbers detected on the active tab.', 'err');
        return;
      }
      await runLocalCleanerOnTextarea(list);
    } catch (err) {
      setStatus('batchStatus', 'Cannot scan restricted browser page. Paste raw numbers below to clean free.', 'err');
    }
  });

  $('copyLocalCleanBtn').addEventListener('click', () => {
    if (!currentLocalClean || !currentLocalClean.cleanItems.length) return;
    const text = currentLocalClean.cleanItems.map((x) => x.e164).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      $('copyLocalCleanBtn').textContent = `Copied (${currentLocalClean.cleanItems.length})!`;
      setTimeout(() => { $('copyLocalCleanBtn').textContent = 'Copy Clean List'; }, 1200);
    });
  });

  $('exportLocalCsvBtn').addEventListener('click', () => {
    if (!currentLocalClean || !currentLocalClean.cleanItems.length) return;
    exportLocalCleanCsv(
      currentLocalClean.cleanItems,
      `bpv-free-clean-phones-${new Date().toISOString().slice(0, 10)}.csv`
    );
  });

  $('runBatchBtn').addEventListener('click', async () => {
    const phones = (currentLocalClean && currentLocalClean.cleanItems.length)
      ? currentLocalClean.cleanItems.map((x) => x.e164)
      : parsePhoneListText($('batchTextarea').value);
    if (!phones.length) return;
    $('runBatchBtn').disabled = true;
    setStatus('batchStatus', `Running live carrier & VoIP lookup on ${phones.length} clean phone(s)…`);
    const res = await sendBg('lookup_batch', { phones, country: $('countrySelect').value });
    $('runBatchBtn').disabled = false;

    if (!res.ok) {
      if (res.code === 'NO_API_KEY') {
        onboardDismissed = false;
        $('onboardBanner').classList.remove('hidden');
        setStatus('batchStatus', 'Connect a $0 Sandbox Key or bpv_live_ key above first.', 'err');
        return;
      }
      setStatus('batchStatus', res.error || 'Batch validation failed.', 'err');
      return;
    }

    currentBatchResults = res.results || [];
    const s = res.summary || {};
    setStatus('batchStatus', `Done: ${s.mobile || 0} Mobile · ${s.voip || 0} VoIP · ${s.landline || 0} Landline · ${s.invalid || 0} Invalid (${s.local_cache_hits || 0} from $0 cache).`, 'ok');
    renderBatchTable();
    await updateBatchQuote(phones);
    await refreshState();
  });

  document.querySelectorAll('.fpill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.fpill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      currentBatchFilter = pill.dataset.filter;
      renderBatchTable();
    });
  });

  $('copyBatchCleanBtn').addEventListener('click', () => {
    const cleanE164s = currentBatchResults
      .filter((r) => r.valid && r.line_type === 'mobile' && !r.is_disposable_voip)
      .map((r) => r.e164_format || r.input);
    navigator.clipboard.writeText(cleanE164s.join('\n')).then(() => {
      $('copyBatchCleanBtn').textContent = `Copied (${cleanE164s.length})!`;
      setTimeout(() => { $('copyBatchCleanBtn').textContent = 'Copy E.164'; }, 1200);
    });
  });

  $('exportBatchCsvBtn').addEventListener('click', () => {
    if (!currentBatchResults.length) return;
    toCsvDownload(currentBatchResults, `bpv-clean-leads-${new Date().toISOString().slice(0, 10)}.csv`);
  });

  $('exportHistoryCsvBtn').addEventListener('click', () => {
    if (!currentHistory.length) return;
    toCsvDownload(currentHistory, `bpv-lookup-history-${new Date().toISOString().slice(0, 10)}.csv`);
  });

  $('clearCacheBtn').addEventListener('click', async () => {
    await sendBg('clear_cache_and_history', { clearCache: true, clearHistory: true });
    await refreshState();
    setStatus('keyStatusMsg', 'Cleared local 30-day cache & lookup history.', 'ok');
  });

  // Initial load + smart default tab selection
  const init = await refreshState();
  if (init && init.pendingLookup) {
    switchTab('single');
    if (init.pendingLookup.phone) {
      $('phoneInput').value = init.pendingLookup.phone;
    }
    if (init.pendingLookup.result) {
      renderSingleResult(init.pendingLookup.result);
    } else if (init.pendingLookup.phone) {
      runSingleLookup(false);
    }
    return;
  }

  const sel = await tryGrabActiveTabSelection();
  if (sel) {
    switchTab('single');
    $('phoneInput').value = sel;
    runSingleLookup(false);
    return;
  }

  // Zero-login users land directly on Free Local Scan & Clean tab; authenticated users land on Single Lookup
  switchTab(currentSettings.apiKey ? 'single' : 'batch');
});
