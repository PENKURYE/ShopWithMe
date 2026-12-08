const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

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
let address = 1; // each test connects from its own 127.0.0.x, so limits counted by connection don't mix
let sent; // emails given to nodemailer in this test
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
});
test.after(() => server.close());
test.beforeEach((t) => {
  address += 1;
  sent = [];
  Object.assign(process.env, { SMTP_URL: 'smtp://mail.invalid', MAIL_FROM: 'ShopWithMe <no-reply@example.com>', NODE_ENV: 'test' });
  t.mock.method(console, 'error', () => {});
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (message) => { sent.push(message); } }));
});
async function until(condition) {
  for (let i = 0; i < 200 && !condition(); i += 1) await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.ok(condition(), `waited too long for ${condition}`);
}

function request(method, url, { token, body, from = address } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: server.address().port, localAddress: `127.0.0.${from}`, method, path: `/api/auth${url}`, agent: false,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text), text }));
    });
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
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

// --- Forgotten password ---

const forgot = (email) => request('POST', '/forgot-password', { body: { email } });
const reset = (email, code, password = 'new-password') => request('POST', '/reset-password', { body: { email, code, password } });
const resetRow = (id) => store.passwordReset.find((row) => row.userId === id);
const codeMails = () => sent.filter((mail) => mail.subject === 'Your ShopWithMe code');
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);
const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
const BAD_CODE = { error: 'That code is wrong or has expired.', field: 'code' };
// Asks for a code and returns it from the email. Moves the last send back so the one-minute wait is over.
async function codeFor({ id, email }) {
  const before = codeMails().length;
  if (resetRow(id)) resetRow(id).lastSentAt = minutesAgo(2);
  assert.equal((await forgot(email)).status, 200);
  await until(() => codeMails().length > before);
  return codeMails().at(-1).text.match(/\b\d{6}\b/)[0];
}

test('a known and an unknown email get the same reply', async () => {
  const person = await account();
  const known = await forgot(` ${person.email.toUpperCase()} `);
  const unknown = await forgot('nobody@example.com');
  const nonsense = await forgot({ a: 1 });
  assert.deepEqual([known.status, unknown.status, nonsense.status], [200, 200, 200]);
  assert.equal(known.text, unknown.text);
  assert.equal(known.text, nonsense.text);
  assert.deepEqual(known.body, { message: 'If this email has an account, we sent a code.' });
  await until(() => sent.length === 1);
  // An object, because nodemailer splits a plain string at commas.
  assert.deepEqual(sent[0].to, { name: '', address: person.email });
  assert.doesNotMatch(sent[0].subject, /\d/);
  assert.equal(store.passwordReset.filter((row) => row.codeHash && sent[0].text.includes(row.codeHash)).length, 0);
});

test('the reply does not wait for the email, and a failed email is logged without the code', async (t) => {
  const person = await account();
  let failSend;
  let text;
  nodemailer.createTransport.mock.mockImplementation(() => ({
    sendMail: (message) => { text = message.text; return new Promise((resolve, reject) => { failSend = reject; }); },
  }));
  assert.equal((await forgot(person.email)).status, 200);
  await until(() => failSend);
  failSend(new Error('mail server down'));
  await until(() => console.error.mock.callCount() > 0);
  const logged = console.error.mock.calls.flatMap((call) => call.arguments).join(' ');
  assert.match(logged, /mail server down/);
  assert.ok(!logged.includes(text.match(/\b\d{6}\b/)[0]));
  assert.equal(await me(person.token), 200);
});

test('the right code works once', async () => {
  const person = await account();
  const code = await codeFor(person);
  const done = await reset(` ${person.email.toUpperCase()}`, ` ${code} `);
  assert.equal(done.status, 200);
  assert.equal(done.body.user.id, person.id);
  assert.doesNotMatch(done.text, /passwordHash|tokenVersion/);
  assert.deepEqual([await me(person.token), await me(done.body.token)], [401, 200]);
  assert.equal((await request('POST', '/login', { body: { email: person.email, password: 'new-password' } })).status, 200);
  assert.deepEqual((await reset(person.email, code, 'third-password')).body, BAD_CODE);
});

