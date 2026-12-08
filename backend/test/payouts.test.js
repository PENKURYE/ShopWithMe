const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { fakeDb, setEnv, serve, idle } = require('./helpers');

const PRIVATE = path.resolve(__dirname, '../private-uploads');
const PASSWORD = 'right-password';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('first')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('second')]);
const person = (id, isSeller) => ({ id, email: `${id}@example.com`, fullName: id, isSeller, isAdmin: false, tokenVersion: 0, passwordHash });

// --- Payout details ---

async function shop(t) {
  const db = fakeDb({
    user: [person('seller-a', true), person('seller-b', true), person('buyer-1', false)],
    sellerProfile: [{ userId: 'seller-a' }, { userId: 'seller-b' }],
  });
  const request = await serve(t, db);
  const emails = [];
  setEnv(t, { SMTP_URL: 'smtp://mail.invalid', MAIL_FROM: 'ShopWithMe <no-reply@example.com>' });
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (message) => { emails.push(message); } }));
  const before = new Set(fs.existsSync(PRIVATE) ? fs.readdirSync(PRIVATE) : []);
  const files = () => (fs.existsSync(PRIVATE) ? fs.readdirSync(PRIVATE) : []).filter((name) => !before.has(name));
  t.after(() => files().forEach((name) => fs.unlinkSync(path.join(PRIVATE, name))));
  const [a, b, buyer] = db.store.user;
  const url = '/api/sellers/payout-details';
  return {
    db, request, emails, files, a, b, buyer, url,
    get details() { return db.store.payoutDetails[0]; },
    save: (values = {}, picture, type = 'image/png', user = a) => {
      const form = new FormData();
      const all = { method: 'KHQR', accountName: 'SOK DARA', currentPassword: PASSWORD, ...values };
      for (const [name, value] of Object.entries(all)) if (value !== undefined) form.append(name, value);
      if (picture) form.append('khqr', new Blob([picture], { type }), 'my qr.png');
      return request(user, 'PUT', url, form);
    },
  };
}

test('a seller saves a KHQR picture, sees it, and is told', async (t) => {
  const s = await shop(t);
  assert.deepEqual((await s.request(s.a, 'GET', s.url)).body, { details: null });
  assert.equal((await s.request(s.a, 'GET', `${s.url}/khqr`)).status, 404);

  const saved = await s.save({ accountName: '  SOK DARA ' }, PNG);
  assert.equal(saved.status, 200);
  const { updatedAt, ...shown } = saved.body.details;
  assert.deepEqual(shown, { method: 'KHQR', accountName: 'SOK DARA', bankName: null, accountNumber: null, hasKhqr: true });
  assert.deepEqual((await s.request(s.a, 'GET', s.url)).body.details.hasKhqr, true);
  assert.match(s.details.khqrKey, /^[0-9a-f-]{36}\.png$/);

  const picture = await s.request(s.a, 'GET', `${s.url}/khqr`);
  assert.equal(picture.status, 200);
  assert.ok(picture.bytes.equals(PNG));
  assert.equal(picture.headers.get('content-type'), 'image/png');
  assert.equal(picture.headers.get('x-content-type-options'), 'nosniff');
  assert.match(picture.headers.get('cache-control'), /no-store/);

  await idle();
  assert.deepEqual(s.db.store.notification.map((n) => [n.recipientId, n.type]), [['seller-a', 'PAYOUT_DETAILS_CHANGED']]);
  assert.deepEqual(s.emails.map((m) => m.to.address), ['seller-a@example.com']);
  assert.doesNotMatch(s.emails[0].text, /SOK DARA/);
  assert.equal(s.db.store.auditEvent.length, 1);
});

test('without email, the change is still saved and the alert is in the app', async (t) => {
  const s = await shop(t);
  setEnv(t, { SMTP_URL: undefined });
  assert.equal((await s.save({}, PNG)).status, 200);
  await idle();
  assert.deepEqual([s.emails.length, s.db.store.notification.length], [0, 1]);
});

