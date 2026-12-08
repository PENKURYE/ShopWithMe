const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Run the real app with a stand-in for Prisma. Each test file is its own process, so this affects no other tests.
process.env.JWT_SECRET = 'test-only-secret';
const db = {};
const prismaPath = require.resolve('../src/config/prisma.js');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
const app = require('../src/app');
const { signToken } = require('../src/utils/auth');

const token = signToken({ id: 'seller-1', email: 'seller@example.com', isSeller: true });
const seller = { tokenVersion: 0, isSeller: true, sellerProfile: { userId: 'seller-1' } };
let server;
let origin;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach((t) => t.mock.method(console, 'error', () => {}));

async function request(method, url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(origin + url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: isForm ? body : body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('a missing upload is a plain 404 without server paths', async () => {
  const res = await request('GET', '/uploads/missing.png');
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: 'Route not found' });
});

test('a file system failure is a 500 without server paths', async (t) => {
  db.user = { findUnique: async () => seller };
  t.mock.method(fs.promises, 'mkdir', async () => {});
  t.mock.method(fs.promises, 'writeFile', async () => {
    throw Object.assign(new Error("ENOSPC: no space left on device, open '/srv/app/uploads/x.gif'"), { code: 'ENOSPC', syscall: 'open' });
  });
  const form = new FormData();
  form.append('images', new Blob(['GIF89a'], { type: 'image/gif' }), 'x.gif');
  const res = await request('POST', '/api/sellers/images', form);
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: 'Internal server error' });
});

test('the public product list always returns between 1 and 50 products', async () => {
  let args;
  db.product = { findMany: async (input) => { args = input; return []; }, count: async () => 1000 };
  for (const [query, take, skip] of [
    ['', 20, 0],
    ['?page=3&pageSize=10', 10, 20],
    ['?pageSize=1000', 50, 0],
    ['?pageSize=-1000', 1, 0],
    ['?page=-2&pageSize=abc', 20, 0],
  ]) {
    const res = await request('GET', `/api/products${query}`);
    assert.equal(res.status, 200);
    assert.deepEqual([args.take, args.skip], [take, skip], query);
  }
});

test('registration rejects a name or phone that is not text before touching the database', async () => {
  let calls = 0;
  db.user = { findUnique: async () => { calls += 1; return null; }, create: async ({ data }) => { calls += 1; return data; } };
  const valid = { email: 'a@example.com', password: 'Passw0rd!23', fullName: 'A' };
  for (const bad of [{ fullName: { a: 1 } }, { fullName: ['A'] }, { phone: { a: 1 } }, { phone: 123 }]) {
    const res = await request('POST', '/api/auth/register', { ...valid, ...bad });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  assert.equal(calls, 0);
});

test('adding, listing or assigning staff never asks the database for their name', async () => {
  const selects = [];
  const record = (result) => async (args) => { selects.push(args); return result; };
  db.user = {
    findUnique: async (args) => {
      if (args.where.email) { selects.push(args); return { id: 'staff-1', email: 'staff@example.com' }; }
      return seller;
    },
  };
  db.sellerStaffMembership = { upsert: record({}), findMany: record([]) };
  db.supportTicket = { findMany: record([]), groupBy: async () => [] };
  assert.equal((await request('POST', '/api/support/seller/staff', { email: 'staff@example.com' })).status, 201);
  assert.equal((await request('GET', '/api/support/seller/staff')).status, 200);
  assert.equal((await request('GET', '/api/support/seller')).status, 200);

  db.supportTicket.findUnique = async (args) => {
    if (args.include) selects.push(args);
    return { id: 'ticket-1', sellerId: 'seller-1', buyerId: 'buyer-1' };
  };
  db.supportTicket.update = async () => ({});
  db.supportTicketRead = { upsert: async () => ({}) };
  db.$transaction = (work) => work(db);
  assert.equal((await request('GET', '/api/support/tickets/ticket-1')).status, 200);

  const staffSelects = selects.flatMap((args) => [
    args.where?.email && args.select, args.include?.staff?.select, args.include?.assignedTo?.select,
  ]).filter(Boolean);
  assert.equal(staffSelects.length, 3); // email lookup, add, list
  for (const select of staffSelects) assert.equal(select.fullName, undefined);
});