test('the right code sent twice at once works once', async () => {
  const person = await account();
  const code = await codeFor(person);
  const results = await Promise.all([reset(person.email, code, 'new-password-1'), reset(person.email, code, 'new-password-2')]);
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 400]);
  assert.equal(rowOf(person.id).tokenVersion, 1);
});

test('wrong, malformed, expired, replaced, unused and unknown-account codes give the same error', async () => {
  const person = await account();
  const other = await account();
  const first = await codeFor(person);
  let code = await codeFor(person);
  while (code === first) code = await codeFor(person);
  for (const [email, value] of [
    [person.email, wrong(code) === first ? wrong(first) : wrong(code)], [person.email, first], [person.email, '12345'], [person.email, undefined], [person.email, Number(code)],
    [other.email, code], ['nobody@example.com', code], [undefined, code],
  ]) {
    const res = await reset(email, value);
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, BAD_CODE);
  }
  resetRow(person.id).expiresAt = minutesAgo(0.01);
  assert.deepEqual((await reset(person.email, code)).body, BAD_CODE);
  assert.equal(rowOf(person.id).tokenVersion, 0);
});

test('a code lasts 15 minutes and five tries, and the sixth fails even with the right code', async () => {
  const person = await account();
  const code = await codeFor(person);
  assert.ok(Math.abs(resetRow(person.id).expiresAt - Date.now() - 15 * 60_000) < 5000);
  await Promise.all(Array.from({ length: 5 }, () => reset(person.email, wrong(code))));
  assert.deepEqual((await reset(person.email, code)).body, BAD_CODE);
  const next = await codeFor(person); // a new code gets new tries
  for (let i = 0; i < 4; i += 1) await reset(person.email, wrong(next));
  assert.equal((await reset(person.email, next)).status, 200);
});

test('a guess counted on an old code is never compared with a newer one', async (t) => {
  const { hashCode, checkCode } = require('../src/utils/passwordReset');
  const fresh = { codeHash: hashCode('racer', '222222'), attempts: 0 };
  const row = await db.passwordReset.create({ data: { userId: 'racer', codeHash: hashCode('racer', '111111'), expiresAt: new Date(Date.now() + 60000) } });
  const count = db.passwordReset.updateMany;
  t.mock.method(db.passwordReset, 'updateMany', async (args) => {
    const result = await count(args);
    await db.passwordReset.update({ where: { userId: row.userId }, data: fresh }); // a new code arrives right after counting
    return result;
  });
  assert.equal(await checkCode(db, 'racer', '222222'), null);
});

test('codes can be sent once a minute and 10 times a day', async () => {
  const person = await account();
  await codeFor(person);
  const { codeHash } = resetRow(person.id);
  const ignored = async () => {
    const mails = sent.length;
    assert.equal((await forgot(person.email)).status, 200);
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    assert.equal(sent.length, mails);
  };
  await ignored();
  assert.equal(resetRow(person.id).codeHash, codeHash); // the code already sent still works
  for (let i = 0; i < 9; i += 1) await codeFor(person);
  resetRow(person.id).lastSentAt = minutesAgo(2);
  await ignored();
  resetRow(person.id).dayStartedAt = minutesAgo(24 * 60 + 1);
  await codeFor(person);
  assert.equal(resetRow(person.id).sentToday, 1);
});

test('a weak new password doesn\'t use up a try', async () => {
  const person = await account();
  const code = await codeFor(person);
  const weak = await reset(person.email, code, 'short');
  assert.deepEqual([weak.status, weak.body.field], [400, 'password']);
  assert.equal(resetRow(person.id).attempts, 0);
  assert.equal((await reset(person.email, code)).status, 200);
});

test('a password change cancels a code that was already sent', async () => {
  const person = await account();
  const code = await codeFor(person);
  await request('PUT', '/password', { token: person.token, body: { currentPassword: PASSWORD, password: 'new-password' } });
  assert.deepEqual((await reset(person.email, code, 'third-password')).body, BAD_CODE);
});

