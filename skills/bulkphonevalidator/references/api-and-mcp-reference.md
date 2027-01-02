# BulkPhoneValidator API & Remote MCP Quick Reference

## Endpoints (US-East Ashburn · `api.bulkphonevalidator.com`)

| Purpose | Method & Path | Auth |
| :--- | :--- | :--- |
| Health & NANPA/OCN Readiness | `GET /v1/health` | Public (`$0`) |
| Mint `$0` Sandbox Key (`bpv_test_`) | `POST /v1/sandbox/keys` | Public (`$0`) |
| Single Live Phone Lookup | `POST /v1/lookups` | `Bearer $BPV_API_KEY` |
| Sync Batch Lookup (`1–1,000` rows) | `POST /v1/lookups/batch` | `Bearer $BPV_API_KEY` + `Idempotency-Key` |
| Account Balance & Remaining Credits | `GET /v1/account/balance` | `Bearer $BPV_API_KEY` |
| Hosted Streamable HTTP Remote MCP | `POST /mcp` | `Bearer $BPV_API_KEY` (optional for sandbox mint) |
| OpenAPI 3.1 Spec | `GET /openapi.json` | Public |

## Example: Single Live Lookup (`POST /v1/lookups`)

```bash
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"(415) 858-6273","default_country":"US"}'
```

Key response fields to inspect:
- `e164_format`: Normalized ITU-T E.164 string (e.g. `+14158586273`)
- `valid`: Boolean format & exchange validity
- `line_type`: `mobile` | `landline` | `voip` | `toll_free` | `unknown`
- `carrier`: Current serving carrier brand (resolved via `live_npac_lrn` for ported US/CA numbers)
- `ported`: Boolean indicating whether number was ported away from its original NPA-NXX block holder
- `disposable_voip`: Boolean flag for high-risk virtual/burner SMS pools
- `risk_score`: `0–100` numeric VoIP / SMS-pumping risk score
- `routing_source`: `live_npac_lrn` (North America live porting) or `live_global_carrier` (international)

## Example: Sync Batch Lookup (`POST /v1/lookups/batch`)

```bash
curl -s -X POST https://api.bulkphonevalidator.com/v1/lookups/batch \
  -H "Authorization: Bearer $BPV_API_KEY" \
  -H "Idempotency-Key: batch-20270102-001" \
  -H "Content-Type: application/json" \
  -d '{
    "default_country": "US",
    "phones": ["(415) 858-6273", "212-202-4410", "1-800-444-4444"]
  }'
```

## Example: MCP Client Configuration (Cursor / Windsurf / Claude)

```json
{
  "mcpServers": {
    "bulkphonevalidator": {
      "url": "https://api.bulkphonevalidator.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_BPV_API_KEY"
      }
    }
  }
}
```

## Helpful Links

- Free Browser Carrier Lookup: https://bulkphonevalidator.com/phone-carrier-lookup
- Landline Remover (No-Code CSV): https://bulkphonevalidator.com/landline-remover
- SMS Pumping & Pre-OTP Gate Guide: https://bulkphonevalidator.com/sms-pumping-protection
- Transparent Pricing (`$0.0035/lookup`, no 10x porting surcharge): https://bulkphonevalidator.com/pricing
