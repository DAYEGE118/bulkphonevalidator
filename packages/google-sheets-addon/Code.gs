/**
 * @OnlyCurrentDoc
 *
 * BulkPhoneValidator Official Google Sheets Sidebar & =BPV_* Custom Formula Add-on (v1.2.0)
 * Gateway: https://api.bulkphonevalidator.com/v1 (US-East Ashburn · Direct Live NPAC LRN & Global Carrier Routing)
 * Docs:    https://bulkphonevalidator.com/integrations/google-sheets
 * License: MIT
 *
 * Features:
 *   1. Visual HTML Sidebar with auto-sniffed phone column & 10-second $0 bpv_test_ sandbox key minting
 *   2. Pre-run exact USD cost quote ($0.0035/row flat; $0.0033 at 250k+; $0.0031 at 1M+; blank rows $0)
 *   3. Non-destructive 7-column telecom enrichment + 24h SHA-256 Idempotency-Key + 6-min execution checkpoint
 *   4. 6 Custom Formulas (=BPV_VALIDATE, =BPV_LINE_TYPE, =BPV_CARRIER, =BPV_VOIP_RISK, =BPV_E164, =BPV_SMS_SAFE)
 *      supporting single cells (A2) or vertical ranges (A2:A100) with 6h CacheService + 1-click spill-safe freeze
 */

var BPV_BASE_URL = 'https://api.bulkphonevalidator.com/v1';
var BPV_CLIENT_VERSION = 'gsheets-addon/1.2.0';
var BPV_DEFAULT_COUNTRY = 'US';
var BPV_CACHE_TTL_SEC = 21600; // 6 hours (Google Apps Script CacheService max)
var BPV_MAX_WALL_MS = 275000;  // Safe 4m35s checkpoint under Google's 6-min execution ceiling

var BPV_OUTPUT_HEADERS = [
  'BPV_Clean_E164',
  'BPV_Line_Type',
  'BPV_Live_Carrier',
  'BPV_Ported',
  'BPV_VoIP_Risk_0_100',
  'BPV_TCPA_Quiet_Hours',
  'BPV_SMS_Action'
];

/**
 * Google Workspace Marketplace install hook.
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Adds BulkPhoneValidator menu under Extensions (Add-on mode) and top toolbar (bound script mode).
 */
function onOpen(e) {
  var ui = SpreadsheetApp.getUi();
  try {
    ui.createAddonMenu()
      .addItem('Open Phone Scrubber Sidebar', 'bpvOpenSidebar')
      .addItem('Quick Validate Column A (With USD Quote)', 'bpvValidateColumnA')
      .addSeparator()
      .addItem('Freeze All =BPV_* Formulas ($0 Lock)', 'bpvFreezeAllFormulasOnSheetMenu')
      .addItem('Freeze Selected Range to Static Values', 'bpvFreezeSelectionToValues')
      .addSeparator()
      .addItem('Export [Clean Mobiles] to New Tab', 'bpvExportCleanMobilesTabMenu')
      .addItem('Check Wallet & Free Checks', 'bpvShowAccountBalance')
      .addToUi();
  } catch (_) {}

  if (!e || e.authMode !== ScriptApp.AuthMode.NONE) {
    try {
      ui.createMenu('BulkPhoneValidator')
        .addItem('Open Phone Scrubber Sidebar', 'bpvOpenSidebar')
        .addItem('Quick Validate Column A (With USD Quote)', 'bpvValidateColumnA')
        .addSeparator()
        .addItem('Freeze All =BPV_* Formulas ($0 Lock)', 'bpvFreezeAllFormulasOnSheetMenu')
        .addItem('Freeze Selected Range to Static Values', 'bpvFreezeSelectionToValues')
        .addSeparator()
        .addItem('Export [Clean Mobiles] to New Tab', 'bpvExportCleanMobilesTabMenu')
        .addItem('Check Wallet & Free Checks', 'bpvShowAccountBalance')
        .addToUi();
    } catch (_) {}
  }
}

/**
 * Opens the interactive 300px BulkPhoneValidator Sidebar.
 * Works both with modular Sidebar.html (clasp / Marketplace) and single-file Code.gs copy-paste.
 */
function bpvOpenSidebar() {
  var htmlOutput;
  try {
    htmlOutput = HtmlService.createHtmlOutputFromFile('Sidebar');
  } catch (_) {
    htmlOutput = HtmlService.createHtmlOutput(bpvGetFallbackSidebarHtml_());
  }
  htmlOutput.setTitle('BulkPhoneValidator').setWidth(300);
  SpreadsheetApp.getUi().showSidebar(htmlOutput);
}

/* ==========================================================================
 * 1. API KEY STORAGE, ACCOUNT BALANCE & 10-SECOND $0 SANDBOX KEY MINTING
 * ========================================================================== */

function bpvGetRawApiKey_() {
  var stores = [];
  try { stores.push(PropertiesService.getUserProperties()); } catch (_) {}
  try { stores.push(PropertiesService.getScriptProperties()); } catch (_) {}
  try { stores.push(PropertiesService.getDocumentProperties()); } catch (_) {}

  for (var i = 0; i < stores.length; i++) {
    if (!stores[i]) continue;
    var val = stores[i].getProperty('BPV_API_KEY');
    if (val && String(val).trim()) return String(val).trim();
  }
  return '';
}

function bpvRequireApiKey_() {
  var key = bpvGetRawApiKey_();
  if (!key) {
    throw new Error(
      'API key not linked yet. Open BulkPhoneValidator -> Open Phone Scrubber Sidebar to paste your key or mint a 10-second $0 sandbox key.'
    );
  }
  return key;
}

function bpvPersistApiKey_(cleanKey) {
  var saved = false;
  try {
    PropertiesService.getUserProperties().setProperty('BPV_API_KEY', cleanKey);
    saved = true;
  } catch (_) {}
  try {
    PropertiesService.getScriptProperties().setProperty('BPV_API_KEY', cleanKey);
    saved = true;
  } catch (_) {}
  if (!saved) {
    PropertiesService.getDocumentProperties().setProperty('BPV_API_KEY', cleanKey);
  }
}

