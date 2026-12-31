const DEFAULT_BASE_URL = 'https://api.bulkphonevalidator.com';
export const SDK_VERSION = '1.2.0';

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BulkPhoneValidatorError extends Error {
  constructor(message, { status = 0, code = 'request_failed', body = null, headers = {} } = {}) {
    super(message);
    this.name = 'BulkPhoneValidatorError';
    this.status = status;
    this.code = code;
    this.body = body;
    this.sandboxKeyEndpoint = (body && body.sandbox_key_endpoint) || null;
    this.signup100FreeUrl = (body && body.signup_100_free_url) || null;
    this.topupUrl = (body && body.topup_url) || null;
    this.retryAfterSeconds =
      (body && body.retry_after_seconds != null ? Number(body.retry_after_seconds) : null) ??
      (headers['retry-after'] ? Number(headers['retry-after']) : null);
  }
}

export class BulkPhoneValidatorClient {
  constructor({
    apiKey,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = 20000,
    clientHeader = `bulkphonevalidator-node-sdk/${SDK_VERSION}`,
    maxRetries = 2
  } = {}) {
    this.apiKey = apiKey || process.env.BPV_API_KEY || '';
    this.baseUrl = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = Number(timeoutMs || 20000);
    this.clientHeader = String(clientHeader || `bulkphonevalidator-node-sdk/${SDK_VERSION}`);
    this.maxRetries = Math.max(0, Number(maxRetries ?? 2));
    this.lastRateMeta = null;
  }

  setApiKey(nextKey) {
    this.apiKey = String(nextKey || '').trim();
  }

  async _request(method, endpoint, { body = null, requireAuth = true, idempotencyKey = null } = {}) {
    if (requireAuth && !this.apiKey) {
      throw new BulkPhoneValidatorError(
        'Missing API key. Pass { apiKey }, set BPV_API_KEY, or call client.provisionSandboxKey(email) for an instant $0 bpv_test_ key.',
        {
          code: 'missing_api_key',
          body: {
            sandbox_key_endpoint: `${this.baseUrl}/v1/auth/sandbox-key`,
            signup_100_free_url: 'https://bulkphonevalidator.com/account?tab=signup'
          }
        }
      );
    }

    const headers = {
      Accept: 'application/json',
      'X-BPV-Client': this.clientHeader
    };
    if (requireAuth) headers.Authorization = `Bearer ${this.apiKey}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey);

    let attempt = 0;
    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await fetch(`${this.baseUrl}${endpoint}`, {
          method,
          headers,
          body: body !== null ? JSON.stringify(body) : undefined,
          signal: controller.signal
        });

        const hdrMeta = {
          creditsRemaining: res.headers.get('x-credits-remaining') !== null ? Number(res.headers.get('x-credits-remaining')) : null,
          keyMode: res.headers.get('x-key-mode') || null,
          rateLimit: res.headers.get('x-ratelimit-limit') !== null ? Number(res.headers.get('x-ratelimit-limit')) : null,
          rateLimitRemaining: res.headers.get('x-ratelimit-remaining') !== null ? Number(res.headers.get('x-ratelimit-remaining')) : null,
          retryAfter: res.headers.get('retry-after') || null,
          idempotentReplayed: res.headers.get('idempotent-replayed') === 'true'
        };
        this.lastRateMeta = hdrMeta;

        const text = await res.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = { raw: text };
        }

        if (res.status === 429 && attempt < this.maxRetries) {
          attempt += 1;
          const retrySec =
            (data && data.retry_after_seconds != null ? Number(data.retry_after_seconds) : null) ??
            (hdrMeta.retryAfter ? Number(hdrMeta.retryAfter) : null) ??
            1.1;
          const waitMs = Math.min(10000, Math.max(300, Math.ceil(retrySec * 1000) + 120));
          await sleepMs(waitMs);
          continue;
        }

        if (!res.ok) {
          const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
          throw new BulkPhoneValidatorError(msg, {
            status: res.status,
            code: (data && data.error) || `http_${res.status}`,
            body: data,
            headers: { 'retry-after': hdrMeta.retryAfter }
          });
        }
        return data;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  async validatePhone(phone, { defaultCountry = 'US', idempotencyKey = null } = {}) {
    return this._request('POST', '/v1/lookups', {
      body: { phone: String(phone || ''), default_country: defaultCountry },
      idempotencyKey
    });
  }

  async validateBatch(phones, { defaultCountry = 'US', idempotencyKey = null } = {}) {
    if (!Array.isArray(phones) || phones.length === 0 || phones.length > 1000) {
      throw new BulkPhoneValidatorError('phones must be an array of 1 to 1,000 items.', {
        code: 'invalid_batch_size'
      });
    }
    return this._request('POST', '/v1/lookups/batch', {
      body: { default_country: defaultCountry, phones },
      idempotencyKey
    });
  }

  async createAsyncBatch(phones, { filename = 'contacts.csv', defaultCountry = 'US', notifyEmail = undefined, idempotencyKey = null } = {}) {
    const payload = { filename, default_country: defaultCountry, phones };
    if (notifyEmail) payload.notify_email = notifyEmail;
    return this._request('POST', '/v1/batches', { body: payload, idempotencyKey });
  }

  async getBatchStatus(jobId) {
    return this._request('GET', `/v1/batches/${encodeURIComponent(jobId)}`);
  }

  async getAccountBalance() {
    return this._request('GET', '/v1/account');
  }

  async provisionSandboxKey(email, { activate = true, client = 'node-sdk', attribution = undefined } = {}) {
    const payload = { email: String(email || '').trim(), client };
    if (attribution && typeof attribution === 'object') payload.attribution = attribution;
    const data = await this._request('POST', '/v1/auth/sandbox-key', {
      body: payload,
      requireAuth: false
    });
    if (activate && data && data.api_key) {
      this.setApiKey(data.api_key);
    }
    return data;
  }

  async discover() {
    return this._request('GET', '/', { requireAuth: false });
  }

  async health() {
    return this._request('GET', '/v1/health', { requireAuth: false });
  }
}

export default BulkPhoneValidatorClient;
