# Python SDK, Pandas DataFrame Scrubber & CLI (`bulkphonevalidator` v1.2.0)

Validate North American & international phone numbers directly from **Python `>=3.9`**, **Pandas DataFrames**, **Jupyter Notebooks**, or **Airflow / dbt / CI pipelines** with zero third-party runtime dependencies.

---

## 1. Install

```bash
pip install bulkphonevalidator
```

---

## 2. Quickstart (Zero-Signup `$0` Sandbox Key or Live Key)

```python
from bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient()  # Reads BPV_API_KEY or ~/.bulkphonevalidator/credentials.json

# Optional: mint an instant $0 bpv_test_ sandbox key in 1 call (no browser signup required)
if not client.api_key:
    client.provision_sandbox_key("data-team@yourcompany.com")

res = client.validate_phone("(415) 858-6273", default_country="US")
print(res["e164_format"], res["line_type"], res["carrier"], res["ported"], res["risk_score"])
```

---

## 3. Clean a Pandas DataFrame in 1 Line (`$0` Blank Cells & 30-Day Local Cache)

```python
import pandas as pd
from bulkphonevalidator import BulkPhoneValidatorClient

df = pd.read_csv("crm_leads.csv")
client = BulkPhoneValidatorClient(api_key="bpv_live_...")

clean_mobiles = client.clean_dataframe(
    df,
    column="phone",          # Auto-detected if omitted
    default_country="US",
    mobiles_only=True,       # Keep valid wireless numbers only
    drop_voip=True,          # Drop TextNow, Sinch/Onvoy, Google Voice & virtual burners
    drop_duplicates=True,    # Deduplicate across formats: (415) 858-6273 == +14158586273
)
clean_mobiles.to_csv("sms_safe_mobiles.csv", index=False)
```

Appended columns:

| Column | Type | Example | Purpose |
| :--- | :--- | :--- | :--- |
| `bpv_e164` | `str` | `+14158586273` | Normalized ITU-T E.164 key |
| `bpv_valid` | `bool` | `True` | Structural + exchange assignment validity |
| `bpv_line_type` | `str` | `mobile` / `landline` / `voip` | Live carrier line classification |
| `bpv_carrier` | `str` | `AT&T Mobility` | Current serving carrier (`live_npac_lrn` / `live_global_carrier`) |
| `bpv_ported` | `bool` | `False` | Live NPAC LRN number porting indicator |
| `bpv_disposable_voip` | `bool` | `False` | High-turnover disposable VoIP / TextNow burner flag |
| `bpv_risk_score` | `int` | `5` | `0–100` SMS/signup fraud risk score |
| `bpv_quiet_hours` | `str` | `21:00-08:00 America/Los_Angeles` | TCPA local quiet-hours window |
| `bpv_sms_action` | `str` | `SEND_SMS` / `REVIEW_VOIP` / `SUPPRESS_SMS` | Recommended 10DLC workflow routing |

---

## 4. Python Terminal CLI (`bpv`)

```bash
# Preview exact USD cost offline ($0 dry-run)
bpv clean leads.csv --dry-run

# Scrub CSV in 1 command with 30-day local $0 cache & deterministic 24h Idempotency-Key
bpv clean leads.csv -o clean.csv --rejected dropped.csv --drop-voip --mobiles-only -y
```

---

## 5. Billing & Auto-Refill Protection

- **100 free live lookups** on signup at <https://bulkphonevalidator.com/account>, then **$0.0035/lookup** (`$0.0033` at 250k+, `$0.0031` at 1M+) from a `$10` prepaid wallet that never expires.
- **`$0` Loss Guarantee**: Blank cells, `4xx/429/5xx` errors, 24-hour `Idempotency-Key` retries, and repeat numbers hitting your **30-day local E.164 disk cache** (`~/.bulkphonevalidator/cache-v1.json`) cost `$0.00`.
- **Optional `<$3.00` Auto-Refill**: Opt-in automatic wallet recharge when balance drops below `$3.00` (protected by a `2x / $100 per 24h` circuit breaker and instant email receipts).