function bpvFetchAccount_(apiKey) {
  var res = UrlFetchApp.fetch(BPV_BASE_URL + '/account', {
    method: 'get',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      Accept: 'application/json',
      'X-BPV-Client': BPV_CLIENT_VERSION
    },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var text = res.getContentText();
  var body = {};
  try { body = JSON.parse(text); } catch (_) {}
  if (code !== 200) {
    throw new Error((body && body.message) || ('API Key verification failed (HTTP ' + code + ').'));
  }
  var wallet = body.wallet || {};
  var keyInfo = body.api_key || {};
  var mode = keyInfo.mode || (apiKey.indexOf('bpv_test_') === 0 ? 'test' : 'live');
  return {
    connected: true,
    email: body.email || 'Connected Account',
    tier: body.tier || 'trial',
    mode: mode,
    keyPrefix: keyInfo.key_prefix || apiKey.slice(0, 13),
    rpsLimit: Number(keyInfo.rps_limit || (mode === 'test' ? 1 : 30)),
    freeChecksRemaining: Number(wallet.free_checks_remaining || 0),
    walletBalanceUsd: String(wallet.wallet_balance_usd || '0.00'),
    creditsBalance: Number(body.credits_balance || wallet.estimated_lookups_available || 0)
  };
}

function bpvSaveApiKey(rawKey) {
  var clean = String(rawKey || '').trim();
  if (!/^bpv_(live|test)_[A-Za-z0-9]{16,}$/.test(clean)) {
    throw new Error('Invalid key format. Keys start with bpv_live_ or bpv_test_.');
  }
  var acct = bpvFetchAccount_(clean);
  bpvPersistApiKey_(clean);
  return acct;
}

function bpvMintSandboxKey(workEmail) {
  var email = String(workEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error('Please enter a valid permanent work or personal email address.');
  }
  var res = UrlFetchApp.fetch(BPV_BASE_URL + '/auth/sandbox-key', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Accept: 'application/json',
      'X-BPV-Client': BPV_CLIENT_VERSION
    },
    payload: JSON.stringify({
      email: email,
      client: 'gsheets_addon',
      attribution: {
        source: 'gsheets_addon',
        landing_page: '/integrations/google-sheets'
      }
    }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var body = {};
  try { body = JSON.parse(res.getContentText()); } catch (_) {}
  if ((code !== 200 && code !== 201) || !body.api_key) {
    throw new Error((body && body.message) || ('Could not mint sandbox key (HTTP ' + code + ').'));
  }
  bpvPersistApiKey_(body.api_key);
  return bpvFetchAccount_(body.api_key);
}

function bpvGetSidebarInitState(hasHeader) {
  var account = { connected: false };
  var existingKey = bpvGetRawApiKey_();
  if (existingKey) {
    try {
      account = bpvFetchAccount_(existingKey);
    } catch (_) {
      account = { connected: false };
    }
  }
  var sheetInfo = bpvGetSheetColumnsAndSniff(hasHeader !== false);
  return { account: account, sheet: sheetInfo };
}

function bpvShowAccountBalance() {
  var ui = SpreadsheetApp.getUi();
  var acct = bpvFetchAccount_(bpvRequireApiKey_());
  ui.alert(
    'BulkPhoneValidator Wallet & Quota',
    'Account: ' + acct.email + ' (' + (acct.mode === 'test' ? '$0 Sandbox Mode' : acct.tier + ' · Live LRN') + ')\n' +
    'Free checks remaining: ' + acct.freeChecksRemaining + '\n' +
    'Prepaid USD balance: $' + acct.walletBalanceUsd + '\n' +
    'Estimated live lookups available: ' + acct.creditsBalance,
    ui.ButtonSet.OK
  );
}

/* ==========================================================================
 * 2. COLUMN AUTO-SNIFFER & PRE-RUN EXACT USD COST QUOTE ($0 DRY-RUN)
 * ========================================================================== */

function bpvColToLetter_(colIndex) {
  var n = Number(colIndex);
  var s = '';
  while (n > 0) {
    var rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s || 'A';
}

function bpvIsOwnOutputHeader_(hdr) {
  var h = String(hdr || '').trim().toLowerCase();
  if (!h) return false;
  if (h.indexOf('bpv_') === 0) return true;
  return (
    h === 'clean_e164' ||
    h === 'line_type' ||
    h === 'live_carrier' ||
    h === 'voip_risk_0_100' ||
    h === 'tcpa_quiet_hours' ||
    h === 'sms_action'
  );
}

function bpvLooksLikePhoneSample_(val) {
  var s = String(val == null ? '' : val).trim();
  if (!s || s.length < 7 || s.length > 26) return false;
  if (/[a-zA-Z]{4,}/.test(s) && !/\b(ext|extension)\b/i.test(s)) return false;
  var digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function bpvGetSheetColumnsAndSniff(hasHeader) {
  var sheet = SpreadsheetApp.getActiveSheet();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return { sheetName: sheet.getName(), totalRows: 0, recommendedColIndex: 1, columns: [] };
  }

  var sampleRows = Math.min(lastRow, 26);
  var grid = sheet.getRange(1, 1, sampleRows, lastCol).getValues();
  var useHeader = Boolean(hasHeader);
  var bestCol = 1;
  var bestScore = -999;
  var cols = [];

  for (var c = 0; c < lastCol; c++) {
    var colIdx = c + 1;
    var letter = bpvColToLetter_(colIdx);
    var hdrText = useHeader ? String(grid[0][c] == null ? '' : grid[0][c]).trim() : '';
    if (useHeader && bpvIsOwnOutputHeader_(hdrText)) {
      continue;
    }

    var score = 0;
    if (hdrText) {
      if (/\b(phone|mobile|cell|telephone|tel|whatsapp|sms|contact[_\s-]*number|phone[_\s-]*number)\b/i.test(hdrText)) {
        score += 50;
      } else if (/\b(number|cellphone|handset|did)\b/i.test(hdrText)) {
        score += 22;
      } else if (/\b(email|name|company|city|state|zip|url|date|id|notes)\b/i.test(hdrText)) {
        score -= 25;
      }
    }

    var startR = useHeader ? 1 : 0;
    var nonBlank = 0;
    var phoneLike = 0;
    for (var r = startR; r < sampleRows; r++) {
      var cellVal = String(grid[r][c] == null ? '' : grid[r][c]).trim();
      if (!cellVal) continue;
      nonBlank++;
      if (bpvLooksLikePhoneSample_(cellVal)) phoneLike++;
    }
    if (nonBlank > 0) {
      score += Math.round((phoneLike / nonBlank) * 40) + Math.min(phoneLike, 10);
    }

    if (score > bestScore) {
      bestScore = score;
      bestCol = colIdx;
    }

    cols.push({
      colIndex: colIdx,
      letter: letter,
      header: hdrText,
      label: 'Col ' + letter + (hdrText ? ' — ' + hdrText.slice(0, 22) : ''),
      score: score,
      isRecommended: false
    });
  }

  for (var i = 0; i < cols.length; i++) {
    if (cols[i].colIndex === bestCol) cols[i].isRecommended = true;
  }

  return {
    sheetName: sheet.getName(),
    totalRows: lastRow,
    recommendedColIndex: bestCol,
    columns: cols
  };
}

function bpvUnitRateForCount_(count) {
  if (count >= 1000000) return 0.0031;
  if (count >= 250000) return 0.0033;
  return 0.0035;
}

function bpvNormalizeLocalKey_(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  var digits = s.replace(/\D/g, '');
  if (digits.length === 11 && digits.charAt(0) === '1') return digits.slice(1);
  return digits || s.toLowerCase();
}

function bpvPreviewSheetQuote(opts) {
  var options = opts || {};
  var acct = bpvFetchAccount_(bpvRequireApiKey_());
  var sheet = SpreadsheetApp.getActiveSheet();
  var hasHeader = options.hasHeader !== false;
  var colIdx = Math.max(1, Number(options.phoneColIndex || 1));
  var startRow = hasHeader ? 2 : 1;
  var lastRow = sheet.getLastRow();

  if (lastRow < startRow) {
    throw new Error('No phone rows found on "' + sheet.getName() + '" below row ' + (startRow - 1) + '.');
  }

  var numRows = lastRow - startRow + 1;
  var rawValues = sheet.getRange(startRow, colIdx, numRows, 1).getValues();
  var nonEmpty = 0;
  var blankSkipped = 0;
  var seen = {};
  var dupes = 0;

  for (var i = 0; i < rawValues.length; i++) {
    var v = String(rawValues[i][0] == null ? '' : rawValues[i][0]).trim();
    if (!v) {
      blankSkipped++;
      continue;
    }
    nonEmpty++;
    var normKey = bpvNormalizeLocalKey_(v);
    if (seen[normKey]) {
      dupes++;
    } else {
      seen[normKey] = true;
    }
  }

  if (nonEmpty === 0) {
    throw new Error('Selected Column ' + bpvColToLetter_(colIdx) + ' contains only blank cells.');
  }

  var unitRate = bpvUnitRateForCount_(nonEmpty);
  var freeApplied = acct.mode === 'test' ? 0 : Math.min(acct.freeChecksRemaining, nonEmpty);
  var billableAfterFree = acct.mode === 'test' ? 0 : Math.max(0, nonEmpty - freeApplied);
  var estUsdNum = billableAfterFree * unitRate;
  var walletUsdNum = Number(acct.walletBalanceUsd || 0);
  var sufficient = acct.mode === 'test' || (walletUsdNum + 0.00001 >= estUsdNum);

  return {
    sheetName: sheet.getName(),
    phoneColIndex: colIdx,
    phoneColLetter: bpvColToLetter_(colIdx),
    totalDataRows: numRows,
    nonEmptyRows: nonEmpty,
    blankRowsSkippedFree: blankSkipped,
    duplicateInputRows: dupes,
    mode: acct.mode,
    tier: acct.tier,
    unitRateUsd: unitRate.toFixed(4),
    freeChecksRemaining: acct.freeChecksRemaining,
    freeChecksApplied: freeApplied,
    billableLookups: billableAfterFree,
    estimatedUsd: estUsdNum.toFixed(2),
    walletBalanceUsd: acct.walletBalanceUsd,
    hasSufficientBalance: sufficient
  };
}

/* ==========================================================================
 * 3. HIGH-THROUGHPUT BATCH ENGINE (NON-DESTRUCTIVE + 24H IDEMPOTENCY + CACHE)
 * ========================================================================== */

function bpvSha256Hex_(text) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var out = [];
  for (var i = 0; i < digest.length; i++) {
    out.push(('0' + (digest[i] & 0xff).toString(16)).slice(-2));
  }
  return out.join('');
}

function bpvClassifySmsAction_(r) {
  if (!r || !r.valid) return 'DROP_INVALID';
  var lt = String(r.line_type || '').toLowerCase();
  var risk = Number(r.risk_score || 0);
  if (lt === 'mobile' && !r.is_disposable_voip && risk < 70) return 'SEND_SMS';
  if (lt === 'voip' && (r.is_disposable_voip || risk >= 70)) return 'REVIEW_VOIP';
  return 'SUPPRESS_SMS';
}

function bpvToCompactCacheObj_(r) {
  var valid = Boolean(r && r.valid);
  return {
    v: valid ? 1 : 0,
    e: (r && r.e164_format) || '',
    t: (r && r.line_type) || 'invalid',
    c: (r && r.carrier) || '',
    p: Boolean(r && r.ported) ? 1 : 0,
    r: valid && r.risk_score != null ? Number(r.risk_score) : '',
    q: (r && r.quiet_hours_local) || '',
    s: bpvClassifySmsAction_(r)
  };
}

function bpvDocCacheKey_(country, rawPhone) {
  var cc = String(country || BPV_DEFAULT_COUNTRY).trim().toUpperCase();
  var clean = String(rawPhone == null ? '' : rawPhone).trim();
  return 'bpv2_' + bpvSha256Hex_(cc + '|' + clean).slice(0, 32);
}

function bpvFindSafeOutputStartCol_(sheet, phoneColIndex, hasHeader, lastRow) {
  var lastCol = sheet.getLastColumn();
  if (hasHeader && lastCol >= 1) {
    var hdrs = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    for (var c = 0; c < hdrs.length; c++) {
      var h = String(hdrs[c] == null ? '' : hdrs[c]).trim();
      if (h === 'BPV_Clean_E164' || h === 'Clean_E164') {
        return c + 1;
      }
    }
  }

  var candidateCol = phoneColIndex + 1;
  if (candidateCol > lastCol) {
    return candidateCol;
  }

  var checkWidth = Math.min(BPV_OUTPUT_HEADERS.length, lastCol - candidateCol + 1);
  var checkRows = Math.min(lastRow, 50);
  var existingVals = sheet.getRange(1, candidateCol, checkRows, checkWidth).getValues();
  for (var r = 0; r < existingVals.length; r++) {
    for (var k = 0; k < existingVals[r].length; k++) {
      if (String(existingVals[r][k] == null ? '' : existingVals[r][k]).trim() !== '') {
        return lastCol + 1;
      }
    }
  }
  return candidateCol;
}

function bpvApplyVerdictColors_(sheet, startRow, actionColIndex, actions) {
  if (!actions || !actions.length) return;
  var bgMatrix = [];
  var fgMatrix = [];
  for (var i = 0; i < actions.length; i++) {
    var act = actions[i];
    if (act === 'SEND_SMS') {
      bgMatrix.push(['#dcfce7']);
      fgMatrix.push(['#15803d']);
    } else if (act === 'REVIEW_VOIP') {
      bgMatrix.push(['#fef3c7']);
      fgMatrix.push(['#b45309']);
    } else if (act === 'DROP_INVALID') {
      bgMatrix.push(['#fee2e2']);
      fgMatrix.push(['#b91c1c']);
    } else if (act === 'SUPPRESS_SMS') {
      bgMatrix.push(['#f1f5f9']);
      fgMatrix.push(['#334155']);
    } else {
      bgMatrix.push([null]);
      fgMatrix.push(['#0f172a']);
    }
  }
  var rng = sheet.getRange(startRow, actionColIndex, actions.length, 1);
  rng.setBackgrounds(bgMatrix);
  rng.setFontColors(fgMatrix);
  rng.setFontWeight('bold');
}

function bpvRunSidebarBatch(opts) {
  var t0 = Date.now();
  var options = opts || {};
  var key = bpvRequireApiKey_();
  var acct = bpvFetchAccount_(key);
  var sheet = SpreadsheetApp.getActiveSheet();

  var hasHeader = options.hasHeader !== false;
  var colIdx = Math.max(1, Number(options.phoneColIndex || 1));
  var cc = String(options.defaultCountry || BPV_DEFAULT_COUNTRY).trim().toUpperCase();
  var startRow = hasHeader ? 2 : 1;
  var lastRow = sheet.getLastRow();
  if (lastRow < startRow) {
    throw new Error('No phone rows found below row ' + (startRow - 1) + '.');
  }

  var numRows = lastRow - startRow + 1;
  var rawValues = sheet.getRange(startRow, colIdx, numRows, 1).getValues();
  var nonEmpty = [];
  for (var i = 0; i < rawValues.length; i++) {
    var phone = String(rawValues[i][0] == null ? '' : rawValues[i][0]).trim();
    if (phone) nonEmpty.push({ rowIdx: i, phone: phone });
  }
  if (!nonEmpty.length) {
    throw new Error('Selected column contains only blank cells.');
  }

  var outCol = options.forceStartCol
    ? Number(options.forceStartCol)
    : bpvFindSafeOutputStartCol_(sheet, colIdx, hasHeader, lastRow);

  if (hasHeader) {
    var hdrRange = sheet.getRange(1, outCol, 1, BPV_OUTPUT_HEADERS.length);
    hdrRange.setValues([BPV_OUTPUT_HEADERS]);
    hdrRange.setFontWeight('bold');
    hdrRange.setBackground('#eff6ff');
  }

  var startOffset = Math.max(0, Number(options.startOffset || 0));
  var outMatrix;
  if (startOffset > 0) {
    outMatrix = sheet.getRange(startRow, outCol, numRows, BPV_OUTPUT_HEADERS.length).getValues();
  } else {
    outMatrix = [];
    for (var m = 0; m < numRows; m++) {
      outMatrix.push(['', '', '', '', '', '', '']);
    }
  }

  var chunkSize = (acct.tier === 'trial' || acct.mode === 'test') ? 25 : 1000;
  var docCache = null;
  try { docCache = CacheService.getDocumentCache(); } catch (_) {}

  var hasMore = false;
  var nextOffset = nonEmpty.length;
  var replayedChunks = 0;

  for (var offset = startOffset; offset < nonEmpty.length; offset += chunkSize) {
    if (offset > startOffset && (Date.now() - t0) >= BPV_MAX_WALL_MS) {
      hasMore = true;
      nextOffset = offset;
      break;
    }

    var slice = nonEmpty.slice(offset, offset + chunkSize);
    var phones = [];
    for (var p = 0; p < slice.length; p++) phones.push(slice[p].phone);

    var idemKey = 'gsheets-' + sheet.getSheetId() + '-' + bpvSha256Hex_(cc + '|' + offset + '|' + phones.join('\n')).slice(0, 24);
    var res = UrlFetchApp.fetch(BPV_BASE_URL + '/lookups/batch', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + key,
        Accept: 'application/json',
        'Idempotency-Key': idemKey,
        'X-BPV-Client': BPV_CLIENT_VERSION
      },
      payload: JSON.stringify({ default_country: cc, phones: phones }),
      muteHttpExceptions: true
    });

    var status = res.getResponseCode();
    if (status !== 200) {
      sheet.getRange(startRow, outCol, numRows, BPV_OUTPUT_HEADERS.length).setValues(outMatrix);
      throw new Error('Batch chunk failed at row ' + (slice[0].rowIdx + startRow) + ' (HTTP ' + status + '): ' + res.getContentText());
    }

    var hdrs = res.getAllHeaders ? res.getAllHeaders() : {};
    if (String(hdrs['Idempotent-Replayed'] || hdrs['idempotent-replayed'] || '').toLowerCase() === 'true') {
      replayedChunks++;
    }

    var data = JSON.parse(res.getContentText());
    var results = data.results || [];
    var cachePayload = {};
    var cacheEntries = 0;

    for (var j = 0; j < slice.length; j++) {
      var r = results[j] || {};
      var compact = bpvToCompactCacheObj_(r);
      outMatrix[slice[j].rowIdx] = [
        compact.e,
        compact.t,
        compact.c,
        compact.p ? 'TRUE' : 'FALSE',
        compact.v ? compact.r : '',
        compact.q,
        compact.s
      ];
      if (docCache && cacheEntries < 900) {
        cachePayload[bpvDocCacheKey_(cc, slice[j].phone)] = JSON.stringify(compact);
        cacheEntries++;
      }
    }

    if (docCache && cacheEntries > 0) {
      try { docCache.putAll(cachePayload, BPV_CACHE_TTL_SEC); } catch (_) {}
    }

    if (acct.rpsLimit <= 1 && (offset + chunkSize) < nonEmpty.length) {
      Utilities.sleep(1050);
    }
  }

  sheet.getRange(startRow, outCol, numRows, BPV_OUTPUT_HEADERS.length).setValues(outMatrix);

  var counts = { SEND_SMS: 0, REVIEW_VOIP: 0, SUPPRESS_SMS: 0, DROP_INVALID: 0 };
  var actionColValues = [];
  for (var x = 0; x < outMatrix.length; x++) {
    var act = String(outMatrix[x][6] || '');
    actionColValues.push(act);
    if (counts[act] != null) counts[act]++;
  }

  if (options.autoColorCode !== false) {
    bpvApplyVerdictColors_(sheet, startRow, outCol + 6, actionColValues);
  }

  var cleanTabName = '';
  if (!hasMore && options.exportCleanTab) {
    var exp = bpvExportCleanMobilesTab();
    cleanTabName = exp.tabName;
  }

  var updatedAcct = null;
  try { updatedAcct = bpvFetchAccount_(key); } catch (_) {}

  var endColLetter = bpvColToLetter_(outCol + BPV_OUTPUT_HEADERS.length - 1);
  return {
    ok: true,
    processedRows: hasMore ? nextOffset : nonEmpty.length,
    totalNonEmpty: nonEmpty.length,
    blankRowsSkippedFree: numRows - nonEmpty.length,
    hasMore: hasMore,
    nextOffset: hasMore ? nextOffset : nonEmpty.length,
    replayedChunks: replayedChunks,
    outputStartCol: outCol,
    outputRangeA1: bpvColToLetter_(outCol) + startRow + ':' + endColLetter + lastRow,
    counts: counts,
    cleanTabName: cleanTabName,
    account: updatedAcct,
    elapsedMs: Date.now() - t0
  };
}

