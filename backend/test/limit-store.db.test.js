// Runs only against a real PostgreSQL test database, because the whole point is what the database does when
// requests arrive at the same moment: TEST_DATABASE_URL=<…/shopwithme_test> node --test test/limit-store.db.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const url = process.env.TEST_DATABASE_URL;
const usable = Boolean(url) && /\/[^/?]*_test(\?|$)/.test(url);
if (url && !usable) throw new Error('TEST_DATABASE_URL must name a database ending in _test');

test('limits counted in PostgreSQL', { skip: !usable && 'set TEST_DATABASE_URL to run' }, async (t) => {
  const { PrismaClient } = require('../generated/postgres-client');
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  const { createLimitStore, removeOldLimits } = require('../src/utils/limitStore');
  const run = `run-${Date.now()}`;
  const store = (prefix, windowMs = 60_000) => {
    const created = createLimitStore(prisma, prefix);
    created.init({ windowMs });
    return created;
  };
  t.after(async () => {
    await prisma.$executeRaw`DELETE FROM "RateLimit"`;
    await prisma.$disconnect();
  });

  await t.test('20 increments at once count 20', async () => {
    const login = store('login');
    const results = await Promise.all(Array.from({ length: 20 }, () => login.increment(`${run} k`)));
    assert.deepEqual(results.map((r) => r.totalHits).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
    // The end of the window is a minute from now, whatever the database's time zone is.
    for (const { resetTime } of results) {
      const ahead = resetTime - Date.now();
      assert.ok(ahead > 50_000 && ahead <= 61_000, `resetTime is ${ahead} ms ahead`);
    }
  });

  await t.test('a new store sees the earlier count, and other prefixes do not', async () => {
    assert.equal((await store('login').get(`${run} k`)).totalHits, 20);
    assert.equal(await store('pay').get(`${run} k`), undefined);
    assert.equal((await store('pay').increment(`${run} k`)).totalHits, 1);
  });

  await t.test('decrement, resetKey, and a new window after the old one ends', async () => {
    const login = store('login');
    await login.decrement(`${run} k`);
    assert.equal((await login.get(`${run} k`)).totalHits, 19);
    await login.resetKey(`${run} k`);
    assert.equal(await login.get(`${run} k`), undefined);
    const quick = store('quick', 50);
    await quick.increment(`${run} q`);
    await quick.decrement(`${run} q`);
    await quick.decrement(`${run} q`);
    assert.equal((await quick.get(`${run} q`)).totalHits, 0, 'never below 0');
    await quick.increment(`${run} q`);
    await quick.increment(`${run} q`);
    await new Promise((resolve) => { setTimeout(resolve, 80); });
    assert.equal(await quick.get(`${run} q`), undefined);
    assert.equal((await quick.increment(`${run} q`)).totalHits, 1);
  });

  await t.test('keys are stored hashed, and old rows are removed', async () => {
    await store('login').increment(`${run} 127.0.0.1 person@example.com`);
    const rows = await prisma.$queryRaw`SELECT "key" FROM "RateLimit"`;
    assert.ok(rows.length > 0);
    assert.ok(rows.every((row) => /^[0-9a-f]{64}$/.test(row.key)), 'only hashes');
    await store('old', 10).increment(`${run} o`);
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    const [{ before }] = await prisma.$queryRaw`SELECT now() AS before`;
    assert.ok(await removeOldLimits(prisma) >= 1);
    // Rows that had ended before the clean-up started; others may end while the test runs.
    const left = await prisma.$queryRaw`SELECT count(*)::int AS n FROM "RateLimit" WHERE "resetAt" <= ${before}`;
    assert.equal(left[0].n, 0);
  });
});
