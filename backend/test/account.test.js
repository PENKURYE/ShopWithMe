const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

// The real app over HTTP, with an in-memory stand-in for the Prisma calls the account code makes.
// Each test file is its own process, so replacing Prisma here affects no other tests.
const store = { user: [], passwordReset: [], auditEvent: [] };
const clone = (value) => (value ? structuredClone(value) : null);
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some((option) => matches(row, option));
    if (value === null || typeof value !== 'object' || value instanceof Date) return row[key] === value;
    return Object.entries(value).every(([operator, limit]) => {
      if (operator === 'not') return row[key] !== limit;
      if (row[key] === null || row[key] === undefined) return false; // like SQL: NULL never compares as true
      if (operator === 'gt') return row[key] > limit;
      if (operator === 'lt') return row[key] < limit;
      if (operator === 'lte') return row[key] <= limit;
      throw new Error(`unsupported filter ${operator}`);
    });
  });
}
function write(row, data) {
  for (const [key, value] of Object.entries(data)) {
    row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment : value;
  }
}
const table = (name, defaults) => ({
  findUnique: async ({ where }) => clone(store[name].find((row) => matches(row, where))),
  create: async ({ data }) => { const row = { ...defaults(), ...data }; store[name].push(row); return clone(row); },
  update: async ({ where, data }) => { const row = store[name].find((item) => matches(item, where)); write(row, data); return clone(row); },
  updateMany: async ({ where, data }) => {
    const rows = store[name].filter((row) => matches(row, where));
    rows.forEach((row) => write(row, data));
    return { count: rows.length };
  },
  upsert: async ({ where, create }) => {
    const row = store[name].find((item) => matches(item, where));
    if (row) return clone(row);
    const created = { ...defaults(), ...create };
    store[name].push(created);
    return clone(created);
  },
});
let seq = 0;
const db = {
  user: table('user', () => ({ id: `user-${++seq}`, phone: null, isSeller: false, tokenVersion: 0 })),
  passwordReset: table('passwordReset', () => ({ codeHash: null, expiresAt: null, attempts: 0, lastSentAt: null, dayStartedAt: new Date(), sentToday: 0 })),
  auditEvent: table('auditEvent', () => ({})),
  $transaction: async (work) => {
    const before = structuredClone(store);
    try { return await work(db); } catch (error) { Object.assign(store, before); throw error; }
  },
};
const prismaPath = require.resolve('../src/config/prisma.js');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
const app = require('../src/app');

let server;
let origin;
test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach((t) => { if (!process.env.DEBUG_TESTS) t.mock.method(console, 'error', () => {}); });