/**
 * Menu quick-action compatible with /integrations/google-sheets 1-click Column A flow.
 */
function bpvValidateColumnA() {
  var ui = SpreadsheetApp.getUi();
  var quote = bpvPreviewSheetQuote({ phoneColIndex: 1, defaultCountry: BPV_DEFAULT_COUNTRY, hasHeader: true });
  var costTxt = quote.mode === 'test' ? '$0.00 (Sandbox Test Mode)' : ('$' + quote.estimatedUsd);
  var confirm = ui.alert(
    'Confirm BulkPhoneValidator Batch Run',
    'Non-empty phone rows: ' + quote.nonEmptyRows + ' (' + quote.blankRowsSkippedFree + ' blank rows skipped free)\n' +
    'Local duplicate rows flagged: ' + quote.duplicateInputRows + '\n' +
    'Free checks remaining: ' + quote.freeChecksRemaining + ' | Prepaid wallet: $' + quote.walletBalanceUsd + '\n' +
    'Estimated net wallet charge ($' + quote.unitRateUsd + '/row): ' + costTxt + '\n\n' +
    'Proceed and write 7 telecom columns?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  var res = bpvRunSidebarBatch({
    phoneColIndex: 1,
    defaultCountry: BPV_DEFAULT_COUNTRY,
    hasHeader: true,
    autoColorCode: true
  });
  ui.alert(
    'Validation Complete',
    'Validated ' + res.processedRows + ' phone rows into ' + res.outputRangeA1 + '.\n' +
    'SEND_SMS (Clean Mobiles): ' + res.counts.SEND_SMS + '\n' +
    'REVIEW_VOIP (Burners/TextNow): ' + res.counts.REVIEW_VOIP + '\n' +
    'SUPPRESS_SMS (Landlines): ' + res.counts.SUPPRESS_SMS + '\n' +
    'DROP_INVALID: ' + res.counts.DROP_INVALID,
    ui.ButtonSet.OK
  );
}

