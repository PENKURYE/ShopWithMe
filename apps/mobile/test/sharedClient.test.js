const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiClient } = require('@shopwithme/shared');

test('api.me passes request options (e.g. the startup timeout) through to axios', async () => {
  const api = createApiClient({ baseURL: 'http://example.invalid/api' });
  let seen;
  const adapter = async (config) => {
    seen = config;
    return { data: { user: null }, status: 200, statusText: 'OK', headers: {}, config };
  };
  await api.me({ timeout: 8000, adapter });
  assert.equal(seen.url, '/auth/me');
  assert.equal(seen.timeout, 8000);
});
