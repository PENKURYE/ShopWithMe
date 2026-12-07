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
  const join = (name, row, include) => {
    if (name === 'orderItem') return { ...row, refundRequests: (row.refundRequests || []).filter((refund) => matches(refund, include?.refundRequests?.where)), product: store.product.find((p) => p.id === row.productId), order: store.order.find((o) => o.id === row.orderId) };
    if (name === 'cartItem') return { ...row, product: store.product.find((p) => p.id === row.productId) };
    return { ...row };
  };
  const write = (row, data) => Object.entries(data).forEach(([key, value]) => {
    row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment
      : value && typeof value === 'object' && 'decrement' in value ? row[key] - value.decrement : value;
  });
  const table = (name) => ({
    findMany: async (args = {}) => { queries.push({ name, args }); return store[name].filter((row) => matches(row, args.where)).map((row) => join(name, row, args.include)); },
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

// --- Order status, tracking and cancelling ---

const STATUSES = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
// Written out here on purpose: this is the approved rule table, not a copy of whatever the code says.
const APPROVED = {
  seller: ['PENDING>PAID', 'PENDING>SHIPPED', 'PENDING>CANCELLED', 'PAID>SHIPPED', 'PAID>CANCELLED', 'SHIPPED>DELIVERED', 'SHIPPED>CANCELLED'],
  buyer: ['PENDING>CANCELLED'],
};
const sellerA = { user: { id: 'seller-a' } };

// items: [id, sellerId, status, extra]
function orderDb(...items) {
  return fakeDb({
    order: [{ id: 'order-1', buyerId: 'buyer-1', status: 'PENDING' }],
    product: items.map(([id, sellerId, , extra]) => product(`p-${id}`, sellerId, { title: id, trackInventory: extra?.trackInventory ?? true })),
    orderItem: items.map(([id, sellerId, status, extra]) => ({
      id, sellerId, status, orderId: 'order-1', productId: `p-${id}`, quantity: 2, refundReservedQuantity: extra?.reserved ?? 0, courier: null, trackingNumber: null,
      refundRequests: (extra?.refunds || []).map((refundStatus) => ({ status: refundStatus })),
    })),
  });
}
const statuses = (db) => Object.fromEntries(db.store.orderItem.map((item) => [item.id, item.status]));
const stockOf = (db, id) => db.store.product.find((p) => p.id === `p-${id}`).stock;
const controller = (t, db) => load(t, 'controllers/orderController.js', db);

test('only the approved status changes are allowed', async (t) => {
  const { changeItemStatus } = require('../src/utils/orderStatus');
  for (const actor of ['seller', 'buyer']) {
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        const db = orderDb(['Shirt', 'seller-a', from]);
        const before = structuredClone(db.store);
        const change = db.$transaction((tx) => changeItemStatus(tx, { orderId: 'order-1', where: {}, actor, actorId: 'someone', status: to }));
        if (APPROVED[actor].includes(`${from}>${to}`)) {
          await change;
          assert.equal(statuses(db).Shirt, to);
          assert.equal(db.store.order[0].status, to);
          assert.equal(db.store.auditEvent.length, 1);
        } else {
          await assert.rejects(change, { status: 409 }, `${actor} ${from}>${to}`);
          assert.deepEqual(db.store, before);
        }
      }
    }
  }
});

test('shipping changes only the caller\'s ready items', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING'], ['Hat', 'seller-a', 'PAID'], ['Sock', 'seller-a', 'CANCELLED'], ['Mug', 'seller-b', 'PENDING']);
  const res = await call(controller(t, db).updateOrderStatus, {
    ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED', courier: ' J&T ', trackingNumber: '880' },
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(statuses(db), { Shirt: 'SHIPPED', Hat: 'SHIPPED', Sock: 'CANCELLED', Mug: 'PENDING' });
  assert.deepEqual(db.store.orderItem.map((i) => [i.courier, i.trackingNumber]), [['J&T', '880'], ['J&T', '880'], [null, null], [null, null]]);
  assert.equal(db.store.order[0].status, 'PENDING');
  assert.equal(db.store.notification.length, 1);
  const [alert] = db.store.notification;
  assert.deepEqual([alert.recipientId, alert.type, alert.resourceType, alert.resourceId], ['buyer-1', 'ORDER_SHIPPED', 'order', 'order-1']);
  assert.equal(alert.body, 'Shirt, Hat. Courier: J&T. Tracking: 880.');
});

test('a seller with no items in the order gets 404', async (t) => {
  const db = orderDb(['Mug', 'seller-b', 'SHIPPED']);
  const orders = controller(t, db);
  const req = { ...sellerA, params: { id: 'order-1' } };
  assert.equal((await call(orders.updateOrderStatus, { ...req, body: { status: 'DELIVERED' } })).statusCode, 404);
  assert.equal((await call(orders.updateTracking, { ...req, body: { courier: 'X' } })).statusCode, 404);
  assert.equal((await call(orders.updateSaleStatus, { ...sellerA, params: { id: 'Mug' }, body: { status: 'CANCELLED' } })).statusCode, 404);
  assert.deepEqual(statuses(db), { Mug: 'SHIPPED' });
});

test('cancelling returns stock once', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING'], ['Ebook', 'seller-a', 'PENDING', { trackInventory: false }]);
  const { updateSaleStatus } = controller(t, db);
  const cancel = (id) => call(updateSaleStatus, { ...sellerA, params: { id }, body: { status: 'CANCELLED' } });
  assert.equal((await cancel('Shirt')).body.item.status, 'CANCELLED');
  assert.equal((await cancel('Shirt')).statusCode, 409);
  assert.equal(stockOf(db, 'Shirt'), 12);
  assert.equal((await cancel('Ebook')).statusCode, 200);
  assert.equal(stockOf(db, 'Ebook'), 10);
  assert.deepEqual(db.store.notification.map((n) => [n.recipientId, n.type]), [['buyer-1', 'ORDER_ITEM_CANCELLED'], ['buyer-1', 'ORDER_ITEM_CANCELLED']]);
});