/**
 * Exports clean mobile rows (BPV_SMS_Action === 'SEND_SMS', deduplicated by E.164) to a new tab,
 * preserving 100% of original columns without deleting anything on the source tab.
 */
function bpvExportCleanMobilesTab() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 2) {
    throw new Error('Run batch validation on this sheet first before exporting clean mobiles.');
  }

  var allData = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = allData[0];
  var e164Col = -1;
  var actionCol = -1;

  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || '').trim();
    if (h === 'BPV_Clean_E164' || h === 'Clean_E164') e164Col = c;
    if (h === 'BPV_SMS_Action' || h === 'SMS_Action') actionCol = c;
  }
  if (actionCol === -1) {
    throw new Error('Could not find BPV_SMS_Action column. Run Step 2 batch validation first.');
  }

  var kept = [headers];
  var seenE164 = {};
  var dropped = 0;

  for (var r = 1; r < allData.length; r++) {
    var row = allData[r];
    var act = String(row[actionCol] || '').trim();
    var e164 = e164Col >= 0 ? String(row[e164Col] || '').trim() : '';
    if (act === 'SEND_SMS' && (!e164 || !seenE164[e164])) {
      if (e164) seenE164[e164] = true;
      kept.push(row);
    } else {
      dropped++;
    }
  }

  var baseName = sheet.getName().replace(/\s*-\s*Clean Mobiles$/i, '').slice(0, 75);
  var targetName = baseName + ' - Clean Mobiles';
  var target = ss.getSheetByName(targetName);
  if (target) {
    target.clearContents();
    target.clearFormats();
  } else {
    target = ss.insertSheet(targetName);
  }

  target.getRange(1, 1, kept.length, lastCol).setValues(kept);
  target.getRange(1, 1, 1, lastCol).setFontWeight('bold').setBackground('#dcfce7');

  return {
    tabName: targetName,
    keptRows: kept.length - 1,
    droppedRows: dropped
  };
}

