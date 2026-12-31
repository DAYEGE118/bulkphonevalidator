'use strict';

let currentSettings = { apiKey: '', defaultCountry: 'US', mode: 'test', creditsRemaining: null };
let currentSingleResult = null;
let currentBatchResults = [];
let currentBatchFilter = 'all';
let currentHistory = [];
let quoteDebounceTimer = null;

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

function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  ['single', 'batch', 'wallet'].forEach((name) => {
    const panel = $(`tab-${name}`);
    if (panel) panel.classList.toggle('hidden', name !== tabName);
  });
}

function updateWalletHeader(settings, cacheCount) {
  currentSettings = settings || currentSettings;
  const dot = $('walletModeDot');
  const txt = $('walletPillText');
  const banner = $('onboardBanner');

  if (!currentSettings.apiKey) {
    dot.className = 'mode-dot';
    txt.textContent = 'Setup $0 Key';
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
    if (currentSettings.mode === 'live') {
      dot.className = 'mode-dot live';
      const cred = currentSettings.creditsRemaining != null ? `${currentSettings.creditsRemaining.toLocaleString()} checks` : 'LIVE LRN';
      txt.textContent = cred;
    } else {
      dot.className = 'mode-dot test';
      txt.textContent = 'SANDBOX · $0';
    }
  }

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

function renderSingleResult(r) {
  currentSingleResult = r;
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
    box.innerHTML = '<div class="empty-hint">No lookups yet. Highlight any phone number on a page or check one above.</div>';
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
  setStatus('singleStatus', 'Querying telecom routing…');
  $('checkSingleBtn').disabled = true;

  const res = await sendBg('lookup_single', { phone, country, bypassCache });
  $('checkSingleBtn').disabled = false;

  if (!res.ok) {
    if (res.code === 'NO_API_KEY') {
      $('onboardBanner').classList.remove('hidden');
      setStatus('singleStatus', 'Mint an instant $0 Sandbox Key above (10s) or paste your API key first.', 'err');
      $('quickSandboxEmail').focus();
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
  const seenDigits = new Set();

  const pushCandidate = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    // Exclude ISO dates (2026-12-31) or dimensions (1280x800)
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean) || /\d+x\d+/i.test(clean)) return;
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return;
    const dedupKey = (digits.length === 11 && digits.startsWith('1')) ? digits.slice(1) : digits;
    if (!seenDigits.has(dedupKey)) {
      seenDigits.add(dedupKey);
      found.push(clean);
    }
  };

  // 1. Explicit tel: links
  document.querySelectorAll('a[href^="tel:"]').forEach((a) => {
    const raw = decodeURIComponent(String(a.getAttribute('href') || '').replace(/^tel:/i, '')).split('?')[0];
    pushCandidate(raw);
  });

  // 2. Visible formatted phone numbers (US/CA NANPA & International E.164)
  const bodyText = (document.body && document.body.innerText) ? document.body.innerText.slice(0, 250000) : '';
  const regex = /(?:\+[1-9]\d{0,2}[\s.-]?)?\([2-9]\d{2}\)[\s.-]?\d{3}[\s.-]?\d{4}\b|\b(?:\+?1[\s.-])?[2-9]\d{2}[\s.-]\d{3}[\s.-]\d{4}\b|\+[1-9]\d{7,14}\b/g;
  let m;
  while ((m = regex.exec(bodyText)) !== null && found.length < 500) {
    pushCandidate(m[0]);
  }
  return found;
}

async function updateBatchQuote() {
  const phones = parsePhoneListText($('batchTextarea').value);
  const btn = $('runBatchBtn');
  const qText = $('batchQuoteText');

  if (phones.length === 0) {
    qText.textContent = '0 numbers · 30-day local cache hits & 4xx/5xx errors always $0.';
    btn.disabled = true;
    return;
  }

  const res = await sendBg('preview_batch', { phones, country: $('countrySelect').value });
  if (!res.ok) return;

  btn.disabled = false;
  const costPart = res.mode === 'live'
    ? `Est. $${res.estimated_usd.toFixed(4)}`
    : '$0.00 (Sandbox)';
  qText.textContent = `${res.total_non_blank} rows · ${res.local_cache_hits_0_usd} in 30d $0 cache · Net ${res.net_api_lookups} API (${costPart})`;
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

  $('countrySelect').addEventListener('change', async () => {
    await sendBg('save_settings', { patch: { defaultCountry: $('countrySelect').value } });
    updateBatchQuote();
  });

  $('checkSingleBtn').addEventListener('click', () => runSingleLookup(false));
  $('refreshLiveBtn').addEventListener('click', () => runSingleLookup(true));
  $('phoneInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSingleLookup(false);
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
    if ($('phoneInput').value.trim()) {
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
  });

  // Batch & Page Scanner
  $('batchTextarea').addEventListener('input', () => {
    clearTimeout(quoteDebounceTimer);
    quoteDebounceTimer = setTimeout(updateBatchQuote, 180);
  });

  $('scanPageBtn').addEventListener('click', async () => {
    setStatus('batchStatus', 'Scanning active tab for phone numbers…');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
        setStatus('batchStatus', 'Open a standard webpage (CRM, directory, or lead list) to scan.', 'err');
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
      $('batchTextarea').value = list.join('\n');
      setStatus('batchStatus', `Extracted ${list.length} unique phone number(s). Review cost quote below before running.`, 'ok');
      await updateBatchQuote();
    } catch (err) {
      setStatus('batchStatus', 'Cannot scan restricted browser page. Paste numbers manually below.', 'err');
    }
  });

  $('runBatchBtn').addEventListener('click', async () => {
    const phones = parsePhoneListText($('batchTextarea').value);
    if (!phones.length) return;
    $('runBatchBtn').disabled = true;
    setStatus('batchStatus', `Validating ${phones.length} phone number(s)…`);
    const res = await sendBg('lookup_batch', { phones, country: $('countrySelect').value });
    $('runBatchBtn').disabled = false;

    if (!res.ok) {
      if (res.code === 'NO_API_KEY') {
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
    await updateBatchQuote();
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

  // Initial load + handle pending context-menu lookup or highlighted text
  const init = await refreshState();
  if (init && init.pendingLookup) {
    if (init.pendingLookup.phone) {
      $('phoneInput').value = init.pendingLookup.phone;
    }
    if (init.pendingLookup.result) {
      renderSingleResult(init.pendingLookup.result);
    } else if (init.pendingLookup.phone && currentSettings.apiKey) {
      runSingleLookup(false);
    }
    return;
  }

  const sel = await tryGrabActiveTabSelection();
  if (sel) {
    $('phoneInput').value = sel;
    if (currentSettings.apiKey) {
      runSingleLookup(false);
    }
  }
});