test('a wrong password changes nothing and is limited like changing a password', async (t) => {
  const s = await shop(t);
  for (const currentPassword of ['wrong', '', undefined]) {
    const res = await s.save({ currentPassword }, PNG);
    assert.deepEqual([res.status, res.body.field], [400, 'currentPassword']);
  }
  // Guesses on either route count together.
  for (let i = 0; i < 7; i += 1) assert.equal((await s.request(s.a, 'PUT', '/api/auth/password', { currentPassword: 'wrong', password: 'new-password' })).status, 400);
  assert.equal((await s.save({}, PNG)).status, 429);
  assert.deepEqual([s.details, s.files().length, s.db.store.notification.length], [undefined, 0, 0]);
  assert.equal((await s.save({}, PNG, 'image/png', s.b)).status, 200, 'another seller is not limited');
});

test('a KHQR needs a picture the first time only, and a new one replaces the old file', async (t) => {
  const s = await shop(t);
  const missing = await s.save();
  assert.deepEqual([missing.status, missing.body.field], [400, 'khqr']);
  assert.equal((await s.save({}, PNG)).status, 200);
  const first = s.details.khqrKey;
  assert.equal((await s.save({ accountName: 'NEW NAME' })).status, 200);
  assert.deepEqual([s.details.khqrKey, s.details.accountName], [first, 'NEW NAME']);

  assert.equal((await s.save({}, JPG, 'image/jpeg')).status, 200);
  assert.deepEqual(s.files(), [s.details.khqrKey]);
  assert.notEqual(s.details.khqrKey, first);
  assert.ok((await s.request(s.a, 'GET', `${s.url}/khqr`)).bytes.equals(JPG));
});

test('when saving fails, the old picture stays and the new one is removed', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  const first = s.details.khqrKey;
  t.mock.method(s.db.payoutDetails, 'upsert', async () => { throw new Error('database down'); });
  assert.equal((await s.save({}, JPG, 'image/jpeg')).status, 500);
  assert.deepEqual([s.files(), s.details.khqrKey], [[first], first]);
});

test('two pictures at once leave one file', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  const codes = await Promise.all([s.save({}, PNG), s.save({}, JPG, 'image/jpeg')]);
  assert.deepEqual(codes.map((res) => res.status), [200, 200]);
  assert.deepEqual(s.files(), [s.details.khqrKey]);
});

test('only a real JPEG, PNG or WebP picture of at most 5 MB is accepted', async (t) => {
  const s = await shop(t);
  for (const [bytes, type, status] of [
    [Buffer.from('<svg onload=alert(1)>'), 'image/png', 400],
    [PNG, 'image/jpeg', 400],
    [Buffer.from('GIF89a'), 'image/gif', 400],
    [Buffer.from('%PDF-'), 'application/pdf', 400],
    [Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png', 413],
  ]) assert.equal((await s.save({}, bytes, type)).status, status, type);
  assert.deepEqual([s.details, s.files().length], [undefined, 0]);
});

test('every method needs an account name, and the bank method both bank fields', async (t) => {
  const s = await shop(t);
  const bank = { method: 'BANK', bankName: ' ABA ', accountNumber: ' 000 123 456 ' };
  for (const [values, field] of [
    [{ method: 'CASH' }, 'method'],
    [{ ...bank, accountName: ' ' }, 'accountName'],
    [{ ...bank, accountName: 'x'.repeat(101) }, 'accountName'],
    [{ ...bank, bankName: '' }, 'bankName'],
    [{ ...bank, accountNumber: undefined }, 'accountNumber'],
    [{ ...bank, accountNumber: '1'.repeat(51) }, 'accountNumber'],
  ]) {
    const res = await s.save(values);
    assert.deepEqual([res.status, res.body.field], [400, field]);
  }
  assert.equal((await s.save(bank)).status, 200);
  assert.deepEqual([s.details.method, s.details.bankName, s.details.accountNumber], ['BANK', 'ABA', '000 123 456']);
});

test('nobody else gets the details or the picture', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  assert.deepEqual((await s.request(s.b, 'GET', s.url)).body, { details: null });
  assert.equal((await s.request(s.b, 'GET', `${s.url}/khqr`)).status, 404);
  for (const url of [s.url, `${s.url}/khqr`]) {
    assert.equal((await s.request(s.buyer, 'GET', url)).status, 403);
    assert.equal((await s.request(null, 'GET', url)).status, 401);
  }
  assert.equal((await s.save({}, PNG, 'image/png', s.buyer)).status, 403);
  for (const folder of ['uploads', 'private-uploads']) {
    assert.equal((await s.request(null, 'GET', `/${folder}/${s.details.khqrKey}`)).status, 404);
  }
});