function bpvExportCleanMobilesTabMenu() {
  var r = bpvExportCleanMobilesTab();
  SpreadsheetApp.getUi().alert(
    'Clean Mobiles Tab Ready',
    'Created "' + r.tabName + '" with ' + r.keptRows + ' deduplicated SEND_SMS mobile rows (' + r.droppedRows + ' VoIP/landline/invalid/duplicate rows excluded).',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/* ==========================================================================
 * 4. CUSTOM =BPV_* FORMULA SUITE (SINGLE CELL + ARRAY RANGE + 6H CACHE)
 * ========================================================================== */

function bpvNormalizeFormulaGrid_(input) {
  if (!Array.isArray(input)) {
    return { isArray: false, flat: [String(input == null ? '' : input).trim()] };
  }
  var flat = [];
  for (var r = 0; r < input.length; r++) {
    var cell = Array.isArray(input[r]) ? input[r][0] : input[r];
    flat.push(String(cell == null ? '' : cell).trim());
  }
  return { isArray: true, flat: flat };
}

function bpvResolveFormulaRecords_(input, defaultCountry) {
  var cc = String(defaultCountry || BPV_DEFAULT_COUNTRY).trim().toUpperCase();
  var norm = bpvNormalizeFormulaGrid_(input);
  var flat = norm.flat;
  var records = new Array(flat.length);
  var docCache = null;
  try { docCache = CacheService.getDocumentCache(); } catch (_) {}

  var lookupIndices = [];
  var cacheKeys = [];
  for (var i = 0; i < flat.length; i++) {
    if (!flat[i]) {
      records[i] = null;
      continue;
    }
    var ck = bpvDocCacheKey_(cc, flat[i]);
    cacheKeys.push(ck);
    lookupIndices.push({ idx: i, phone: flat[i], cacheKey: ck });
  }

  if (lookupIndices.length === 0) {
    return { isArray: norm.isArray, records: records };
  }

  var hits = {};
  if (docCache && cacheKeys.length > 0) {
    try { hits = docCache.getAll(cacheKeys) || {}; } catch (_) { hits = {}; }
  }

  var misses = [];
  for (var m = 0; m < lookupIndices.length; m++) {
    var item = lookupIndices[m];
    if (hits[item.cacheKey]) {
      try {
        records[item.idx] = JSON.parse(hits[item.cacheKey]);
        continue;
      } catch (_) {}
    }
    misses.push(item);
  }

  if (misses.length > 0) {
    var key = bpvRequireApiKey_();
    var toPut = {};

    if (misses.length === 1) {
      var single = misses[0];
      var res = UrlFetchApp.fetch(BPV_BASE_URL + '/lookups', {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + key,
          Accept: 'application/json',
          'Idempotency-Key': 'gsf-' + single.cacheKey,
          'X-BPV-Client': BPV_CLIENT_VERSION
        },
        payload: JSON.stringify({ phone: single.phone, default_country: cc }),
        muteHttpExceptions: true
      });
      if (res.getResponseCode() !== 200) {
        throw new Error('BPV lookup error (' + res.getResponseCode() + '): ' + res.getContentText());
      }
      var parsed = bpvToCompactCacheObj_(JSON.parse(res.getContentText()));
      records[single.idx] = parsed;
      toPut[single.cacheKey] = JSON.stringify(parsed);
    } else {
      var chunkLimit = key.indexOf('bpv_test_') === 0 ? 25 : 1000;
      for (var off = 0; off < misses.length; off += chunkLimit) {
        var chunk = misses.slice(off, off + chunkLimit);
        var phones = [];
        for (var k = 0; k < chunk.length; k++) phones.push(chunk[k].phone);
        var batchIdem = 'gsfb-' + bpvSha256Hex_(cc + '|' + phones.join('\n')).slice(0, 32);

        var bRes = UrlFetchApp.fetch(BPV_BASE_URL + '/lookups/batch', {
          method: 'post',
          contentType: 'application/json',
          headers: {
            Authorization: 'Bearer ' + key,
            Accept: 'application/json',
            'Idempotency-Key': batchIdem,
            'X-BPV-Client': BPV_CLIENT_VERSION
          },
          payload: JSON.stringify({ default_country: cc, phones: phones }),
          muteHttpExceptions: true
        });
        if (bRes.getResponseCode() !== 200) {
          throw new Error('BPV batch formula error (' + bRes.getResponseCode() + '): ' + bRes.getContentText());
        }
        var bData = JSON.parse(bRes.getContentText());
        var bResults = bData.results || [];
        for (var z = 0; z < chunk.length; z++) {
          var comp = bpvToCompactCacheObj_(bResults[z] || {});
          records[chunk[z].idx] = comp;
          toPut[chunk[z].cacheKey] = JSON.stringify(comp);
        }
      }
    }

    if (docCache && Object.keys(toPut).length > 0) {
      try { docCache.putAll(toPut, BPV_CACHE_TTL_SEC); } catch (_) {}
    }
  }

  return { isArray: norm.isArray, records: records };
}

/**
 * Validates a phone cell or vertical range and spills 5 columns:
 * [Clean_E164, Line_Type, Live_Carrier, VoIP_Risk_0_100, SMS_Action].
 * Cached for 6 hours in CacheService + 24h Idempotency-Key.
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {Array<Array<string|number>>} 5-column telecom validation result.
 * @customfunction
 */
function BPV_VALIDATE(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    var rec = out.records[i];
    if (!rec) {
      rows.push(['', '', '', '', '']);
    } else {
      rows.push([rec.e, rec.t, rec.c, rec.v ? rec.r : '', rec.s]);
    }
  }
  return rows;
}

