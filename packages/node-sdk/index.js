const DEFAULT_BASE_URL = 'https://api.bulkphonevalidator.com';

export class BulkPhoneValidatorError extends Error {
  constructor(message, { status = 0, code = 'request_failed', body = null } = {}) {
    super(message);
    this.name = 'BulkPhoneValidatorError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export class BulkPhoneValidatorClient {
  constructor({ apiKey, baseUrl = DEFAULT_BASE_URL, timeoutMs = 15000 } = {}) {
    this.apiKey = apiKey || process.env.BPV_API_KEY || '';
    this.baseUrl = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = Number(timeoutMs || 15000);
  }

  async _request(method, endpoint, { body = null, requireAuth = true, idempotencyKey = null } = {}) {
    if (requireAuth && !this.apiKey) {
      throw new BulkPhoneValidatorError(
        'Missing API key. Pass { apiKey } or set the BPV_API_KEY environment variable.',
        { code: 'missing_api_key' }
      );
    }

    const headers = { Accept: 'application/json' };
    if (requireAuth) headers.Authorization = `Bearer ${this.apiKey}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}${endpoint}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }
      if (!res.ok) {
        const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
        throw new BulkPhoneValidatorError(msg, {
          status: res.status,
          code: (data && data.error) || `http_${res.status}`,
          body: data
        });
      }
      return data;
    } finally {
      clearTimeout(timer);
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

  async provisionSandboxKey(email) {
    return this._request('POST', '/v1/auth/sandbox-key', {
      body: { email: String(email || '').trim() },
      requireAuth: false
    });
  }

  async health() {
    return this._request('GET', '/v1/health', { requireAuth: false });
  }
}

export default BulkPhoneValidatorClient;
