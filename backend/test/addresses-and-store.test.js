process.env.PAYMENTS = 'test'; // checkout needs a payment company
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Load a src module with some of its src dependencies replaced (same approach as current-findings.test.js).
function loadWithMocks(targetFile, mocks) {
  const saved = new Map();
  for (const [file, exports] of Object.entries(mocks)) {
    const resolved = require.resolve(path.resolve(__dirname, '../src', file));
    saved.set(resolved, require.cache[resolved]);
    require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  }
  const target = require.resolve(path.resolve(__dirname, '../src', targetFile));
  saved.set(target, require.cache[target]);
  delete require.cache[target];
  const moduleExports = require(target);
  return {
    module: moduleExports,
    restore() {
      for (const [file, original] of saved) {
        delete require.cache[file];
        if (original) require.cache[file] = original;
      }
    },
  };
}

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

// Small in-memory stand-in for the Prisma calls these controllers make.
function fakeDb() {
  const store = { address: [], order: [], user: [], sellerProfile: [] };
  let seq = 0;
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => row[key] === value);
  const pick = (row, select) => (select ? Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])) : { ...row });
  const table = (name, defaults = () => ({})) => ({
    findFirst: async ({ where, orderBy } = {}) => {
      let rows = store[name].filter((row) => matches(row, where));
      if (orderBy) rows = rows.sort((a, b) => (b.createdAt - a.createdAt) || (b.id < a.id ? -1 : 1));
      return rows[0] ? { ...rows[0] } : null;
    },
    findUnique: async ({ where, select }) => {
      const row = store[name].find((r) => matches(r, where));
      return row ? pick(row, select) : null;
    },
    findMany: async ({ where, select } = {}) => store[name].filter((row) => matches(row, where)).map((row) => pick(row, select)),
    count: async ({ where } = {}) => store[name].filter((row) => matches(row, where)).length,
    create: async ({ data, select }) => {
      if (name === 'sellerProfile' && store.sellerProfile.some((p) => p.userId === data.userId)) {
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      }
      const row = { id: `${name}-${++seq}`, ...defaults(), ...data, createdAt: new Date(clock += 1000) };
      store[name].push(row);
      return pick(row, select);
    },
    update: async ({ where, data, select }) => {
      const row = store[name].find((r) => matches(r, where));
      if (!row) throw new Error(`${name} not found`);
      Object.assign(row, data);
      return pick(row, select);
    },
    updateMany: async ({ where, data }) => {
      const rows = store[name].filter((row) => matches(row, where));
      rows.forEach((row) => Object.assign(row, data));
      return { count: rows.length };
    },
    delete: async () => { throw new Error(`${name}.delete must never be called`); },
  });
  const db = {
    store,
    address: table('address', () => ({ isDefault: false, archivedAt: null, label: 'Home', line2: null, state: null })),
    order: {
      ...table('order'),
      // Orders join their address row, including archived ones (as Prisma `include: { address: true }` does).
      findMany: async ({ where }) => store.order.filter((o) => matches(o, where))
        .map((o) => ({ ...o, items: [], address: store.address.find((a) => a.id === o.addressId) })),
    },
    user: table('user'),
    sellerProfile: table('sellerProfile'),
    auditEvent: { findMany: async () => [] }, // order history; tested in order-delivery.test.js
  };
  db.$transaction = async (callback) => callback(db);
  return db;
}

const homeAddress = (line1 = '1 Main St') => ({ label: 'Home', line1, city: 'Phnom Penh', country: 'Cambodia', zip: '12000', phone: '012 345 678' });

function loadAddressControllers(db) {
  const addresses = loadWithMocks('controllers/addressController.js', { 'config/prisma.js': db });
  const orders = loadWithMocks('controllers/orderController.js', { 'config/prisma.js': db });
  return {
    addresses: addresses.module,
    orders: orders.module,
    restore() { addresses.restore(); orders.restore(); },
  };
}

async function call(handler, req) {
  const res = response();
  await handler({ params: {}, body: {}, ...req }, res);
  return res;
}
const asBuyer = (id, extra = {}) => ({ user: { id, email: `${id}@example.com` }, ...extra });