/**
 * Returns phone line type ("mobile", "voip", "landline", "toll_free", or "invalid").
 * Shares 6-hour CacheService with other =BPV_* formulas on the same row ($0 duplicate calls).
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {string|Array<Array<string>>} Line type classification.
 * @customfunction
 */
function BPV_LINE_TYPE(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  if (!out.isArray) return out.records[0] ? out.records[0].t : '';
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    rows.push([out.records[i] ? out.records[i].t : '']);
  }
  return rows;
}

/**
 * Returns live serving carrier brand via NPAC LRN & 3,066 OCNs (e.g. "AT&T Mobility").
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {string|Array<Array<string>>} Live carrier name.
 * @customfunction
 */
function BPV_CARRIER(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  if (!out.isArray) return out.records[0] ? out.records[0].c : '';
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    rows.push([out.records[i] ? out.records[i].c : '']);
  }
  return rows;
}

/**
 * Returns 0-100 disposable VoIP / TextNow / virtual burner risk score.
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {number|string|Array<Array<number|string>>} Numeric risk score (0-100).
 * @customfunction
 */
function BPV_VOIP_RISK(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  if (!out.isArray) {
    var r0 = out.records[0];
    return (r0 && r0.v) ? r0.r : '';
  }
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    var rec = out.records[i];
    rows.push([(rec && rec.v) ? rec.r : '']);
  }
  return rows;
}

