const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validateShippingAddress } = require('../src/utils/addressValidation');

// Load a src module with Prisma replaced (same approach as current-findings.test.js).
function load(t, targetFile, db) {
  const prismaPath = require.resolve(path.resolve(__dirname, '../src/config/prisma.js'));
  const target = require.resolve(path.resolve(__dirname, '../src', targetFile));
  const saved = [prismaPath, target].map((file) => [file, require.cache[file]]);
  require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
  delete require.cache[target];
  t.after(() => saved.forEach(([file, original]) => {
    delete require.cache[file];
    if (original) require.cache[file] = original;
  }));
  return require(target);
}

// Runs a handler; thrown { status } errors become responses, as in app.js.
async function call(handler, req) {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
  try {
    await handler({ params: {}, body: {}, ...req }, res);
  } catch (error) {
    if (!error.status) throw error;
    res.status(error.status).json({ error: error.message });
  }
  return res;
}

// In-memory stand-in for the Prisma calls the order code makes. A failed transaction is rolled back.
function fakeDb(seed = {}) {
  const store = { address: [], order: [], orderItem: [], product: [], cartItem: [], notification: [], auditEvent: [], ...seed };
  const queries = [];
  let seq = 0;
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (key === 'order') return matches(store.order.find((order) => order.id === row.orderId), value);
    if (value === null || typeof value !== 'object') return row[key] === value;
    if ('in' in value) return value.in.includes(row[key]);
    if ('not' in value) return row[key] !== value.not;
    if ('gte' in value) return row[key] >= value.gte;
    throw new Error(`fakeDb: unsupported filter on ${key}`);
  });
  const join = (name, row) => {
    if (name === 'orderItem') return { ...row, product: store.product.find((p) => p.id === row.productId), order: store.order.find((o) => o.id === row.orderId) };
    if (name === 'cartItem') return { ...row, product: store.product.find((p) => p.id === row.productId) };
    return { ...row };
  };
  const write = (row, data) => Object.entries(data).forEach(([key, value]) => {
    row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment
      : value && typeof value === 'object' && 'decrement' in value ? row[key] - value.decrement : value;
  });
  const table = (name) => ({
    findMany: async (args = {}) => { queries.push({ name, args }); return store[name].filter((row) => matches(row, args.where)).map((row) => join(name, row)); },
    findFirst: async ({ where }) => { const row = store[name].find((r) => matches(r, where)); return row ? join(name, row) : null; },
    create: async ({ data }) => { const row = { id: `${name}-${++seq}`, ...data }; store[name].push(row); return { ...row }; },
    update: async ({ where, data }) => { const row = store[name].find((r) => matches(r, where)); write(row, data); return { ...row }; },
    updateMany: async ({ where, data }) => { const rows = store[name].filter((r) => matches(r, where)); rows.forEach((row) => write(row, data)); return { count: rows.length }; },
    deleteMany: async ({ where }) => { store[name] = store[name].filter((row) => !matches(row, where)); },
  });
  const db = { store, queries, transactions: 0 };
  for (const name of Object.keys(store)) db[name] = table(name);
  db.order.create = async ({ data: { items, ...data } }) => {
    const order = { id: `order-${++seq}`, createdAt: new Date(), ...data };
    store.order.push(order);
    const created = items.create.map((item) => ({ id: `item-${++seq}`, orderId: order.id, ...item }));
    store.orderItem.push(...created);
    return { ...order, items: created };
  };
  db.$queryRaw = async () => [];
  db.$transaction = async (callback) => {
    db.transactions += 1;
    const before = structuredClone(store);
    try {
      return await callback(db);
    } catch (error) {
      Object.assign(store, before);
      throw error;
    }
  };
  return db;
}

const product = (id, sellerId, extra = {}) => ({
  id, sellerId, title: id, price: '10.00', status: 'PUBLISHED', isActive: true, trackInventory: true, stock: 10, warrantyPolicy: null, ...extra,
});
const buyer = { user: { id: 'buyer-1' } };

// --- Delivery details ---

test('address validation requires a valid phone', () => {
  const base = { line1: '1 Main St', city: 'Town', country: 'KH', zip: '12000' };
  assert.equal(validateShippingAddress(base).field, 'phone');
  assert.equal(validateShippingAddress({ ...base, phone: 'abc' }).field, 'phone');
  assert.equal(validateShippingAddress({ ...base, phone: ' 012 345 678 ' }).address.phone, '012 345 678');
});

function checkoutDb(phone) {
  return fakeDb({
    address: [{ id: 'address-1', userId: 'buyer-1', archivedAt: null, phone }],
    product: [product('Shirt', 'seller-a'), product('Hat', 'seller-a'), product('Mug', 'seller-b')],
    cartItem: [['Shirt', 1], ['Hat', 2], ['Mug', 1]].map(([productId, quantity]) => ({ id: productId, userId: 'buyer-1', productId, quantity })),
  });
}

test('checkout asks for a phone when the saved address has none', async (t) => {
  const db = checkoutDb(null);
  const { checkout } = load(t, 'controllers/orderController.js', db);
  for (const phone of [undefined, '', 'abc']) {
    const res = await call(checkout, { ...buyer, body: { addressId: 'address-1', phone } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.field, 'phone');
  }
  assert.equal(db.transactions, 0);
});

test('checkout fills in only a missing phone', async (t) => {
  for (const [saved, expected] of [[null, '099 888 777'], ['012 345 678', '012 345 678']]) {
    const db = checkoutDb(saved);
    const { checkout } = load(t, 'controllers/orderController.js', db);
    const res = await call(checkout, { ...buyer, body: { addressId: 'address-1', phone: ' 099 888 777 ' } });
    assert.equal(res.statusCode, 201);
    assert.equal(db.store.address[0].phone, expected);
  }
});

test('checkout alerts each seller once', async (t) => {
  const db = checkoutDb('012 345 678');
  const { checkout } = load(t, 'controllers/orderController.js', db);
  const res = await call(checkout, { ...buyer, body: { addressId: 'address-1' } });
  assert.deepEqual(
    db.store.notification.map(({ recipientId, type, resourceType, resourceId, body }) => ({ recipientId, type, resourceType, resourceId, body })),
    [['seller-a', 'Shirt × 1, Hat × 2'], ['seller-b', 'Mug × 1']].map(([recipientId, body]) => ({
      recipientId, type: 'NEW_ORDER', resourceType: 'sale', resourceId: res.body.order.id, body,
    })),
  );
});

test('sales include the delivery address without its label', async (t) => {
  const db = fakeDb();
  const { mySales } = load(t, 'controllers/orderController.js', db);
  await call(mySales, { user: { id: 'seller-a' } });
  const [{ args }] = db.queries;
  assert.deepEqual(args.where, { sellerId: 'seller-a' });
  assert.deepEqual(args.include.order.include.address, {
    select: { line1: true, line2: true, city: true, state: true, country: true, zip: true, phone: true },
  });
});