test('buyer A cannot update, set default on, or archive buyer B\'s address (404, never 403)', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const created = await call(c.addresses.createAddress, asBuyer('buyer-b', { body: homeAddress() }));
  const id = created.body.address.id;

  for (const [handler, body] of [[c.addresses.updateAddress, homeAddress('hijacked')], [c.addresses.setDefaultAddress], [c.addresses.archiveAddress]]) {
    const res = await call(handler, asBuyer('buyer-a', { params: { id }, body }));
    assert.equal(res.statusCode, 404);
  }
  const row = db.store.address.find((a) => a.id === id);
  assert.equal(row.line1, '1 Main St');
  assert.equal(row.archivedAt, null);
});

test('the first address becomes default and setting a new default clears the old one', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const first = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('1 First St') }));
  const second = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('2 Second St') }));
  assert.equal(first.statusCode, 201);
  assert.equal(first.body.address.isDefault, true);
  assert.equal(second.body.address.isDefault, false);

  const res = await call(c.addresses.setDefaultAddress, asBuyer('buyer-a', { params: { id: second.body.address.id } }));
  assert.equal(res.statusCode, 200);
  const defaults = db.store.address.filter((a) => a.userId === 'buyer-a' && a.isDefault).map((a) => a.id);
  assert.deepEqual(defaults, [second.body.address.id]);
});

test('archiving hides the address from the list and checkout rejects it like a missing address', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const keep = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('1 Keep St') }));
  const gone = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('2 Gone St') }));
  const archived = await call(c.addresses.archiveAddress, asBuyer('buyer-a', { params: { id: gone.body.address.id } }));
  assert.equal(archived.statusCode, 204);
  assert.ok(db.store.address.find((a) => a.id === gone.body.address.id).archivedAt instanceof Date);

  const list = await call(c.orders.myAddresses, asBuyer('buyer-a'));
  assert.deepEqual(list.body.addresses.map((a) => a.id), [keep.body.address.id]);

  const archivedCheckout = await call(c.orders.checkout, asBuyer('buyer-a', { body: { method: 'KHQR', addressId: gone.body.address.id } }));
  const missingCheckout = await call(c.orders.checkout, asBuyer('buyer-a', { body: { method: 'KHQR', addressId: 'no-such-address' } }));
  assert.equal(archivedCheckout.statusCode, 404);
  assert.deepEqual(archivedCheckout.body, missingCheckout.body);
});

test('archiving the default promotes the most recently created remaining address', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const first = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('1 First St') }));
  await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('2 Second St') }));
  const newest = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('3 Newest St') }));

  await call(c.addresses.archiveAddress, asBuyer('buyer-a', { params: { id: first.body.address.id } }));
  const active = db.store.address.filter((a) => a.userId === 'buyer-a' && a.archivedAt === null);
  assert.deepEqual(active.filter((a) => a.isDefault).map((a) => a.id), [newest.body.address.id]);
  assert.equal(db.store.address.find((a) => a.id === first.body.address.id).isDefault, false);
});

test('an order placed before archiving or editing still shows its original address', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const address = (await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('1 Original St') }))).body.address;
  db.store.order.push({ id: 'order-1', buyerId: 'buyer-a', addressId: address.id });

  // Editing an address that an order uses saves a new row instead of rewriting the order's address.
  const edited = await call(c.addresses.updateAddress, asBuyer('buyer-a', { params: { id: address.id }, body: homeAddress('9 New St') }));
  assert.equal(edited.statusCode, 200);
  assert.notEqual(edited.body.address.id, address.id);
  assert.equal(edited.body.address.isDefault, true);
  await call(c.addresses.archiveAddress, asBuyer('buyer-a', { params: { id: edited.body.address.id } }));

  const orders = await call(c.orders.myOrders, asBuyer('buyer-a'));
  assert.equal(orders.body.orders[0].address.line1, '1 Original St');
  assert.equal(db.store.address.length, 2, 'nothing was hard-deleted');
});

test('an address no order uses is edited in place', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  const address = (await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress() }))).body.address;
  const res = await call(c.addresses.updateAddress, asBuyer('buyer-a', { params: { id: address.id }, body: homeAddress(' 5 Trimmed St ') }));
  assert.equal(res.body.address.id, address.id);
  assert.equal(res.body.address.line1, '5 Trimmed St');
  const bad = await call(c.addresses.updateAddress, asBuyer('buyer-a', { params: { id: address.id }, body: { ...homeAddress(), zip: '' } }));
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.body.field, 'zip');
});