/**
 * Returns clean ITU-T E.164 phone number (e.g. "+14158586273") or empty string if invalid.
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {string|Array<Array<string>>} Normalized E.164 number.
 * @customfunction
 */
function BPV_E164(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  if (!out.isArray) return out.records[0] ? out.records[0].e : '';
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    rows.push([out.records[i] ? out.records[i].e : '']);
  }
  return rows;
}

/**
 * Returns 10DLC SMS routing verdict: "SEND_SMS", "REVIEW_VOIP", "SUPPRESS_SMS", or "DROP_INVALID".
 *
 * @param {string|Array<Array<string>>} phone Phone cell (A2) or vertical range (A2:A25).
 * @param {string=} defaultCountry Optional ISO-2 country code (default "US").
 * @return {string|Array<Array<string>>} Actionable SMS verdict.
 * @customfunction
 */
function BPV_SMS_SAFE(phone, defaultCountry) {
  var out = bpvResolveFormulaRecords_(phone, defaultCountry);
  if (!out.isArray) return out.records[0] ? out.records[0].s : '';
  var rows = [];
  for (var i = 0; i < out.records.length; i++) {
    rows.push([out.records[i] ? out.records[i].s : '']);
  }
  return rows;
}

/* ==========================================================================
 * 5. SPILL-SAFE =BPV_* FORMULA FREEZING (ZERO RECALCULATION DOUBLE-BILLING)
 * ========================================================================== */

