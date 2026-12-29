"""Official zero-dependency Python SDK for BulkPhoneValidator."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

DEFAULT_BASE_URL = "https://api.bulkphonevalidator.com"


class BulkPhoneValidatorError(Exception):
    def __init__(self, message: str, status: int = 0, code: str = "request_failed", body: Any = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.body = body


class BulkPhoneValidatorClient:
    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 15.0,
    ) -> None:
        self.api_key = api_key if api_key is not None else os.environ.get("BPV_API_KEY", "")
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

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
                "Missing API key. Pass api_key=... or set the BPV_API_KEY environment variable.",
                code="missing_api_key",
            )

        headers = {"Accept": "application/json", "User-Agent": "bulkphonevalidator-python/1.0.0"}
        if require_auth:
            headers["Authorization"] = f"Bearer {self.api_key}"
        if idempotency_key:
            headers["Idempotency-Key"] = str(idempotency_key)

        data_bytes = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(body).encode("utf-8")

        req = urllib.request.Request(
            url=f"{self.base_url}{endpoint}",
            data=data_bytes,
            headers=headers,
            method=method,
        )

        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = {"raw": raw}
            msg = (parsed or {}).get("message") or (parsed or {}).get("error") or f"HTTP {exc.code}"
            code = (parsed or {}).get("error") or f"http_{exc.code}"
            raise BulkPhoneValidatorError(msg, status=exc.code, code=code, body=parsed) from exc

    def validate_phone(
        self,
        phone: str,
        default_country: str = "US",
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        return self._request(
            "POST",
            "/v1/lookups",
            body={"phone": str(phone), "default_country": default_country},
            idempotency_key=idempotency_key,
        )

    def validate_batch(
        self,
        phones: List[str],
        default_country: str = "US",
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not phones or len(phones) > 1000:
            raise BulkPhoneValidatorError("phones must contain 1 to 1,000 items.", code="invalid_batch_size")
        return self._request(
            "POST",
            "/v1/lookups/batch",
            body={"default_country": default_country, "phones": phones},
            idempotency_key=idempotency_key,
        )

    def create_async_batch(
        self,
        phones: List[str],
        filename: str = "contacts.csv",
        default_country: str = "US",
        notify_email: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "filename": filename,
            "default_country": default_country,
            "phones": phones,
        }
        if notify_email:
            payload["notify_email"] = notify_email
        return self._request("POST", "/v1/batches", body=payload, idempotency_key=idempotency_key)

    def get_batch_status(self, job_id: str) -> Dict[str, Any]:
        return self._request("GET", f"/v1/batches/{urllib.parse.quote(job_id, safe='')}")

    def get_account_balance(self) -> Dict[str, Any]:
        return self._request("GET", "/v1/account")

    def provision_sandbox_key(self, email: str) -> Dict[str, Any]:
        return self._request("POST", "/v1/auth/sandbox-key", body={"email": email.strip()}, require_auth=False)

    def health(self) -> Dict[str, Any]:
        return self._request("GET", "/v1/health", require_auth=False)
