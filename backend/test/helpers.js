// Shared by the tests that run src code against an in-memory stand-in for Prisma.
const assert = require('node:assert/strict');
const path = require('node:path');

const source = path.resolve(__dirname, '../src') + path.sep;
const prismaPath = path.join(source, 'config', 'prisma.js');

// Loads a src module, and everything it uses, with Prisma replaced by `db`.
function load(t, targetFile, db) {
  const ours = () => Object.keys(require.cache).filter((file) => file.startsWith(source));
  const saved = ours().map((file) => [file, require.cache[file]]);
  ours().forEach((file) => delete require.cache[file]);
  require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
  t.after(() => {
    ours().forEach((file) => delete require.cache[file]);
    saved.forEach(([file, original]) => { require.cache[file] = original; });
  });
  return require(path.join(source, targetFile));
}

// Runs a handler; thrown { status } errors become responses, as in app.js.
async function call(handler, req) {
  const res = {
    statusCode: 200,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    set(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    type() { return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
  try {
    await handler({ params: {}, body: {}, protocol: 'http', get: () => 'api.test', ...req }, res);
  } catch (error) {
    if (!error.status) throw error;
    res.status(error.status).json({ error: error.message });
  }
  return res;
}

// [table, column here] for one related row, [table, column there, 'many'] for several, [table, column there, 'one'] for
// one that points here.
const RELATIONS = {
  user: { sellerProfile: ['sellerProfile', 'userId', 'one'], payoutDetails: ['payoutDetails', 'sellerId', 'one'] },
  order: { items: ['orderItem', 'orderId', 'many'], payments: ['payment', 'orderId', 'many'], address: ['address', 'addressId'], buyer: ['user', 'buyerId'] },
  orderItem: { order: ['order', 'orderId'], product: ['product', 'productId'], seller: ['user', 'sellerId'], refundTransactions: ['refundTransaction', 'orderItemId', 'many'], payoutItems: ['payoutItem', 'orderItemId', 'many'] },
  cartItem: { product: ['product', 'productId'] },
  warrantyEntitlement: { orderItem: ['orderItem', 'orderItemId'], product: ['product', 'productId'] },
  payment: { order: ['order', 'orderId'], refunds: ['refundTransaction', 'paymentId', 'many'] },
  refundTransaction: { payment: ['payment', 'paymentId'], orderItem: ['orderItem', 'orderItemId'], refundRequest: ['refundRequest', 'refundRequestId'] },
  refundRequest: { orderItem: ['orderItem', 'orderItemId'], transactions: ['refundTransaction', 'refundRequestId', 'many'] },
  review: { author: ['user', 'authorId'], product: ['product', 'productId'] },
};
const DEFAULTS = {
  order: { status: 'PENDING', payBy: null, paidAt: null },
  orderItem: { status: 'PENDING', refundReservedQuantity: 0, refundReservedAmountMinor: 0, commissionBps: 0, deliveredAt: null },
  refundRequest: { status: 'SUBMITTED', requestedResolution: 'REFUND', approvedAmountMinor: null, rejectionReason: null, returnTrackingNumber: null, approvedAt: null, refundedAt: null },
  payment: { status: 'OPEN', currency: 'USD', openedAt: null, checkedAt: null, paidAt: null, approvalCode: null },
  refundTransaction: { status: 'PENDING', sentAt: null, confirmedAt: null, failureReason: null, refundRequestId: null, orderItemId: null },
};
// 'a+b' is one key over both columns.
const UNIQUE = { payment: ['code', 'tranId'], refundTransaction: ['idempotencyKey'], review: ['productId+authorId'] };

// In-memory stand-in for the Prisma calls the order and payment code makes. Related rows are attached only when asked
// for, as in Prisma. Transactions run one after another, and a failed one is rolled back.
function fakeDb(seed = {}) {
  const store = {
    user: [], address: [], order: [], orderItem: [], product: [], cartItem: [], notification: [], auditEvent: [], review: [],
    payment: [], refundTransaction: [], refundRequest: [], warrantyEntitlement: [], sellerProfile: [], payoutDetails: [], payout: [], payoutItem: [], ...seed,
  };
  for (const [name, rows] of Object.entries(store)) store[name] = rows.map((row) => ({ ...DEFAULTS[name], ...row }));
  const queries = [];
  let seq = 0;
  const related = (name, row, key) => {
    const [other, column, many] = RELATIONS[name][key];
    if (many === 'one') return store[other].find((r) => r[column] === row.id) || null;
    return many ? store[other].filter((r) => r[column] === row.id) : store[other].find((r) => r.id === row[column]) || null;
  };
  const compare = {
    in: (a, b) => b.includes(a),
    not: (a, b) => (b && typeof b === 'object' && !(b instanceof Date) ? !test(a, b) : a !== b),
    equals: (a, b) => a === b,
    gte: (a, b) => a !== null && a >= b,
    gt: (a, b) => a !== null && a > b,
    lte: (a, b) => a !== null && a <= b,
    lt: (a, b) => a !== null && a < b,
  };
  const test = (value, filter) => Object.entries(filter).every(([op, wanted]) => {
    if (!compare[op]) throw new Error(`fakeDb: unsupported filter ${op}`);
    return compare[op](value, wanted);
  });
  const matches = (name, row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (value === undefined) return true;
    if (key === 'OR') return value.some((part) => matches(name, row, part));
    // A compound unique key, such as productId_authorId: { productId, authorId }.
    if (key.includes('_') && value && typeof value === 'object' && Object.keys(value).every((part) => key.split('_').includes(part))) return matches(name, row, value);
    if (key === 'AND') return [value].flat().every((part) => matches(name, row, part));
    if (RELATIONS[name]?.[key]) {
      const [other, , many] = RELATIONS[name][key];
      const found = related(name, row, key);
      if (many !== 'many') return Boolean(found) && matches(other, found, value);
      return Object.entries(value).every(([op, part]) => {
        const some = found.some((r) => matches(other, r, part));
        if (op === 'some') return some;
        if (op === 'none') return !some;
        throw new Error(`fakeDb: unsupported filter ${key}.${op}`);
      });
    }
    const current = row[key] ?? null;
    if (value instanceof Date) return current !== null && +current === +value;
    return value === null || typeof value !== 'object' ? current === value : test(current, value);
  });
  const attach = (name, row, args = {}) => {
    const result = args.select ? Object.fromEntries(Object.keys(args.select).filter((key) => args.select[key] && key in row).map((key) => [key, row[key]])) : { ...row };
    for (const [key, wanted] of Object.entries({ ...args.include, ...args.select })) {
      if (!wanted) continue;
      if (name === 'orderItem' && key === 'refundRequests') {
        result.refundRequests = (row.refundRequests || []).filter((refund) => matches('', refund, wanted.where));
      } else if (RELATIONS[name]?.[key]) {
        const [other, , many] = RELATIONS[name][key];
        const found = related(name, row, key);
        const nested = wanted === true ? {} : wanted;
        result[key] = many === 'many'
          ? found.filter((r) => matches(other, r, nested.where)).map((r) => attach(other, r, nested))
          : found && attach(other, found, nested);
      }
    }
    return result;
  };
  const write = (row, data) => Object.entries(data).forEach(([key, value]) => {
    if (value === undefined) return;
    row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment
      : value && typeof value === 'object' && 'decrement' in value ? row[key] - value.decrement : value;
  });
  const insert = (name, data) => {
    for (const key of UNIQUE[name] || []) {
      if (store[name].some((row) => key.split('+').every((part) => row[part] === data[part]))) throw Object.assign(new Error(`Unique: ${key}`), { code: 'P2002' });
    }
    const row = { id: `${name}-${++seq}`, createdAt: new Date(), ...DEFAULTS[name], ...data };
    store[name].push(row);
    return row;
  };
  const one = (name) => async ({ where, ...args }) => {
    const row = store[name].find((r) => matches(name, r, where));
    return row ? attach(name, row, args) : null;
  };
  const table = (name) => ({
    findMany: async (args = {}) => {
      queries.push({ name, args });
      let rows = store[name].filter((row) => matches(name, row, args.where));
      // Only reviews sort and page here; other callers' tests rely on store order.
      if (name === 'review' && args.orderBy) {
        const [[column, direction]] = Object.entries(args.orderBy);
        rows = [...rows].sort((a, b) => (a[column] - b[column]) * (direction === 'desc' ? -1 : 1));
      }
      if (name === 'review') rows = rows.slice(args.skip || 0, args.take === undefined ? undefined : (args.skip || 0) + args.take);
      return rows.map((row) => attach(name, row, args));
    },
    groupBy: async ({ by: [column], where }) => {
      const counts = new Map();
      store[name].filter((row) => matches(name, row, where)).forEach((row) => counts.set(row[column], (counts.get(row[column]) || 0) + 1));
      return [...counts].map(([value, count]) => ({ [column]: value, _count: count }));
    },
    findFirst: one(name),
    findUnique: one(name),
    count: async ({ where } = {}) => store[name].filter((row) => matches(name, row, where)).length,
    create: async ({ data, ...args }) => attach(name, insert(name, data), args),
    createMany: async ({ data }) => { data.forEach((row) => insert(name, row)); },
    update: async ({ where, data, ...args }) => {
      const row = store[name].find((r) => matches(name, r, where));
      write(row, data);
      return attach(name, row, args);
    },
    updateMany: async ({ where, data }) => {
      const rows = store[name].filter((r) => matches(name, r, where));
      rows.forEach((row) => write(row, data));
      return { count: rows.length };
    },
    upsert: async ({ where, create, update }) => {
      const row = store[name].find((r) => matches(name, r, where));
      if (!row) return { ...insert(name, create) };
      write(row, update);
      return { ...row };
    },
    deleteMany: async ({ where }) => { store[name] = store[name].filter((row) => !matches(name, row, where)); },
  });
  const db = { store, queries, transactions: 0 };
  for (const name of Object.keys(store)) db[name] = table(name);
  db.order.create = async ({ data: { items, ...data } }) => {
    const order = insert('order', data);
    return { ...order, items: items.create.map((item) => ({ ...insert('orderItem', { orderId: order.id, ...item }) })) };
  };
  db.$queryRaw = async () => [];
  let last = Promise.resolve();
  db.$transaction = (callback) => {
    const run = last.then(async () => {
      db.transactions += 1;
      const before = structuredClone(store);
      try {
        return await callback(db);
      } catch (error) {
        Object.assign(store, before);
        throw error;
      }
    });
    last = run.catch(() => {});
    return run;
  };
  return db;
}

const product = (id, sellerId, extra = {}) => ({
  id, sellerId, title: id, price: '10.00', status: 'PUBLISHED', isActive: true, trackInventory: true, stock: 10, warrantyPolicy: null, ...extra,
});

function setEnv(t, values) {
  for (const [key, value] of Object.entries(values)) {
    const before = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
}

// --- A shop with a full cart ---

const buyer = { user: { id: 'buyer-1' } };
const MINUTE = 60_000;
const pay = { addressId: 'address-1', method: 'KHQR', client: 'web' };

function shop(t, seed = {}) {
  setEnv(t, { PAYMENTS: 'test', NODE_ENV: undefined, COMMISSION_PERCENT: '5', CLIENT_URL: 'http://shop.test', API_PUBLIC_URL: undefined });
  const db = fakeDb({
    user: [{ id: 'buyer-1' }, { id: 'buyer-2' }],
    address: [{ id: 'address-1', userId: 'buyer-1', archivedAt: null, phone: '012 345 678' }],
    product: [product('Shirt', 'seller-a', { price: '19.99' }), product('Hat', 'seller-a', { price: '0.10' }), product('Mug', 'seller-b', { price: '0.20' })],
    cartItem: [['Shirt', 3], ['Hat', 1], ['Mug', 1]].map(([productId, quantity]) => ({ id: productId, userId: 'buyer-1', productId, quantity })),
    ...seed,
  });
  const orders = load(t, 'controllers/orderController.js', db);
  const api = {
    db, orders,
    payments: require('../src/payments/payments'),
    pages: require('../src/controllers/paymentController'),
    work: require('../src/payments/timer').runPaymentWork,
    company: require('../src/payments/testProvider'),
    checkout: (body = {}) => call(orders.checkout, { ...buyer, body: { ...pay, ...body } }),
    stock: (id) => db.store.product.find((p) => p.id === id).stock,
    alerts: (recipientId) => db.store.notification.filter((n) => n.recipientId === recipientId),
    // Opens the payment page, as the buyer's browser does.
    open: (payment) => call(api.pages.paymentPage, { params: { code: payment.code } }),
    by: (user, name, body = {}) => call(api.pages[name], { user, params: { id: db.store.order.at(-1).id }, body }),
  };
  t.mock.method(console, 'error', () => {});
  return api;
}
// Like Object.assign, but getters stay getters: a rolled back transaction replaces the rows.
const extend = (target, more) => Object.defineProperties(target, Object.getOwnPropertyDescriptors(more));

async function ordered(t, seed) {
  const s = shop(t, seed);
  assert.equal((await s.checkout()).statusCode, 201);
  return extend(s, { get order() { return s.db.store.order[0]; }, get payment() { return s.db.store.payment[0]; } });
}
// Waits for work that a reply didn't wait for.
const idle = async () => { for (let i = 0; i < 100; i += 1) await new Promise(setImmediate); };

// Runs the whole app on `db`. request(user, method, url, body, headers) logs in as that user, or as nobody.
async function serve(t, db) {
  setEnv(t, { JWT_SECRET: 'test-secret' });
  const app = load(t, 'app.js', db);
  const { signToken } = require('../src/utils/auth');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
  t.after(() => server.close());
  t.mock.method(console, 'error', () => {});
  return async (user, method, url, body, headers) => {
    const raw = body instanceof FormData || body instanceof Blob;
    const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: {
        Connection: 'close',
        ...(user && { Authorization: `Bearer ${signToken(user)}` }),
        ...(body && !raw && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body && (raw ? body : JSON.stringify(body)),
    });
    const bytes = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, bytes, body: /json/.test(res.headers.get('content-type')) ? JSON.parse(bytes) : null };
  };
}

module.exports = { load, call, fakeDb, product, setEnv, buyer, MINUTE, shop, ordered, extend, idle, serve };
