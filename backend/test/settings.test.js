const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'test-only-secret';
process.env.TRUST_PROXY = '1';
const db = {};
const prismaPath = require.resolve('../src/config/prisma.js');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
const { checkSettings } = require('../src/utils/settings');
const app = require('../src/app');

const good = {
  NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), CLIENT_URL: 'https://shop.example', STORAGE: 'folders',
  SMTP_URL: 'smtps://u:p@mail.example', MAIL_FROM: 'Shop <a@shop.example>', TRUST_PROXY: '1',
};

test('production refuses unsafe settings', () => {
  assert.deepEqual(checkSettings(good).errors, []);
  for (const change of [
    { JWT_SECRET: '' }, { JWT_SECRET: 'short' }, { JWT_SECRET: 'replace-with-a-long-random-string' },
    { CLIENT_URL: '' }, { API_PUBLIC_URL: 'http://api.example' }, { STORAGE: 's3' }, { STORAGE: 'cloud' }, { TRUST_PROXY: 'yes' },
  ]) {
    assert.equal(checkSettings({ ...good, ...change }).errors.length, 1, JSON.stringify(change));
  }
  assert.deepEqual(checkSettings({ ...good, API_PUBLIC_URL: 'https://api.shop.example' }).errors, []);
  const secret = checkSettings({ ...good, JWT_SECRET: 'my-secret', S3_SECRET_ACCESS_KEY: 'hidden-key', STORAGE: 's3' });
  assert.ok(!JSON.stringify(secret).includes('my-secret') && !JSON.stringify(secret).includes('hidden-key'), 'no values in messages');
});

test('warnings for folders, no email and no proxy setting', () => {
  const result = checkSettings({ ...good, SMTP_URL: '', TRUST_PROXY: '' });
  assert.equal(result.errors.length, 0);
  assert.equal(result.warnings.length, 3);
  const s3 = { ...good, STORAGE: 's3', S3_ENDPOINT: 'https://x.r2.example', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'i', S3_SECRET_ACCESS_KEY: 'k' };
  assert.deepEqual(checkSettings(s3), { errors: [], warnings: [] });
});

test('development is never refused', () => {
  assert.deepEqual(checkSettings({}).errors, []);
  assert.deepEqual(checkSettings({ JWT_SECRET: 'short', CLIENT_URL: '' }).errors, []);
});

async function get(url) {
  const server = app.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`);
    return { status: res.status, body: await res.json() };
  } finally { server.close(); }
}

test('/health reports the database', async (t) => {
  db.$queryRaw = async () => [{ '?column?': 1 }];
  assert.deepEqual(await get('/health'), { status: 200, body: { status: 'ok' } });
  t.mock.method(console, 'error', () => {});
  db.$queryRaw = async () => { throw new Error("Can't reach database server at secret-host:5432"); };
  assert.deepEqual(await get('/health'), { status: 503, body: { status: 'database unavailable' } });
});

test('TRUST_PROXY tells Express how many proxies are in front', () => {
  assert.equal(app.get('trust proxy'), 1);
});
