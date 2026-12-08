const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiClient, passwordProblem } = require('@shopwithme/shared');
const en = require('@shopwithme/shared/src/i18n/en');
const km = require('@shopwithme/shared/src/i18n/km');
const { validatePassword } = require('../../../backend/src/utils/accountRules');

test('the apps and the server accept the same passwords', () => {
  const cases = [
    ['', 'auth.passwordShort'],
    ['a'.repeat(7), 'auth.passwordShort'],
    ['a'.repeat(8), null],
    ['a'.repeat(72), null],
    ['a'.repeat(73), 'auth.passwordLong'],
    ['ក'.repeat(24), null],
    ['ក'.repeat(25), 'auth.passwordLong'],
    ['😀'.repeat(7), 'auth.passwordShort'],
    ['😀'.repeat(8), null],
  ];
  for (const [password, problem] of cases) {
    assert.equal(passwordProblem(password), problem, password);
    assert.equal(Boolean(validatePassword(password).error), Boolean(problem), password);
  }
});

// A client whose requests all get 401. `saved.token` is the login saved on the device.
function rejectedClient(token, whileRunning = () => {}) {
  const saved = { token };
  const api = createApiClient({ baseURL: 'http://example.invalid/api', getToken: async () => saved.token });
  api.raw.defaults.adapter = async (config) => {
    whileRunning(saved);
    throw Object.assign(new Error('401'), { config, response: { status: 401, data: {}, config } });
  };
  const ended = [];
  const stop = api.onSessionEnded(() => ended.push(saved.token));
  return { api, ended, stop };
}

test('a 401 for the saved login ends the session and is still thrown', async () => {
  const { api, ended, stop } = rejectedClient('old');
  await assert.rejects(api.getCart(), (err) => err.response.status === 401);
  assert.deepEqual(ended, ['old']);
  stop();
  await assert.rejects(api.getCart());
  assert.equal(ended.length, 1);
});

test('a late 401 for an older login is ignored', async () => {
  const { api, ended } = rejectedClient('old', (saved) => { saved.token = 'new'; });
  await assert.rejects(api.getCart());
  assert.deepEqual(ended, []);
});

test('a 401 that arrives before the new login is saved waits for it', async () => {
  const saved = { token: 'old' };
  const api = createApiClient({ baseURL: 'http://example.invalid/api', getToken: async () => saved.token });
  const ended = [];
  api.onSessionEnded(() => ended.push(saved.token));
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  let changeStatus = 200;
  api.raw.defaults.adapter = async (config) => {
    if (config.url === '/auth/password') await pause(20);
    const status = config.url === '/auth/password' ? changeStatus : 401;
    const response = { status, data: { token: 'new' }, headers: {}, config };
    if (status === 200) return response;
    throw Object.assign(new Error(String(status)), { config, response });
  };
  const save = async ({ data }) => { await pause(20); saved.token = data.token; };

  const change = api.changePassword({}, save);
  await assert.rejects(api.getCart());
  await change;
  assert.deepEqual(ended, []);

  // A refused change leaves the login as it was, so a 401 still counts, and the change itself never waits for itself.
  for (changeStatus of [400, 401]) {
    ended.length = 0;
    await Promise.all([assert.rejects(api.changePassword({}, save)), assert.rejects(api.getCart())]);
    assert.ok(ended.length > 0, String(changeStatus));
  }
});

test("a wrong password at login doesn't end a session", async () => {
  for (const saved of [null, 'still logged in']) {
    const { api, ended } = rejectedClient(saved);
    await assert.rejects(api.login({ email: 'a@example.com', password: 'wrong' }));
    assert.deepEqual(ended, []);
  }
});

test('other errors and a lost connection keep the session', async () => {
  const { api, ended } = rejectedClient('old');
  for (const response of [{ status: 403 }, { status: 500 }, undefined]) {
    api.raw.defaults.adapter = async (config) => { throw Object.assign(new Error('failed'), { config, response }); };
    await assert.rejects(api.getCart(), /failed/);
  }
  assert.deepEqual(ended, []);
});

test('account calls use the right routes', async () => {
  const api = createApiClient({ baseURL: 'http://example.invalid/api' });
  const seen = [];
  api.raw.defaults.adapter = async (config) => {
    seen.push([config.method, config.url, JSON.parse(config.data)]);
    return { data: {}, status: 200, headers: {}, config };
  };
  await api.forgotPassword('a@example.com');
  await api.resetPassword({ email: 'a@example.com', code: '012345', password: 'new password' });
  await api.changePassword({ currentPassword: 'old', password: 'new password' }, () => {});
  await api.updateProfile({ fullName: 'Dara', phone: '' });
  assert.deepEqual(seen, [
    ['post', '/auth/forgot-password', { email: 'a@example.com' }],
    ['post', '/auth/reset-password', { email: 'a@example.com', code: '012345', password: 'new password' }],
    ['put', '/auth/password', { currentPassword: 'old', password: 'new password' }],
    ['put', '/auth/me', { fullName: 'Dara', phone: '' }],
  ]);
});

test('every v1.4.1 key has a Khmer translation', () => {
  const keys = [
    ...['forgot', 'resetTitle', 'resetSubtitle', 'sendCode', 'codeSent', 'code', 'newPassword', 'passwordRule', 'passwordShort',
      'passwordLong', 'saveAndLogin', 'resend', 'resendIn', 'otherEmail', 'resetFailed', 'sessionEnded'].map((key) => `auth.${key}`),
    ...['edit', 'phone', 'saved', 'saveError', 'changePassword', 'currentPassword', 'otherDevices', 'passwordSaved',
      'passwordError'].map((key) => `profile.${key}`),
    'common.save',
  ];
  assert.deepEqual(keys.filter((key) => !en[key] || !km[key]), []);
  assert.match(km['auth.resendIn'], /\{seconds\}/);
});