test('a lost race changes nothing', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING']);
  db.orderItem.updateMany = async () => ({ count: 0 });
  const res = await call(controller(t, db).updateSaleStatus, { ...sellerA, params: { id: 'Shirt' }, body: { status: 'CANCELLED' } });
  assert.equal(res.statusCode, 409);
  assert.equal(stockOf(db, 'Shirt'), 10);
  assert.equal(db.store.auditEvent.length + db.store.notification.length, 0);
});

test('an item with a refund request cannot be cancelled', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING', { reserved: 1 }]);
  const orders = controller(t, db);
  for (const res of [
    await call(orders.updateSaleStatus, { ...sellerA, params: { id: 'Shirt' }, body: { status: 'CANCELLED' } }),
    await call(orders.cancelOrderItem, { ...buyer, params: { id: 'Shirt' } }),
  ]) {
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, 'This item has a refund request. Resolve the refund first.');
  }
  assert.equal(stockOf(db, 'Shirt'), 10);
});

// Each item is 2 pieces.
const heldItems = [
  ['Asked', 'seller-a', 'PENDING', { reserved: 1, refunds: ['SUBMITTED'] }],
  ['Reviewing', 'seller-a', 'PAID', { reserved: 1, refunds: ['APPROVED', 'UNDER_REVIEW'] }],
  ['FullyRefunded', 'seller-a', 'PENDING', { reserved: 2, refunds: ['APPROVED'] }],
];

test('shipping skips items whose refund is undecided or covers all of them', async (t) => {
  const db = orderDb(
    ...heldItems,
    ['PartlyRefunded', 'seller-a', 'PENDING', { reserved: 1, refunds: ['APPROVED'] }],
    ['Rejected', 'seller-a', 'PENDING', { refunds: ['REJECTED'] }],
    ['Plain', 'seller-a', 'PENDING'],
  );
  const orders = controller(t, db);
  const held = (await call(orders.mySales, sellerA)).body.items.filter((item) => item.shippingHeld).map((item) => item.id);
  assert.deepEqual(held, ['Asked', 'Reviewing', 'FullyRefunded']);

  const res = await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED', courier: 'J&T' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(statuses(db), {
    Asked: 'PENDING', Reviewing: 'PAID', FullyRefunded: 'PENDING', PartlyRefunded: 'SHIPPED', Rejected: 'SHIPPED', Plain: 'SHIPPED',
  });
  assert.equal(db.store.notification[0].body, 'PartlyRefunded, Rejected, Plain. Courier: J&T.');
});

test('shipping only held items is refused with the reason, but they can still be marked paid', async (t) => {
  const db = orderDb(...heldItems);
  const orders = controller(t, db);
  for (const res of [
    await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED' } }),
    await call(orders.updateSaleStatus, { ...sellerA, params: { id: 'Asked' }, body: { status: 'SHIPPED' } }),
  ]) {
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, 'This item has a refund request. Resolve the refund first.');
  }
  assert.equal((await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'PAID' } })).statusCode, 200);
});

test('a refund requested while the seller ships stops the shipment', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING']);
  const { findMany } = db.orderItem;
  db.orderItem.findMany = async (args) => {
    const rows = await findMany(args);
    db.store.orderItem[0].refundReservedQuantity = 1; // arrives after the items were read
    return rows;
  };
  const res = await call(controller(t, db).updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED' } });
  assert.equal(res.statusCode, 409);
  assert.equal(statuses(db).Shirt, 'PENDING');
});