function bpvParseFormulaRowSpan_(formulaText, maxAvailRows) {
  var m = String(formulaText || '').match(/\(\s*(?:['"][^'"]+['"]!|[A-Za-z0-9_]+!)?\$?[A-Za-z]{1,3}\$?(\d+)\s*:\s*\$?[A-Za-z]{1,3}\$?(\d+)/);
  if (!m) return 1;
  var r1 = parseInt(m[1], 10);
  var r2 = parseInt(m[2], 10);
  if (isNaN(r1) || isNaN(r2) || r2 < r1) return 1;
  return Math.max(1, Math.min(maxAvailRows, r2 - r1 + 1));
}

/**
 * Freezes ONLY =BPV_* formulas (including 5-column horizontal spills and array ranges)
 * into permanent static values while leaving =SUM, =VLOOKUP, and other sheet formulas untouched.
 */
function bpvFreezeAllFormulasOnSheet() {
  var sheet = SpreadsheetApp.getActiveSheet();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return { frozenAnchors: 0, frozenCells: 0 };
  }

  var rng = sheet.getRange(1, 1, lastRow, lastCol);
  var allValues = rng.getValues();
  var allFormulas = rng.getFormulas();

  var frozenAnchors = 0;
  var frozenCells = 0;

  for (var r = 0; r < lastRow; r++) {
    for (var c = 0; c < lastCol; c++) {
      var f = String(allFormulas[r][c] || '').trim();
      if (!/^=\s*BPV_(VALIDATE|LINE_TYPE|CARRIER|VOIP_RISK|E164|SMS_SAFE)\s*\(/i.test(f)) {
        continue;
      }

      var isFiveCol = /^=\s*BPV_VALIDATE\s*\(/i.test(f);
      var targetWidth = isFiveCol ? Math.min(5, lastCol - c) : 1;
      var targetHeight = bpvParseFormulaRowSpan_(f, lastRow - r);

      // Clip width/height if another non-empty formula exists inside spill boundary
      var safeW = targetWidth;
      var safeH = targetHeight;
      for (var dr = 0; dr < safeH; dr++) {
        for (var dc = 0; dc < safeW; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (String(allFormulas[r + dr][c + dc] || '').trim() !== '') {
            if (dr === 0) safeW = Math.min(safeW, dc);
            else safeH = Math.min(safeH, dr);
          }
        }
      }

      var block = [];
      for (var rr = 0; rr < safeH; rr++) {
        var rowSlice = [];
        for (var cc = 0; cc < safeW; cc++) {
          rowSlice.push(allValues[r + rr][c + cc]);
        }
        block.push(rowSlice);
      }

      sheet.getRange(r + 1, c + 1, safeH, safeW).setValues(block);
      allFormulas[r][c] = '';
      frozenAnchors++;
      frozenCells += (safeH * safeW);
    }
  }

  return {
    frozenAnchors: frozenAnchors,
    frozenCells: frozenCells
  };
}

function bpvFreezeAllFormulasOnSheetMenu() {
  var r = bpvFreezeAllFormulasOnSheet();
  SpreadsheetApp.getUi().alert(
    '=BPV_* Formulas Frozen ($0 Lock)',
    'Converted ' + r.frozenAnchors + ' =BPV_* formula(s) (' + r.frozenCells + ' total cells) to permanent static values.\nOther spreadsheet formulas (=SUM, =VLOOKUP, etc.) were not modified.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function bpvFreezeSelectionToValues() {
  var range = SpreadsheetApp.getActiveRange();
  if (!range) {
    throw new Error('Select one or more cells first.');
  }
  range.copyTo(range, SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
  return { rangeA1: range.getA1Notation() };
}

/**
 * Self-contained single-file fallback Sidebar HTML so users pasting ONLY Code.gs
 * into Extensions -> Apps Script without creating Sidebar.html still get the full UI.
 */
function bpvGetFallbackSidebarHtml_() {
  return [
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>',
    'body{margin:0;padding:12px;font:12.5px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#0f172a}',
    '.hdr{background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;border-radius:9px;padding:10px 12px;margin-bottom:10px}',
    '.card{background:#fff;border:1px solid #e2e8f0;border-radius:9px;padding:10px;margin-bottom:10px}',
    'label{display:block;font-size:11.5px;font-weight:600;margin-bottom:4px}',
    'input[type=text],input[type=password],input[type=email],select{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;margin-bottom:7px;font-size:12px}',
    'button{width:100%;border:0;border-radius:6px;padding:8px;font-weight:600;font-size:12px;cursor:pointer;margin-top:4px}',
    '.p{background:#1d4ed8;color:#fff}.d{background:#0f172a;color:#fff}.o{background:#fff;color:#0f172a;border:1px solid #cbd5e1}',
    '.q{background:#eff6ff;border:1px solid #bfdbfe;border-radius:7px;padding:8px;margin:7px 0;font-size:11.5px}',
    '.m{margin-top:6px;font-size:11.5px;padding:6px 8px;border-radius:6px;background:#f1f5f9}.h{display:none}',
    'code{background:#f1f5f9;padding:1px 4px;border-radius:4px;font-size:11px}',
    '</style></head><body>',
    '<div class="hdr"><div style="font-weight:700">BulkPhoneValidator</div><div id="sub" style="font-size:11px;color:#cbd5e1">Live NPAC LRN · Carrier · TextNow ($0.0035/row)</div></div>',
    '<div class="card"><div style="font-weight:700;margin-bottom:6px">1. API Key / $0 Sandbox</div>',
    '<div id="bar" class="h" style="font-size:11.5px;margin-bottom:6px">Free: <b id="fr">0</b> | Wallet: <b id="wl">$0.00</b> · <a href="https://bulkphonevalidator.com/account?utm_source=gsheets_addon" target="_blank">Top Up</a></div>',
    '<input id="k" type="password" placeholder="bpv_live_... or bpv_test_..."><button class="p" onclick="sk()">Save API Key</button>',
    '<input id="em" type="email" placeholder="you@company.com ($0 sandbox key)" style="margin-top:7px"><button class="o" onclick="mk()">Mint 10s $0 Sandbox Key</button><div id="km" class="m h"></div></div>',
    '<div class="card"><div style="font-weight:700;margin-bottom:6px">2. Scrub Sheet Column</div>',
    '<label>Phone Column</label><select id="col"></select><label>Default Country</label><select id="cc"><option value="US">US (+1)</option><option value="CA">CA (+1)</option><option value="GB">GB (+44)</option><option value="AU">AU (+61)</option></select>',
    '<label style="font-weight:400"><input type="checkbox" id="hd" checked> Row 1 is header</label>',
    '<label style="font-weight:400"><input type="checkbox" id="cl"> Export [Clean Mobiles] tab</label>',
    '<button class="o" onclick="qt()">Step 1: Preview Exact USD Cost ($0)</button>',
    '<div id="qb" class="q h"></div><button id="rb" class="p h" onclick="rn()">Step 2: Confirm &amp; Validate</button><div id="bm" class="m h"></div></div>',
    '<div class="card"><div style="font-weight:700;margin-bottom:6px">3. =BPV_* Formulas &amp; Freeze</div>',
    '<button class="d" onclick="fz()">Freeze All =BPV_* Formulas ($0 Lock)</button>',
    '<div style="margin-top:6px;font-size:11px;color:#475569"><code>=BPV_VALIDATE(A2)</code> · <code>=BPV_LINE_TYPE(A2)</code> · <code>=BPV_CARRIER(A2)</code> · <code>=BPV_VOIP_RISK(A2)</code> · <code>=BPV_E164(A2)</code> · <code>=BPV_SMS_SAFE(A2)</code></div><div id="fm" class="m h"></div></div>',
    '<script>',
    'function msg(i,t){var e=document.getElementById(i);e.textContent=t;e.className=t?"m":"m h"}',
    'function init(){google.script.run.withSuccessHandler(function(s){if(s.account&&s.account.connected){document.getElementById("sub").textContent=s.account.email+" ("+s.account.mode+")";document.getElementById("fr").textContent=s.account.freeChecksRemaining;document.getElementById("wl").textContent="$"+s.account.walletBalanceUsd;document.getElementById("bar").className=""}var sel=document.getElementById("col");sel.innerHTML="";(s.sheet.columns||[]).forEach(function(c){var o=document.createElement("option");o.value=c.colIndex;o.textContent=c.label+(c.isRecommended?" ★":"");if(c.colIndex===s.sheet.recommendedColIndex)o.selected=true;sel.appendChild(o)})}).bpvGetSidebarInitState(true)}',
    'function sk(){google.script.run.withSuccessHandler(function(a){msg("km","Linked "+a.email);init()}).withFailureHandler(function(e){msg("km",e.message)}).bpvSaveApiKey(document.getElementById("k").value)}',
    'function mk(){google.script.run.withSuccessHandler(function(a){msg("km","Minted "+a.keyPrefix+"…");init()}).withFailureHandler(function(e){msg("km",e.message)}).bpvMintSandboxKey(document.getElementById("em").value)}',
    'function qt(){msg("bm","Scanning ($0)...");google.script.run.withSuccessHandler(function(q){var b=document.getElementById("qb");b.className="q";b.innerHTML="Phones: <b>"+q.nonEmptyRows+"</b> (Blank $0: "+q.blankRowsSkippedFree+")<br>Free applied: <b>"+q.freeChecksApplied+"</b><br>Est. Charge: <b>"+(q.mode==="test"?"$0.00 Sandbox":"$"+q.estimatedUsd)+"</b>";document.getElementById("rb").className=q.hasSufficientBalance?"p":"p h";msg("bm",q.hasSufficientBalance?"Click Step 2 to run.":"Insufficient wallet balance.")}).withFailureHandler(function(e){msg("bm",e.message)}).bpvPreviewSheetQuote({phoneColIndex:Number(document.getElementById("col").value||1),defaultCountry:document.getElementById("cc").value,hasHeader:document.getElementById("hd").checked})}',
    'function rn(){msg("bm","Validating...");google.script.run.withSuccessHandler(function(r){msg("bm","Done! "+r.processedRows+" rows -> "+r.outputRangeA1+" (SEND_SMS: "+r.counts.SEND_SMS+")");init()}).withFailureHandler(function(e){msg("bm",e.message)}).bpvRunSidebarBatch({phoneColIndex:Number(document.getElementById("col").value||1),defaultCountry:document.getElementById("cc").value,hasHeader:document.getElementById("hd").checked,autoColorCode:true,exportCleanTab:document.getElementById("cl").checked})}',
    'function fz(){google.script.run.withSuccessHandler(function(r){msg("fm","Frozen "+r.frozenCells+" =BPV_* cells.")}).withFailureHandler(function(e){msg("fm",e.message)}).bpvFreezeAllFormulasOnSheet()}',
    'init();</script></body></html>'
  ].join('\n');
}