test('the 21st active address is rejected with 400, archived ones do not count', async (t) => {
  const db = fakeDb();
  const c = loadAddressControllers(db);
  t.after(c.restore);
  for (let i = 0; i < 20; i += 1) {
    const res = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress(`${i} Limit St`) }));
    assert.equal(res.statusCode, 201);
  }
  const over = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('21 Limit St') }));
  assert.equal(over.statusCode, 400);
  assert.equal(db.store.address.length, 20);

  await call(c.addresses.archiveAddress, asBuyer('buyer-a', { params: { id: db.store.address[0].id } }));
  const again = await call(c.addresses.createAddress, asBuyer('buyer-a', { body: homeAddress('21 Limit St') }));
  assert.equal(again.statusCode, 201);
});

// ---------- become seller ----------
function loadSellerController(db) {
  const loaded = loadWithMocks('controllers/sellerController.js', {
    'config/prisma.js': db,
    'utils/auth.js': { signToken: (user) => `token:${user.id}:${user.isSeller}` },
  });
  return loaded;
}
const fullStore = {
  storeName: 'Corner Shop', addressLine1: '1 Market St', city: 'Phnom Penh', country: 'Cambodia',
};
function sellerDb() {
  const db = fakeDb();
  db.store.user.push({ id: 'buyer-1', email: 'buyer@example.com', isSeller: false });
  db.store.user.push({ id: 'victim', email: 'victim@example.com', isSeller: false });
  return db;
}

test('become seller names the missing required store field', async (t) => {
  const db = sellerDb();
  const loaded = loadSellerController(db);
  t.after(loaded.restore);
  for (const field of ['addressLine1', 'city', 'country']) {
    const res = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: { ...fullStore, [field]: '  ' } }));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.field, field);
  }
  assert.equal(db.store.sellerProfile.length, 0);
});

test('become seller rejects a bad contact email', async (t) => {
  const db = sellerDb();
  const loaded = loadSellerController(db);
  t.after(loaded.restore);
  const res = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: { ...fullStore, contactEmail: 'not-an-email' } }));
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.field, 'contactEmail');
  assert.equal(db.store.sellerProfile.length, 0);
});

test('become seller trims fields, stores blanks as null and defaults the contact email', async (t) => {
  const db = sellerDb();
  const loaded = loadSellerController(db);
  t.after(loaded.restore);
  const res = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: {
    ...fullStore, storeName: '  Corner Shop  ', description: '   ', contactEmail: '', contactPhone: ' +855 12 345 678 ', state: '', city: ' Phnom Penh ',
  } }));
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.token, 'token:buyer-1:true');
  const profile = db.store.sellerProfile[0];
  assert.equal(profile.storeName, 'Corner Shop');
  assert.equal(profile.city, 'Phnom Penh');
  assert.equal(profile.contactPhone, '+855 12 345 678');
  assert.equal(profile.description, null);
  assert.equal(profile.state, null);
  assert.equal(profile.contactEmail, 'buyer@example.com');
  assert.equal(db.store.user.find((u) => u.id === 'buyer-1').isSeller, true);
});

test('a second become-seller call returns 409 and leaves the first profile unchanged', async (t) => {
  const db = sellerDb();
  const loaded = loadSellerController(db);
  t.after(loaded.restore);
  await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: fullStore }));
  const before = { ...db.store.sellerProfile[0] };
  const again = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: { ...fullStore, storeName: 'Different Name' } }));
  assert.equal(again.statusCode, 409);
  assert.equal(db.store.sellerProfile.length, 1);
  assert.deepEqual(db.store.sellerProfile[0], before);

  // Two requests racing past the existence check hit the unique constraint and still get 409.
  db.sellerProfile.findUnique = async () => null;
  const raced = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: fullStore }));
  assert.equal(raced.statusCode, 409);
});

test('become seller ignores isSeller, userId and id in the body', async (t) => {
  const db = sellerDb();
  const loaded = loadSellerController(db);
  t.after(loaded.restore);
  const res = await call(loaded.module.becomeSeller, asBuyer('buyer-1', { body: { ...fullStore, isSeller: false, userId: 'victim', id: 'forced-id' } }));
  assert.equal(res.statusCode, 201);
  const profile = db.store.sellerProfile[0];
  assert.equal(profile.userId, 'buyer-1');
  assert.notEqual(profile.id, 'forced-id');
  assert.equal(db.store.user.find((u) => u.id === 'buyer-1').isSeller, true);
  assert.equal(db.store.user.find((u) => u.id === 'victim').isSeller, false);
});