test('emails are printed only when that is switched on and the server is not live', async (t) => {
  const person = await account();
  const log = t.mock.method(console, 'log', () => {});
  const printed = () => log.mock.calls.some((call) => /\b\d{6}\b/.test(call.arguments.join(' ')));
  for (const env of [{ SMTP_URL: '' }, { SMTP_URL: 'print', NODE_ENV: 'production' }, { SMTP_URL: 'smtp://mail.invalid', MAIL_FROM: '' }]) {
    Object.assign(process.env, { MAIL_FROM: 'a@example.com', NODE_ENV: 'test' }, env);
    const res = await forgot(person.email);
    assert.equal(res.status, 503, JSON.stringify(env));
  }
  await new Promise((resolve) => { setTimeout(resolve, 30); });
  assert.equal(resetRow(person.id), undefined);
  assert.equal(printed(), false);
  Object.assign(process.env, { SMTP_URL: 'print', NODE_ENV: 'test' });
  assert.equal((await forgot(person.email)).status, 200);
  await until(printed);
  assert.equal(sent.length, 0);
});

test('a change and a reset each send a "password was changed" email, and work without email', async () => {
  const changedMails = () => sent.filter((mail) => mail.subject === 'Your ShopWithMe password was changed').length;
  const person = await account();
  await reset(person.email, await codeFor(person), 'password-two');
  await until(() => changedMails() === 1);
  const { token } = (await request('POST', '/login', { body: { email: person.email, password: 'password-two' } })).body;
  const changed = await request('PUT', '/password', { token, body: { currentPassword: 'password-two', password: 'password-three' } });
  await until(() => changedMails() === 2);
  process.env.SMTP_URL = '';
  const quiet = await request('PUT', '/password', { token: changed.body.token, body: { currentPassword: 'password-three', password: 'password-four' } });
  assert.equal(quiet.status, 200);
  assert.equal(changedMails(), 2);
});

// --- Limits ---

const TOO_MANY = { error: 'Too many tries. Please wait and try again later.' };
const login = (email, password, from) => request('POST', '/login', { body: { email, password }, from });
const repeat = async (times, send) => { const codes = []; for (let i = 0; i < times; i += 1) codes.push((await send(i)).status); return codes; };
const statuses = (status, times) => Array(times).fill(status);

test('the eleventh wrong password is stopped, however the email is typed, only for that account and connection', async () => {
  const person = await account();
  const other = await account();
  const spellings = [person.email, person.email.toUpperCase(), ` ${person.email} `];
  assert.deepEqual(await repeat(10, (i) => login(spellings[i % 3], 'wrong')), statuses(401, 10));
  const stopped = await login(person.email, PASSWORD);
  assert.equal(stopped.status, 429);
  assert.deepEqual(stopped.body, TOO_MANY);
  assert.equal((await login(other.email, PASSWORD)).status, 200);
  assert.equal((await login(person.email, PASSWORD, 250)).status, 200);
});

test('correct logins don\'t count', async () => {
  const person = await account();
  assert.deepEqual(await repeat(15, () => login(person.email, PASSWORD)), statuses(200, 15));
});

test('of 20 wrong passwords at once, at most 10 are compared', async (t) => {
  const person = await account();
  const compare = t.mock.method(bcrypt, 'compare');
  const results = await Promise.all(Array.from({ length: 20 }, () => login(person.email, 'wrong')));
  assert.equal(results.filter((res) => res.status === 429).length, 10);
  assert.equal(compare.mock.callCount(), 10);
});

test('one connection gets 100 wrong passwords across accounts', async (t) => {
  t.mock.method(bcrypt, 'compare', async () => false); // the real one takes seconds for 100
  const codes = await repeat(101, (i) => login(`nobody-${i}@example.com`, 'wrong'));
  assert.deepEqual([codes.indexOf(429), codes.at(-1)], [100, 429]);
});

test('the other routes stop at their limits', async () => {
  const person = await account();
  const change = () => request('PUT', '/password', { token: person.token, body: { currentPassword: 'wrong', password: 'new-password' } });
  assert.deepEqual(await repeat(11, change), [...statuses(400, 10), 429]);
  assert.deepEqual(await repeat(31, () => forgot('nobody@example.com')), [...statuses(200, 30), 429]);
  assert.deepEqual(await repeat(31, () => reset('nobody@example.com', '123456')), [...statuses(400, 30), 429]);
  const register = (i) => request('POST', '/register', { body: { email: `many-${i}@example.com`, password: 'short', fullName: 'A' } });
  assert.deepEqual(await repeat(21, register), [...statuses(400, 20), 429]);
});
