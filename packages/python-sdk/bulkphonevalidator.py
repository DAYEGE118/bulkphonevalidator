"""Official zero-dependency Python SDK, Pandas DataFrame scrubber & CLI for BulkPhoneValidator."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

__version__ = "1.2.0"
SDK_VERSION = __version__
DEFAULT_BASE_URL = "https://api.bulkphonevalidator.com"

CONFIG_DIR = Path.home() / ".bulkphonevalidator"
CREDENTIALS_PATH = CONFIG_DIR / "credentials.json"
CACHE_PATH = CONFIG_DIR / "cache-v1.json"

_PHONE_HEADER_EXACT = re.compile(
    r"^(phone|phone_?number|phonenumber|mobile|mobile_?phone|cell|cell_?phone|"
    r"telephone|tel|contact_?phone|lead_?phone|primary_?phone|sms_?phone|e164|e\.164|number)$",
    re.IGNORECASE,
)
_PHONE_HEADER_FUZZY = re.compile(r"(phone|mobile|cell|tel|e164|whatsapp|sms)", re.IGNORECASE)
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
_PHONE_CHARS_RE = re.compile(r"^[\d+\-().\s/xextEXT]+$")


class BulkPhoneValidatorError(Exception):
    """Structured API or client error raised by BulkPhoneValidatorClient."""

    def __init__(
        self,
        message: str,
        status: int = 0,
        code: str = "request_failed",
        body: Any = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.body = body


def _sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _rate_usd_per_record(count: int) -> float:
    if count >= 1_000_000:
        return 0.0031
    if count >= 250_000:
        return 0.0033
    return 0.0035


def normalize_phone_cache_key(raw: Any, country: str = "US") -> str:
    trimmed = "" if raw is None else str(raw).strip()
    if not trimmed or trimmed.lower() == "nan":
        return ""
    has_plus = trimmed.startswith("+")
    digits = re.sub(r"[^\d]", "", trimmed)
    cc = (country or "US").upper()
    if not digits:
        return f"{cc}:raw:{trimmed.lower()}"
    return f"{cc}:{'+' if has_plus else ''}{digits}"


def _looks_like_phone_cell(val: Any) -> bool:
    s = "" if val is None else str(val).strip()
    if not s or len(s) > 32 or s.lower() == "nan":
        return False
    if re.search(r"[a-zA-Z]{4,}", s) and not re.search(r"\b(ext|x)\b", s, re.IGNORECASE):
        return False
    if _ISO_DATE_RE.match(s):
        return False
    digits = re.sub(r"[^\d]", "", s)
    return 7 <= len(digits) <= 15 and bool(_PHONE_CHARS_RE.match(s))


def detect_phone_column(
    headers: Sequence[str],
    sample_rows: Sequence[Sequence[Any]],
    explicit_col: Optional[str] = None,
) -> Tuple[int, str, str]:
    if explicit_col is not None and str(explicit_col).strip() != "":
        raw = str(explicit_col).strip()
        for idx, h in enumerate(headers):
            if str(h).strip().lower() == raw.lower():
                return idx, str(h), "--column match"
        if raw.isdigit():
            n = int(raw)
            if 0 <= n < len(headers):
                return n, str(headers[n]), "--column index"
            if 1 <= n <= len(headers):
                return n - 1, str(headers[n - 1]), "--column 1-based index"
        raise BulkPhoneValidatorError(
            f'Column "{raw}" not found in headers: {list(headers)}',
            code="column_not_found",
        )

    for rx in (_PHONE_HEADER_EXACT, _PHONE_HEADER_FUZZY):
        for idx, h in enumerate(headers):
            if rx.search(str(h or "").strip()):
                return idx, str(h), "header auto-detect"

    best_idx = 0
    best_score = -1.0
    for c in range(len(headers)):
        non_empty = 0
        hits = 0
        for r in sample_rows[:40]:
            v = "" if c >= len(r) or r[c] is None else str(r[c]).strip()
            if not v or v.lower() == "nan":
                continue
            non_empty += 1
            if _looks_like_phone_cell(v):
                hits += 1
        score = (hits / non_empty + min(hits, 10) * 0.02) if non_empty > 0 else 0.0
        if hits > 0 and score > best_score:
            best_score = score
            best_idx = c

    col_name = str(headers[best_idx]) if headers else "Column_1"
    return best_idx, col_name, "digit-pattern auto-detect"


def _load_saved_api_key() -> str:
    try:
        if not CREDENTIALS_PATH.exists():
            return ""
        data = json.loads(CREDENTIALS_PATH.read_text(encoding="utf-8"))
        return str(data.get("api_key") or "").strip()
    except Exception:
        return ""


def _save_api_key_to_disk(api_key: str, meta: Optional[Dict[str, Any]] = None) -> None:
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        payload: Dict[str, Any] = {
            "api_key": api_key.strip(),
            "saved_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        if meta:
            payload.update(meta)
        CREDENTIALS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    except Exception:
        pass


def load_local_cache(cache_days: int = 30) -> Dict[str, Dict[str, Any]]:
    if not cache_days or cache_days <= 0:
        return {}
    try:
        if not CACHE_PATH.exists():
            return {}
        raw = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        entries = (raw or {}).get("entries") or {}
        cutoff_ms = int((time.time() - cache_days * 86400) * 1000)
        out: Dict[str, Dict[str, Any]] = {}
        for k, v in entries.items():
            if isinstance(v, dict) and int(v.get("ts") or 0) >= cutoff_ms and isinstance(v.get("payload"), dict):
                out[k] = v
        return out
    except Exception:
        return {}


def save_local_cache(cache_map: Dict[str, Dict[str, Any]], cache_days: int = 30) -> None:
    if not cache_days or cache_days <= 0:
        return
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        cutoff_ms = int((time.time() - cache_days * 86400) * 1000)
        valid_items = [
            (k, v)
            for k, v in cache_map.items()
            if isinstance(v, dict) and int(v.get("ts") or 0) >= cutoff_ms
        ]
        valid_items.sort(key=lambda kv: int(kv[1].get("ts") or 0), reverse=True)
        trimmed = dict(valid_items[:100_000])
        tmp_path = CACHE_PATH.with_suffix(f".{os.getpid()}.tmp")
        tmp_path.write_text(
            json.dumps(
                {
                    "version": 1,
                    "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "entries": trimmed,
                }
            ),
            encoding="utf-8",
        )
        os.replace(tmp_path, CACHE_PATH)
    except Exception:
        pass


def classify_sms_action(r: Optional[Dict[str, Any]], is_duplicate: bool = False) -> str:
    if is_duplicate:
        return "DUPLICATE"
    if not r or not r.get("valid"):
        return "DROP_INVALID"
    risk = int(r.get("risk_score") or 0)
    if r.get("line_type") == "mobile" and not r.get("is_disposable_voip") and risk < 70:
        return "SEND_SMS"
    if r.get("line_type") == "voip" or r.get("is_disposable_voip") or risk >= 70:
        return "REVIEW_VOIP"
    return "SUPPRESS_SMS"


def _evaluate_row_filter(
    r: Optional[Dict[str, Any]],
    is_blank: bool,
    is_duplicate: bool,
    *,
    mobiles_only: bool = False,
    drop_voip: bool = False,
    drop_disposable: bool = False,
    drop_landline: bool = False,
    drop_invalid: bool = False,
    drop_duplicates: bool = False,
    max_risk: Optional[int] = None,
) -> Tuple[bool, Optional[str]]:
    if is_blank:
        if mobiles_only or drop_invalid:
            return False, "blank_phone"
        return True, None
    if drop_duplicates and is_duplicate:
        return False, "duplicate_phone"
    if not r or not r.get("valid"):
        if mobiles_only or drop_invalid:
            return False, str((r or {}).get("invalid_reason") or "invalid_number")
        return True, None
    line_type = str(r.get("line_type") or "unknown")
    is_disp = bool(r.get("is_disposable_voip"))
    risk = int(r.get("risk_score") or 0)
    if drop_voip and (line_type == "voip" or is_disp):
        return False, "disposable_voip" if is_disp else "voip_line"
    if drop_disposable and is_disp:
        return False, "disposable_voip"
    if drop_landline and line_type == "landline":
        return False, "landline"
    if mobiles_only and line_type != "mobile":
        return False, f"non_mobile_{line_type}"
    if max_risk is not None and risk > max_risk:
        return False, f"risk_score_gt_{max_risk}"
    return True, None


class BulkPhoneValidatorClient:
    """Zero-dependency Python client for BulkPhoneValidator REST API v1."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 25.0,
        max_retries: int = 3,
        client_header: Optional[str] = None,
    ) -> None:
        env_or_disk = os.environ.get("BPV_API_KEY", "").strip() or _load_saved_api_key()
        self.api_key = (api_key.strip() if api_key is not None else env_or_disk)
        self.base_url = (base_url or DEFAULT_BASE_URL).rstrip("/")
        self.timeout = timeout
        self.max_retries = max(0, int(max_retries))
        self.client_header = client_header or f"bulkphonevalidator-python/{__version__}"
        self.last_rate_meta: Dict[str, Any] = {}

    def set_api_key(self, api_key: str) -> None:
        self.api_key = (api_key or "").strip()

    def _request(
        self,
        method: str,
        endpoint: str,
        body: Optional[Dict[str, Any]] = None,
        require_auth: bool = True,
        idempotency_key: Optional[str] = None,
    ) -> Any:
        if require_auth and not self.api_key:
            raise BulkPhoneValidatorError(
                "Missing API key. Pass api_key=..., set BPV_API_KEY, call client.provision_sandbox_key(email), "
                "or claim 100 free live checks at https://bulkphonevalidator.com/account",
                code="missing_api_key",
            )

        headers: Dict[str, str] = {
            "Accept": "application/json",
            "User-Agent": self.client_header,
            "X-BPV-Client": self.client_header,
        }
        if require_auth:
            headers["Authorization"] = f"Bearer {self.api_key}"
        if idempotency_key:
            headers["Idempotency-Key"] = str(idempotency_key)

        data_bytes = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(body).encode("utf-8")

        attempt = 0
        while True:
            req = urllib.request.Request(
                url=f"{self.base_url}{endpoint}",
                data=data_bytes,
                headers=headers,
                method=method,
            )
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    rem = resp.headers.get("X-Credits-Remaining")
                    replayed = resp.headers.get("Idempotent-Replayed")
                    self.last_rate_meta = {
                        "credits_remaining": int(rem) if rem and rem.isdigit() else rem,
                        "idempotent_replayed": str(replayed or "").lower() == "true",
                    }
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as exc:
                if exc.code in (429, 502, 503, 504) and attempt < self.max_retries:
                    retry_after = exc.headers.get("Retry-After") if exc.headers else None
                    wait_s = float(retry_after) if (retry_after and retry_after.replace(".", "", 1).isdigit()) else (1.1 * (2 ** attempt))
                    time.sleep(min(wait_s, 8.0))
                    attempt += 1
                    continue
                raw = exc.read().decode("utf-8", errors="replace")
                try:
                    parsed = json.loads(raw) if raw else None
                except json.JSONDecodeError:
                    parsed = {"raw": raw}
                msg = (parsed or {}).get("message") or (parsed or {}).get("error") or f"HTTP {exc.code}"
                code = (parsed or {}).get("error") or f"http_{exc.code}"
                raise BulkPhoneValidatorError(msg, status=exc.code, code=code, body=parsed) from exc
            except urllib.error.URLError as exc:
                if attempt < self.max_retries:
                    time.sleep(1.0 * (2 ** attempt))
                    attempt += 1
                    continue
                raise BulkPhoneValidatorError(f"Network error: {exc.reason}", code="network_error") from exc

    def validate_phone(
        self,
        phone: str,
        default_country: str = "US",
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        return self._request(
            "POST",
            "/v1/lookups",
            body={"phone": str(phone), "default_country": default_country.upper()},
            idempotency_key=idempotency_key,
        )

    def validate_batch(
        self,
        phones: Sequence[str],
        default_country: str = "US",
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        items = [str(p) for p in phones]
        if not items or len(items) > 1000:
            raise BulkPhoneValidatorError("phones must contain 1 to 1,000 items.", code="invalid_batch_size")
        return self._request(
            "POST",
            "/v1/lookups/batch",
            body={"default_country": default_country.upper(), "phones": items},
            idempotency_key=idempotency_key,
        )

    def create_async_batch(
        self,
        phones: Sequence[str],
        filename: str = "contacts.csv",
        default_country: str = "US",
        notify_email: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "filename": filename,
            "default_country": default_country.upper(),
            "phones": [str(p) for p in phones],
        }
        if notify_email:
            payload["notify_email"] = notify_email
        return self._request("POST", "/v1/batches", body=payload, idempotency_key=idempotency_key)

    def get_batch_status(self, job_id: str) -> Dict[str, Any]:
        return self._request("GET", f"/v1/batches/{urllib.parse.quote(job_id, safe='')}")

    def get_account_balance(self) -> Dict[str, Any]:
        return self._request("GET", "/v1/account")

    def provision_sandbox_key(
        self,
        email: str,
        *,
        activate: bool = True,
        save_to_disk: bool = False,
        source: str = "pypi_sdk",
    ) -> Dict[str, Any]:
        res = self._request(
            "POST",
            "/v1/auth/sandbox-key",
            body={
                "email": email.strip(),
                "client": source,
                "attribution": {"source": source, "landing_page": "/pypi"},
            },
            require_auth=False,
        )
        if activate and isinstance(res, dict) and res.get("api_key"):
            self.api_key = str(res["api_key"]).strip()
            if save_to_disk:
                _save_api_key_to_disk(self.api_key, {"mode": "test", "email": email.strip()})
        return res

    def health(self) -> Dict[str, Any]:
        return self._request("GET", "/v1/health", require_auth=False)

    def _enrich_rows_core(
        self,
        headers: Sequence[str],
        data_rows: Sequence[Sequence[Any]],
        *,
        column: Optional[str] = None,
        default_country: str = "US",
        batch_size: Optional[int] = None,
        cache_days: int = 30,
        fingerprint_seed: str = "py",
    ) -> Tuple[int, str, Dict[str, Dict[str, Any]], List[str], Dict[str, Any]]:
        cc = (default_country or "US").upper()
        col_idx, col_name, col_reason = detect_phone_column(headers, data_rows, column)
        local_cache = load_local_cache(cache_days)
        results_by_norm: Dict[str, Optional[Dict[str, Any]]] = {}
        unique_to_fetch: List[Tuple[str, str]] = []
        row_norm_keys: List[str] = []
        blank_rows = 0
        cache_hits = 0
        in_file_dups = 0

        for r in data_rows:
            raw_val = "" if col_idx >= len(r) or r[col_idx] is None else str(r[col_idx]).strip()
            if raw_val.lower() == "nan":
                raw_val = ""
            if not raw_val:
                blank_rows += 1
                row_norm_keys.append("")
                continue
            nk = normalize_phone_cache_key(raw_val, cc)
            row_norm_keys.append(nk)
            if nk in results_by_norm:
                in_file_dups += 1
                continue
            cached = local_cache.get(nk)
            if cached and isinstance(cached.get("payload"), dict):
                results_by_norm[nk] = cached["payload"]
                cache_hits += 1
            else:
                results_by_norm[nk] = None
                unique_to_fetch.append((nk, raw_val))

        acct = self.get_account_balance() if unique_to_fetch else None
        key_mode = (
            ((acct or {}).get("api_key") or {}).get("mode")
            or ("test" if self.api_key.startswith("bpv_test_") else "live")
        )
        tier = (acct or {}).get("tier") or "trial"
        rps_limit = int(
            ((acct or {}).get("api_key") or {}).get("rps_limit")
            or (1 if key_mode == "test" else (30 if tier == "funded" else 5))
        )
        max_allowed = 25 if tier == "trial" else 1000
        default_chunk = 25 if tier == "trial" else 500
        eff_batch = max(1, min(max_allowed, int(batch_size or default_chunk)))

        fp = _sha256_hex(f"{fingerprint_seed}:{len(data_rows)}:{cc}")[:14]
        idempotent_replays = 0

        for offset in range(0, len(unique_to_fetch), eff_batch):
            chunk = unique_to_fetch[offset : offset + eff_batch]
            phones = [item[1] for item in chunk]
            chunk_idx = offset // eff_batch
            idem_key = f"py-{fp}-c{chunk_idx}-{_sha256_hex(chr(10).join(phones))[:16]}"
            t0 = time.time()
            resp = self.validate_batch(phones, default_country=cc, idempotency_key=idem_key)
            if self.last_rate_meta.get("idempotent_replayed"):
                idempotent_replays += 1
            now_ms = int(time.time() * 1000)
            results_list = (resp or {}).get("results") or []
            for j, (nk, _) in enumerate(chunk):
                item_res = results_list[j] if j < len(results_list) else {"valid": False, "line_type": "invalid"}
                results_by_norm[nk] = item_res
                local_cache[nk] = {"ts": now_ms, "payload": item_res}
                if item_res.get("e164_format"):
                    local_cache[normalize_phone_cache_key(item_res["e164_format"], cc)] = {
                        "ts": now_ms,
                        "payload": item_res,
                    }
            if offset + eff_batch < len(unique_to_fetch) and rps_limit <= 5:
                min_interval = 1.06 if rps_limit <= 1 else (1.0 / rps_limit + 0.04)
                elapsed = time.time() - t0
                if elapsed < min_interval:
                    time.sleep(min_interval - elapsed)

        if unique_to_fetch:
            save_local_cache(local_cache, cache_days)

        resolved: Dict[str, Dict[str, Any]] = {
            k: (v or {"valid": False, "line_type": "invalid"}) for k, v in results_by_norm.items()
        }
        meta = {
            "column_index": col_idx,
            "column_name": col_name,
            "column_reason": col_reason,
            "blank_rows": blank_rows,
            "cache_30d_hits": cache_hits,
            "in_file_reused": in_file_dups,
            "net_api_lookups": len(unique_to_fetch),
            "idempotent_replays": idempotent_replays,
            "key_mode": key_mode,
        }
        return col_idx, col_name, resolved, row_norm_keys, meta

    def clean_dataframe(
        self,
        df: Any,
        *,
        column: Optional[str] = None,
        default_country: str = "US",
        mobiles_only: bool = False,
        drop_voip: bool = False,
        drop_disposable: bool = False,
        drop_landline: bool = False,
        drop_invalid: bool = False,
        drop_duplicates: bool = False,
        max_risk: Optional[int] = None,
        batch_size: Optional[int] = None,
        cache_days: int = 30,
    ) -> Any:
        """Enrich and filter a pandas.DataFrame in place-safe copy without extra dependencies."""
        headers = [str(c) for c in df.columns]
        raw_rows = df.values.tolist()
        _, _, resolved, row_norm_keys, _ = self._enrich_rows_core(
            headers,
            raw_rows,
            column=column,
            default_country=default_country,
            batch_size=batch_size,
            cache_days=cache_days,
            fingerprint_seed="dataframe",
        )

        out_df = df.copy()
        col_e164, col_valid, col_type, col_carrier = [], [], [], []
        col_ported, col_disp, col_risk, col_quiet, col_action = [], [], [], [], []
        keep_mask: List[bool] = []
        seen_canonical = set()

        for nk in row_norm_keys:
            is_blank = not nk
            r = None if is_blank else resolved.get(nk)
            canonical = ((r or {}).get("e164_format") or nk) if not is_blank else ""
            is_dup = False
            if canonical:
                if canonical in seen_canonical:
                    is_dup = True
                else:
                    seen_canonical.add(canonical)

            if r:
                col_e164.append(r.get("e164_format") or "")
                col_valid.append(bool(r.get("valid")))
                col_type.append(r.get("line_type") or "invalid")
                col_carrier.append(r.get("carrier") or "")
                col_ported.append(bool(r.get("ported")))
                col_disp.append(bool(r.get("is_disposable_voip")))
                col_risk.append(int(r["risk_score"]) if r.get("risk_score") is not None else None)
                col_quiet.append(r.get("quiet_hours_local") or "")
                col_action.append(classify_sms_action(r, is_dup))
            else:
                col_e164.append("")
                col_valid.append(False)
                col_type.append("")
                col_carrier.append("")
                col_ported.append(False)
                col_disp.append(False)
                col_risk.append(None)
                col_quiet.append("")
                col_action.append("BLANK")

            keep, _ = _evaluate_row_filter(
                r,
                is_blank,
                is_dup,
                mobiles_only=mobiles_only,
                drop_voip=drop_voip,
                drop_disposable=drop_disposable,
                drop_landline=drop_landline,
                drop_invalid=drop_invalid,
                drop_duplicates=drop_duplicates,
                max_risk=max_risk,
            )
            keep_mask.append(keep)

        out_df["bpv_e164"] = col_e164
        out_df["bpv_valid"] = col_valid
        out_df["bpv_line_type"] = col_type
        out_df["bpv_carrier"] = col_carrier
        out_df["bpv_ported"] = col_ported
        out_df["bpv_disposable_voip"] = col_disp
        out_df["bpv_risk_score"] = col_risk
        out_df["bpv_quiet_hours"] = col_quiet
        out_df["bpv_sms_action"] = col_action

        return out_df[keep_mask].reset_index(drop=True)

    def clean_csv(
        self,
        input_path: str | Path,
        output_path: Optional[str | Path] = None,
        *,
        rejected_path: Optional[str | Path] = None,
        column: Optional[str] = None,
        default_country: str = "US",
        mobiles_only: bool = False,
        drop_voip: bool = False,
        drop_disposable: bool = False,
        drop_landline: bool = False,
        drop_invalid: bool = False,
        drop_duplicates: bool = False,
        max_risk: Optional[int] = None,
        batch_size: Optional[int] = None,
        cache_days: int = 30,
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        in_p = Path(input_path).resolve()
        if not in_p.exists():
            raise BulkPhoneValidatorError(f"Input file not found: {in_p}", code="file_not_found")
        ext = in_p.suffix or ".csv"
        out_p = Path(output_path).resolve() if output_path else in_p.with_name(f"{in_p.stem}.clean{ext}")
        if out_p == in_p:
            raise BulkPhoneValidatorError("Output path must differ from input path.", code="same_path")

        raw_text = in_p.read_text(encoding="utf-8-sig")
        delim = "\t" if ext.lower() in (".tsv", ".tab") else ","
        reader = list(csv.reader(io.StringIO(raw_text), delimiter=delim))
        if len(reader) < 2:
            raise BulkPhoneValidatorError(f'File "{in_p}" has no data rows.', code="empty_csv")

        headers = reader[0]
        data_rows = reader[1:]
        cc = (default_country or "US").upper()

        if dry_run:
            col_idx, col_name, col_reason = detect_phone_column(headers, data_rows, column)
            local_cache = load_local_cache(cache_days)
            seen_nk = set()
            blank_rows = cache_hits = in_file_dups = net_lookups = 0
            for r in data_rows:
                v = "" if col_idx >= len(r) else str(r[col_idx]).strip()
                if not v:
                    blank_rows += 1
                    continue
                nk = normalize_phone_cache_key(v, cc)
                if nk in seen_nk:
                    in_file_dups += 1
                elif nk in local_cache:
                    seen_nk.add(nk)
                    cache_hits += 1
                else:
                    seen_nk.add(nk)
                    net_lookups += 1
            rate = _rate_usd_per_record(net_lookups)
            return {
                "ok": True,
                "dry_run": True,
                "input_file": str(in_p),
                "total_rows": len(data_rows),
                "phone_column": col_name,
                "column_reason": col_reason,
                "blank_rows_free": blank_rows,
                "cache_30d_hits_free": cache_hits,
                "in_file_reused_free": in_file_dups,
                "net_api_lookups": net_lookups,
                "estimated_max_usd": round(net_lookups * rate, 4),
            }

        t0 = time.time()
        _, col_name, resolved, row_norm_keys, meta = self._enrich_rows_core(
            headers,
            data_rows,
            column=column,
            default_country=cc,
            batch_size=batch_size,
            cache_days=cache_days,
            fingerprint_seed=in_p.name,
        )

        appended = [
            "bpv_e164",
            "bpv_valid",
            "bpv_line_type",
            "bpv_carrier",
            "bpv_ported",
            "bpv_disposable_voip",
            "bpv_risk_score",
            "bpv_quiet_hours",
            "bpv_sms_action",
        ]
        kept_rows = [list(headers) + appended]
        rej_rows = [list(headers) + appended + ["bpv_drop_reason"]]

        counts = {
            "total_rows": len(data_rows),
            "blank_rows": meta["blank_rows"],
            "kept_rows": 0,
            "dropped_rows": 0,
            "duplicates_flagged": 0,
            "mobile": 0,
            "landline": 0,
            "voip": 0,
            "disposable_voip": 0,
            "invalid": 0,
        }
        seen_canonical = set()

        for i, row in enumerate(data_rows):
            orig = [row[c] if c < len(row) else "" for c in range(len(headers))]
            nk = row_norm_keys[i]
            is_blank = not nk
            r = None if is_blank else resolved.get(nk)
            canonical = ((r or {}).get("e164_format") or nk) if not is_blank else ""
            is_dup = False
            if canonical:
                if canonical in seen_canonical:
                    is_dup = True
                    counts["duplicates_flagged"] += 1
                else:
                    seen_canonical.add(canonical)

            if r:
                if not r.get("valid"):
                    counts["invalid"] += 1
                elif r.get("line_type") == "mobile":
                    counts["mobile"] += 1
                elif r.get("line_type") == "landline":
                    counts["landline"] += 1
                elif r.get("line_type") == "voip":
                    counts["voip"] += 1
                    if r.get("is_disposable_voip"):
                        counts["disposable_voip"] += 1

            extra = (
                [
                    r.get("e164_format") or "",
                    "true" if r.get("valid") else "false",
                    r.get("line_type") or "invalid",
                    r.get("carrier") or "",
                    "true" if r.get("ported") else "false",
                    "true" if r.get("is_disposable_voip") else "false",
                    str(r["risk_score"]) if r.get("risk_score") is not None else "",
                    r.get("quiet_hours_local") or "",
                    classify_sms_action(r, is_dup),
                ]
                if r
                else ["", "", "", "", "", "", "", "", "BLANK"]
            )

            keep, reason = _evaluate_row_filter(
                r,
                is_blank,
                is_dup,
                mobiles_only=mobiles_only,
                drop_voip=drop_voip,
                drop_disposable=drop_disposable,
                drop_landline=drop_landline,
                drop_invalid=drop_invalid,
                drop_duplicates=drop_duplicates,
                max_risk=max_risk,
            )
            if keep:
                kept_rows.append(orig + extra)
                counts["kept_rows"] += 1
            else:
                rej_rows.append(orig + extra + [reason or "filtered"])
                counts["dropped_rows"] += 1

        out_p.parent.mkdir(parents=True, exist_ok=True)
        with out_p.open("w", encoding="utf-8", newline="") as f:
            csv.writer(f, delimiter=delim, lineterminator="\n").writerows(kept_rows)

        rej_str = None
        if rejected_path:
            rej_p = Path(rejected_path).resolve()
            rej_p.parent.mkdir(parents=True, exist_ok=True)
            with rej_p.open("w", encoding="utf-8", newline="") as f:
                csv.writer(f, delimiter=delim, lineterminator="\n").writerows(rej_rows)
            rej_str = str(rej_p)

        return {
            "ok": True,
            "sdk_version": __version__,
            "input_file": str(in_p),
            "output_file": str(out_p),
            "rejected_file": rej_str,
            "phone_column": col_name,
            "elapsed_ms": int((time.time() - t0) * 1000),
            "billing": {
                "net_api_lookups": meta["net_api_lookups"],
                "cache_30d_hits_free": meta["cache_30d_hits"],
                "in_file_reused_free": meta["in_file_reused"],
                "blank_rows_free": meta["blank_rows"],
                "idempotent_replays_free": meta["idempotent_replays"],
                "credits_remaining": self.last_rate_meta.get("credits_remaining"),
            },
            "counts": counts,
        }


def cli_main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="bpv",
        description="BulkPhoneValidator Official Python CLI — Live NPAC LRN, Carrier OCN & VoIP Scrubber",
    )
    parser.add_argument("-v", "--version", action="version", version=f"bulkphonevalidator {__version__}")
    sub = parser.add_subparsers(dest="command")

    p_clean = sub.add_parser("clean", help="Scrub a CSV/TSV phone list with 30-day local $0 cache")
    p_clean.add_argument("input", help="Input CSV/TSV path")
    p_clean.add_argument("-o", "--output", help="Cleaned output CSV/TSV path")
    p_clean.add_argument("--rejected", help="Optional audit CSV for dropped rows")
    p_clean.add_argument("-c", "--column", help="Phone column name or index (auto-detected if omitted)")
    p_clean.add_argument("--country", default="US", help="Default ISO2 country code (default: US)")
    p_clean.add_argument("--mobiles-only", action="store_true", help="Keep only valid mobile numbers")
    p_clean.add_argument("--drop-voip", action="store_true", help="Drop VoIP & TextNow/burner numbers")
    p_clean.add_argument("--drop-disposable", action="store_true", help="Drop disposable VoIP burners")
    p_clean.add_argument("--drop-landline", action="store_true", help="Drop landline numbers")
    p_clean.add_argument("--drop-invalid", action="store_true", help="Drop invalid/unassigned numbers")
    p_clean.add_argument("--drop-duplicates", action="store_true", help="Drop duplicate E.164 numbers")
    p_clean.add_argument("--max-risk", type=int, help="Drop numbers with risk_score > threshold")
    p_clean.add_argument("--batch-size", type=int, help="Batch chunk size")
    p_clean.add_argument("--cache-days", type=int, default=30, help="Local E.164 disk cache TTL (default: 30)")
    p_clean.add_argument("--no-cache", action="store_true", help="Disable local 30-day cache")
    p_clean.add_argument("--api-key", help="API key (or set BPV_API_KEY)")
    p_clean.add_argument("--sandbox-email", help="Auto-mint a $0 bpv_test_ sandbox key")
    p_clean.add_argument("--base-url", default=os.environ.get("BPV_BASE_URL", DEFAULT_BASE_URL))
    p_clean.add_argument("--dry-run", action="store_true", help="Preview offline counts & USD quote at $0")
    p_clean.add_argument("--json", action="store_true", help="Output machine-readable JSON summary")
    p_clean.add_argument("-y", "--yes", action="store_true", help="Non-interactive confirmation")

    p_lookup = sub.add_parser("lookup", help="Validate a single phone number")
    p_lookup.add_argument("phone", help="Phone number to validate")
    p_lookup.add_argument("--country", default="US")
    p_lookup.add_argument("--api-key")
    p_lookup.add_argument("--sandbox-email")
    p_lookup.add_argument("--base-url", default=os.environ.get("BPV_BASE_URL", DEFAULT_BASE_URL))

    p_bal = sub.add_parser("balance", help="Check remaining free checks & prepaid USD wallet")
    p_bal.add_argument("--api-key")
    p_bal.add_argument("--base-url", default=os.environ.get("BPV_BASE_URL", DEFAULT_BASE_URL))

    p_sb = sub.add_parser("sandbox-key", help="Mint & cache a $0 bpv_test_ sandbox key")
    p_sb.add_argument("email", help="Work email address")
    p_sb.add_argument("--base-url", default=os.environ.get("BPV_BASE_URL", DEFAULT_BASE_URL))

    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 0

    try:
        if args.command == "sandbox-key":
            client = BulkPhoneValidatorClient(base_url=args.base_url, client_header=f"bulkphonevalidator-pycli/{__version__}")
            res = client.provision_sandbox_key(args.email, activate=True, save_to_disk=True, source="pypi_cli")
            print(json.dumps(res, indent=2))
            return 0

        client = BulkPhoneValidatorClient(
            api_key=getattr(args, "api_key", None),
            base_url=args.base_url,
            client_header=f"bulkphonevalidator-pycli/{__version__}",
        )
        if not client.api_key and getattr(args, "sandbox_email", None):
            client.provision_sandbox_key(args.sandbox_email, activate=True, save_to_disk=True, source="pypi_cli")

        if args.command == "lookup":
            print(json.dumps(client.validate_phone(args.phone, default_country=args.country), indent=2))
            return 0

        if args.command == "balance":
            print(json.dumps(client.get_account_balance(), indent=2))
            return 0

        if args.command == "clean":
            summary = client.clean_csv(
                args.input,
                args.output,
                rejected_path=args.rejected,
                column=args.column,
                default_country=args.country,
                mobiles_only=args.mobiles_only,
                drop_voip=args.drop_voip,
                drop_disposable=args.drop_disposable,
                drop_landline=args.drop_landline,
                drop_invalid=args.drop_invalid,
                drop_duplicates=args.drop_duplicates,
                max_risk=args.max_risk,
                batch_size=args.batch_size,
                cache_days=0 if args.no_cache else args.cache_days,
                dry_run=args.dry_run,
            )
            if args.json or args.dry_run:
                print(json.dumps(summary, indent=2))
            else:
                c = summary["counts"]
                print(
                    f"Done in {summary['elapsed_ms'] / 1000:.2f}s -> {summary['output_file']}\n"
                    f"  Kept: {c['kept_rows']} | Dropped: {c['dropped_rows']} | Mobile: {c['mobile']} | "
                    f"Landline: {c['landline']} | VoIP: {c['voip']} ({c['disposable_voip']} disposable) | "
                    f"Invalid: {c['invalid']} | Duplicates: {c['duplicates_flagged']}"
                )
            return 0
    except BulkPhoneValidatorError as exc:
        sys.stderr.write(f"[BPV Error] ({exc.code}) {exc}\n")
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(cli_main())