async function request(method, url, { token, body } = {}) {
  const res = await fetch(`${origin}/api/auth${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text), text };
}
const PASSWORD = 'old-password';
// Saves an account directly, then logs in.
async function account(password = PASSWORD) {
  const email = `person-${++seq}@example.com`;
  const user = await db.user.create({ data: { email, fullName: 'Person', passwordHash: await bcrypt.hash(password, 4) } });
  const login = await request('POST', '/login', { body: { email, password } });
  return { id: user.id, email, login, token: login.body.token };
}
const rowOf = (id) => store.user.find((user) => user.id === id);
const me = async (token) => (await request('GET', '/me', { token })).status;

// --- Passwords, profile and logins ---

test('new passwords need 8 characters and at most 72 bytes', async () => {
  const { validatePassword } = require('../src/utils/accountRules');
  const accepted = ['a'.repeat(8), 'a'.repeat(72), 'ក'.repeat(24), ' spaces kept '];
  const refused = ['a'.repeat(7), 'a'.repeat(73), 'ក'.repeat(25), '', 12345678, null, undefined];
  for (const value of accepted) assert.deepEqual(validatePassword(value), { password: value });
  for (const value of refused) assert.equal(validatePassword(value).field, 'password', String(value));

  const short = await request('POST', '/register', { body: { email: 'short@example.com', password: 'a'.repeat(7), fullName: 'A' } });
  assert.equal(short.status, 400);
  assert.equal(short.body.field, 'password');
  const fine = await request('POST', '/register', { body: { email: 'fine@example.com', password: 'a'.repeat(8), fullName: 'A' } });
  assert.equal(fine.status, 201);
});

test('an existing short password can still log in', async () => {
  assert.equal((await account('x')).login.status, 200);
});

test('changing the password ends other logins', async () => {
  const person = await account();
  const other = (await request('POST', '/login', { body: { email: person.email, password: PASSWORD } })).body.token;
  const changed = await request('PUT', '/password', { token: person.token, body: { currentPassword: PASSWORD, password: 'new-password' } });
  assert.equal(changed.status, 200);
  assert.deepEqual([await me(person.token), await me(other), await me(changed.body.token)], [401, 401, 200]);
  assert.equal((await request('POST', '/login', { body: { email: person.email, password: PASSWORD } })).status, 401);
  assert.equal((await request('POST', '/login', { body: { email: person.email, password: 'new-password' } })).status, 200);
  assert.ok(store.auditEvent.some((event) => event.entityId === person.id && event.action === 'PASSWORD_CHANGED'));
});

test('a token without a version works until the password changes', async () => {
  const person = await account();
  const old = jwt.sign({ sub: person.id, email: person.email, isSeller: false }, process.env.JWT_SECRET);
  assert.equal(await me(old), 200);
  await request('PUT', '/password', { token: old, body: { currentPassword: PASSWORD, password: 'new-password' } });
  assert.equal(await me(old), 401);
});

test('a deleted account\'s login stops working, but a database failure is not a logout', async (t) => {
  const person = await account();
  const findUnique = t.mock.method(db.user, 'findUnique', async () => { throw new Error('database down'); });
  assert.equal(await me(person.token), 500);
  findUnique.mock.restore();
  store.user.splice(store.user.findIndex((user) => user.id === person.id), 1);
  assert.equal(await me(person.token), 401);
});

test('a wrong current password or a weak new one changes nothing', async () => {
  const person = await account();
  const before = clone(rowOf(person.id));
  const change = (body) => request('PUT', '/password', { token: person.token, body });
  for (const currentPassword of ['wrong', undefined, 5]) {
    const res = await change({ currentPassword, password: 'new-password' });
    assert.deepEqual([res.status, res.body.field], [400, 'currentPassword']);
  }
  const weak = await change({ currentPassword: PASSWORD, password: 'short' });
  assert.deepEqual([weak.status, weak.body.field], [400, 'password']);
  assert.deepEqual(rowOf(person.id), before);
});

test('of two password changes at once, only one wins', async () => {
  const person = await account();
  const change = (password) => request('PUT', '/password', { token: person.token, body: { currentPassword: PASSWORD, password } });
  const results = await Promise.all([change('new-password-1'), change('new-password-2')]);
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
  assert.equal(rowOf(person.id).tokenVersion, 1);
});

test('editing a profile changes only name and phone', async () => {
  const person = await account();
  const before = clone(rowOf(person.id));
  const edit = (body) => request('PUT', '/me', { token: person.token, body });
  const saved = await edit({ fullName: ' Sok Dara ', phone: ' 012 345 678 ', email: 'x@example.com', isSeller: true, tokenVersion: 9, id: 'x' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.user.fullName, 'Sok Dara');
  assert.deepEqual(rowOf(person.id), { ...before, fullName: 'Sok Dara', phone: '012 345 678' });
  await edit({ fullName: 'Sok Dara' });
  assert.equal(rowOf(person.id).phone, '012 345 678'); // not sent: kept
  await edit({ fullName: 'Sok Dara', phone: ' ' });
  assert.equal(rowOf(person.id).phone, null);
  for (const [body, field] of [
    [{ fullName: ' ' }, 'fullName'], [{ phone: '012345678' }, 'fullName'], [{ fullName: 'x'.repeat(101) }, 'fullName'], [{ fullName: { a: 1 } }, 'fullName'],
    [{ fullName: 'A', phone: 'abc' }, 'phone'], [{ fullName: 'A', phone: 12345678 }, 'phone'],
  ]) {
    const res = await edit(body);
    assert.deepEqual([res.status, res.body.field], [400, field], JSON.stringify(body));
  }
  assert.equal(rowOf(person.id).fullName, 'Sok Dara');
});

test('no reply contains the password hash or login version', async () => {
  const person = await account();
  const replies = [
    await request('POST', '/register', { body: { email: 'reply@example.com', password: 'new-password', fullName: 'A' } }),
    person.login,
    await request('GET', '/me', { token: person.token }),
    await request('PUT', '/me', { token: person.token, body: { fullName: 'B' } }),
    await request('PUT', '/password', { token: person.token, body: { currentPassword: PASSWORD, password: 'new-password' } }),
  ];
  for (const reply of replies) {
    assert.ok(reply.status < 300);
    assert.doesNotMatch(reply.text, /passwordHash|tokenVersion/);
  }
});