test('a buyer can cancel only their own pending item', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING'], ['Hat', 'seller-a', 'PAID']);
  const { cancelOrderItem } = controller(t, db);
  assert.equal((await call(cancelOrderItem, { user: { id: 'buyer-2' }, params: { id: 'Shirt' } })).statusCode, 404);
  assert.equal((await call(cancelOrderItem, { ...buyer, params: { id: 'Hat' } })).statusCode, 409);
  assert.deepEqual(statuses(db), { Shirt: 'PENDING', Hat: 'PAID' });
  assert.equal((await call(cancelOrderItem, { ...buyer, params: { id: 'Shirt' } })).statusCode, 200);
  assert.deepEqual(statuses(db), { Shirt: 'CANCELLED', Hat: 'PAID' });
  assert.deepEqual(db.store.notification.map((n) => [n.recipientId, n.type, n.resourceType]), [['seller-a', 'SALE_ITEM_CANCELLED', 'sale']]);
});

test('tracking can be corrected only while shipped', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'SHIPPED'], ['Hat', 'seller-a', 'DELIVERED'], ['Mug', 'seller-b', 'SHIPPED']);
  const { updateTracking } = controller(t, db);
  const send = () => call(updateTracking, { ...sellerA, params: { id: 'order-1' }, body: { courier: '', trackingNumber: ' 881 ' } });
  assert.equal((await send()).statusCode, 200);
  assert.deepEqual(db.store.orderItem.map((i) => i.trackingNumber), ['881', null, null]);
  assert.equal(db.store.notification.length, 0);
  db.store.orderItem[0].status = 'DELIVERED';
  assert.equal((await send()).statusCode, 409);
});

test('shipment text is trimmed and limited', () => {
  const { parseShipment } = require('../src/utils/orderStatus');
  assert.deepEqual(parseShipment({ courier: ' J&T ', trackingNumber: '  ' }), { data: { courier: 'J&T', trackingNumber: null } });
  assert.deepEqual(parseShipment({}), { data: { courier: null, trackingNumber: null } });
  assert.equal(parseShipment({ courier: 'x'.repeat(80), trackingNumber: 'x'.repeat(120) }).error, undefined);
  assert.equal(parseShipment({ courier: 'x'.repeat(81) }).field, 'courier');
  assert.equal(parseShipment({ trackingNumber: 'x'.repeat(121) }).field, 'trackingNumber');
  assert.equal(parseShipment({ courier: 5 }).field, 'courier');
});

test('the order route does not accept CANCELLED or PENDING', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PENDING']);
  const { updateOrderStatus } = controller(t, db);
  for (const status of ['CANCELLED', 'PENDING', 'UNKNOWN', undefined]) {
    assert.equal((await call(updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status } })).statusCode, 400);
  }
  const long = await call(updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED', courier: 'x'.repeat(81) } });
  assert.equal(long.body.field, 'courier');
  assert.equal(db.transactions, 0);
});

test('cancelled items cannot be refunded or claimed under warranty', async (t) => {
  // Refund: the item is cancelled between the first check and the reservation.
  let reservation;
  const refunds = load(t, 'controllers/refundController.js', {
    orderItem: { findFirst: async () => ({ id: 'Shirt', sellerId: 'seller-a', status: 'PENDING', quantity: 1, unitPrice: '10.00', order: { status: 'PENDING' }, product: { title: 'Shirt' } }) },
    user: { findUnique: async () => ({ id: 'seller-a' }) },
    $transaction: async (callback) => callback({ orderItem: { updateMany: async ({ where }) => { reservation = where; return { count: 0 }; } } }),
  });
  const refund = await call(refunds.requestRefund, {
    ...buyer, body: { orderItemId: 'Shirt', quantity: 1, reason: 'OTHER', description: 'x', requestedResolution: 'REFUND', requestedAmount: '10.00' },
  });
  assert.equal(refund.statusCode, 409);
  assert.deepEqual(reservation.status, { not: 'CANCELLED' });

  let listWhere;
  const warranties = load(t, 'controllers/warrantyController.js', {
    warrantyEntitlement: {
      findFirst: async () => ({ id: 'w1', expiresAt: new Date(Date.now() + 1e6), product: { title: 'Shirt' }, orderItem: { status: 'CANCELLED' } }),
      findMany: async ({ where }) => { listWhere = where; return []; },
    },
    warrantyClaim: { findFirst: async () => { throw new Error('must stop before looking for claims'); } },
  });
  assert.equal((await call(warranties.submitClaim, { ...buyer, params: { entitlementId: 'w1' }, body: { problem: 'x' } })).statusCode, 409);
  await call(warranties.listMyWarranties, buyer);
  assert.deepEqual(listWhere, { buyerId: 'buyer-1', orderItem: { status: { not: 'CANCELLED' } } });
});
