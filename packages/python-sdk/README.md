# bulkphonevalidator — Official Python SDK, Pandas Scrubber & CLI

Zero-dependency Python SDK, **Pandas DataFrame scrubber**, and **1-line CSV/TSV CLI** for [BulkPhoneValidator](https://bulkphonevalidator.com/) — real-time North American **Live NPAC LRN** porting, **364,000+** NANPA/CNAC blocks, **3,066** carrier OCNs, and **0–100 disposable VoIP / TextNow burner risk scoring**.

- **Zero runtime dependencies** (pure Python `>=3.9` standard library; optional `pandas` DataFrame helper built in)
- **Instant `$0` Sandbox Key** (`client.provision_sandbox_key("dev@company.com")`) — test immediately with zero signup or card
- **100 free live lookups** on account confirmation at [bulkphonevalidator.com/account](https://bulkphonevalidator.com/account), then **$0.0035/lookup** ($0.0033 at 250k+, $0.0031 at 1M+) from a $10 prepaid wallet that never expires
- **Billing Safety Guarantee**: `$0` on blank rows, `4xx/429/5xx` errors, 24-hour `Idempotency-Key` retries, and **30-day local E.164 disk cache** (`~/.bulkphonevalidator/cache-v1.json`)

---

## Installation

```bash
pip install bulkphonevalidator
```

---

## 1. Quickstart (Zero-Signup `$0` Sandbox or Live Key)

```python
from bulkphonevalidator import BulkPhoneValidatorClient

client = BulkPhoneValidatorClient()

# Optional: mint & activate an instant $0 bpv_test_ sandbox key in 1 call
if not client.api_key:
    client.provision_sandbox_key("dev@yourcompany.com")

res = client.validate_phone("(415) 858-6273", default_country="US")
print(res["e164_format"], res["line_type"], res["carrier"], res["risk_score"])
# +14158586273 mobile AT&T Mobility 5
```

---

## 2. Clean a Pandas DataFrame in 1 Line

```python
import pandas as pd
from bulkphonevalidator import BulkPhoneValidatorClient

df = pd.read_csv("leads.csv")
client = BulkPhoneValidatorClient(api_key="bpv_live_...")

# Auto-detects phone column, skips blank cells at $0, reuses 30-day local cache,
# appends bpv_e164 / bpv_line_type / bpv_carrier / bpv_risk_score / bpv_sms_action,
# and filters out VoIP burners & landlines:
clean_mobiles_df = client.clean_dataframe(
    df,
    column="phone",
    default_country="US",
    mobiles_only=True,
    drop_voip=True,
    drop_duplicates=True,
)
clean_mobiles_df.to_csv("sms_safe_mobiles.csv", index=False)
```

---

## 3. Terminal CLI (`bpv` / `bulkphonevalidator`)

```bash
# Scrub a CSV in 1 line: keep SMS-safe mobile numbers, drop VoIP/TextNow & landlines
bpv clean leads.csv -o clean.csv --rejected dropped.csv --drop-voip --mobiles-only -y

# Preview exact USD cost offline before spending a cent ($0 dry-run)
bpv clean leads.csv --dry-run

# Single lookup or balance check
bpv lookup "212-202-4410" --country US
bpv balance
```

---

## Links

- **Web CSV/Excel Validator & Wallet**: <https://bulkphonevalidator.com/>
- **REST API & OpenAPI 3.1 Docs**: <https://bulkphonevalidator.com/api-docs>
- **Remote & Local MCP Server (Claude / Cursor / ChatGPT)**: <https://bulkphonevalidator.com/mcp-server>
- **Google Sheets Add-on & CRM Guides**: <https://bulkphonevalidator.com/integrations>
