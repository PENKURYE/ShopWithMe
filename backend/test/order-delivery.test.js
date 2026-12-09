const test = require('node:test');
const assert = require('node:assert/strict');
const { validateShippingAddress } = require('../src/utils/addressValidation');
const { load, call, fakeDb, product } = require('./helpers');

const buyer = { user: { id: 'buyer-1' } };

// --- Delivery details ---

test('address validation requires a valid phone', () => {
  const base = { line1: '1 Main St', city: 'Town', country: 'KH', zip: '12000' };
  assert.equal(validateShippingAddress(base).field, 'phone');
  assert.equal(validateShippingAddress({ ...base, phone: 'abc' }).field, 'phone');
  assert.equal(validateShippingAddress({ ...base, phone: ' 012 345 678 ' }).address.phone, '012 345 678');
});

function checkoutDb(phone) {
  process.env.PAYMENTS = 'test'; // each test file is its own process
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
    const res = await call(checkout, { ...buyer, body: { method: 'KHQR', addressId: 'address-1', phone } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.field, 'phone');
  }
  assert.equal(db.transactions, 0);
});

test('checkout fills in only a missing phone', async (t) => {
  for (const [saved, expected] of [[null, '099 888 777'], ['012 345 678', '012 345 678']]) {
    const db = checkoutDb(saved);
    const { checkout } = load(t, 'controllers/orderController.js', db);
    const res = await call(checkout, { ...buyer, body: { method: 'KHQR', addressId: 'address-1', phone: ' 099 888 777 ' } });
    assert.equal(res.statusCode, 201);
    assert.equal(db.store.address[0].phone, expected);
  }
});

test('sales include the delivery address without its label', async (t) => {
  const db = fakeDb();
  const { mySales } = load(t, 'controllers/orderController.js', db);
  await call(mySales, { user: { id: 'seller-a' } });
  const [{ args }] = db.queries;
  assert.equal(args.where.sellerId, 'seller-a');
  assert.deepEqual(args.include.order.include.address, {
    select: { line1: true, line2: true, city: true, state: true, country: true, zip: true, phone: true },
  });
});

// --- Order status, tracking and cancelling ---

const STATUSES = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
// Written out here on purpose: this is the approved rule table, not a copy of whatever the code says.
const APPROVED = {
  // Orders from before v1.6 were never charged and keep their rules.
  old: {
    seller: ['PENDING>PAID', 'PENDING>SHIPPED', 'PENDING>CANCELLED', 'PAID>SHIPPED', 'PAID>CANCELLED', 'SHIPPED>DELIVERED', 'SHIPPED>CANCELLED'],
    buyer: ['PENDING>CANCELLED'],
  },
  new: {
    seller: ['PAID>SHIPPED', 'PAID>CANCELLED', 'SHIPPED>DELIVERED', 'SHIPPED>CANCELLED'],
    buyer: ['PAID>CANCELLED'],
  },
};
const sellerA = { user: { id: 'seller-a' } };

// items: [id, sellerId, status, extra]
function orderDb(...items) {
  return fakeDb({
    order: [{ id: 'order-1', buyerId: 'buyer-1', status: 'PENDING' }],
    product: items.map(([id, sellerId, , extra]) => product(`p-${id}`, sellerId, { title: id, trackInventory: extra?.trackInventory ?? true })),
    orderItem: items.map(([id, sellerId, status, extra]) => ({
      id, sellerId, status, orderId: 'order-1', productId: `p-${id}`, quantity: 2, unitPrice: '10.00', refundReservedQuantity: extra?.reserved ?? 0, refundReservedAmountMinor: extra?.amount ?? 0, courier: null, trackingNumber: null,
      refundRequests: (extra?.refunds || []).map((refundStatus) => ({ status: refundStatus })),
    })),
  });
}
const statuses = (db) => Object.fromEntries(db.store.orderItem.map((item) => [item.id, item.status]));
const stockOf = (db, id) => db.store.product.find((p) => p.id === `p-${id}`).stock;
const controller = (t, db) => load(t, 'controllers/orderController.js', db);

test('only the approved status changes are allowed', async (t) => {
  const { changeItemStatus } = require('../src/utils/orderStatus');
  for (const age of ['old', 'new']) {
    for (const actor of ['seller', 'buyer']) {
      for (const from of STATUSES) {
        for (const to of STATUSES) {
          const db = orderDb(['Shirt', 'seller-a', from]);
          if (age === 'new') {
            Object.assign(db.store.order[0], { payBy: new Date(), paidAt: from === 'PENDING' ? null : new Date() });
            await db.payment.create({ data: { orderId: 'order-1', status: from === 'PENDING' ? 'OPEN' : 'PAID', provider: 'test' } });
          }
          const before = structuredClone(db.store);
          const change = db.$transaction((tx) => changeItemStatus(tx, { orderId: 'order-1', where: {}, actor, actorId: 'someone', status: to }));
          if (APPROVED[age][actor].includes(`${from}>${to}`)) {
            await change;
            assert.equal(statuses(db).Shirt, to);
            assert.equal(db.store.order[0].status, to);
            assert.equal(db.store.auditEvent.length, 1);
            assert.equal(Boolean(db.store.orderItem[0].deliveredAt), to === 'DELIVERED');
            assert.equal(db.store.refundTransaction.length, age === 'new' && to === 'CANCELLED' ? 1 : 0);
          } else {
            await assert.rejects(change, { status: 409 }, `${age} ${actor} ${from}>${to}`);
            assert.deepEqual(db.store, before);
          }
        }
      }
    }
  }
});

// --- Orders waiting for payment ---

// One order of each kind for the same buyer and seller. Expired orders were never paid either.
function mixedDb() {
  const orders = [
    ['old', { status: 'PENDING' }], ['paid', { status: 'PAID', payBy: new Date(), paidAt: new Date() }],
    ['unpaid', { status: 'PENDING', payBy: new Date() }], ['expired', { status: 'CANCELLED', payBy: new Date() }],
  ];
  return fakeDb({
    user: [{ id: 'buyer-1', fullName: 'Dara' }],
    address: [{ id: 'address-1' }],
    sellerProfile: [{ id: 'profile', userId: 'seller-a' }],
    product: [product('Shirt', 'seller-a', { images: '[]', lowStockThreshold: 1 })],
    order: orders.map(([id, data]) => ({ id, buyerId: 'buyer-1', addressId: 'address-1', createdAt: new Date(), ...data })),
    orderItem: orders.map(([id, data]) => ({ id: `item-${id}`, orderId: id, sellerId: 'seller-a', productId: 'Shirt', quantity: 1, unitPrice: '10.00', status: data.status, refundRequests: [] })),
    warrantyEntitlement: orders.map(([id]) => ({ id: `warranty-${id}`, orderItemId: `item-${id}`, productId: 'Shirt', buyerId: 'buyer-1', sellerId: 'seller-a', expiresAt: new Date(Date.now() + 1e9) })),
  });
}

test('a seller cannot see or change an order before it is paid', async (t) => {
  const db = mixedDb();
  const orders = controller(t, db);
  assert.deepEqual((await call(orders.mySales, sellerA)).body.items.map((item) => item.orderId), ['old', 'paid']);
  const before = structuredClone(db.store);
  for (const status of ['PAID', 'SHIPPED', 'CANCELLED']) {
    if (status !== 'CANCELLED') assert.equal((await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'unpaid' }, body: { status } })).statusCode, 404);
    assert.equal((await call(orders.updateSaleStatus, { ...sellerA, params: { id: 'item-unpaid' }, body: { status } })).statusCode, 404);
  }
  assert.deepEqual(db.store, before);
  // A seller still finishes an order from before v1.6, "Mark as paid" included.
  assert.equal((await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'old' }, body: { status: 'PAID' } })).statusCode, 200);
});

test('the dashboard leaves out unpaid and expired orders', async (t) => {
  const { getDashboard } = load(t, 'controllers/sellerController.js', mixedDb());
  const { body } = await call(getDashboard, sellerA);
  assert.deepEqual([body.stats.totalOrders, body.stats.totalSales, body.bestSelling[0].unitsSold], [2, 20, 2]);
  assert.deepEqual(body.recentOrders.map((order) => order.id), ['old', 'paid']);
});

test('an unpaid order has no support ticket, refund request or warranty', async (t) => {
  const db = mixedDb();
  const before = structuredClone(db.store);
  const { createTicket } = load(t, 'controllers/supportController.js', db);
  const { requestRefund } = load(t, 'controllers/refundController.js', db);
  const warranties = load(t, 'controllers/warrantyController.js', db);
  for (const id of ['unpaid', 'expired']) {
    const ticket = await call(createTicket, { ...buyer, body: { sellerId: 'seller-a', orderId: id, subject: 'x', body: 'y' } });
    assert.equal(ticket.statusCode, 400);
    const refund = await call(requestRefund, {
      ...buyer, body: { orderItemId: `item-${id}`, quantity: 1, reason: 'OTHER', description: 'x', requestedResolution: 'REFUND', requestedAmount: '10.00' },
    });
    assert.ok([404, 409].includes(refund.statusCode));
    assert.equal((await call(warranties.submitClaim, { ...buyer, params: { entitlementId: `warranty-${id}` }, body: { problem: 'x' } })).statusCode, 409);
  }
  assert.deepEqual((await call(warranties.listMyWarranties, buyer)).body.warranties.map((w) => w.id), ['warranty-old', 'warranty-paid']);
  assert.deepEqual(db.store, before);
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

test('in a paid order, a refund of part of the price does not stop the shipment', async (t) => {
  // Each item is 2 × 10.00, and both pieces are in the request.
  const db = orderDb(
    ['Part', 'seller-a', 'PAID', { reserved: 2, amount: 500, refunds: ['APPROVED'] }],
    ['Whole', 'seller-a', 'PAID', { reserved: 2, amount: 2000, refunds: ['APPROVED'] }],
    ['Undecided', 'seller-a', 'PAID', { reserved: 2, amount: 500, refunds: ['SUBMITTED'] }],
  );
  Object.assign(db.store.order[0], { payBy: new Date(), paidAt: new Date(), status: 'PAID' });
  const orders = controller(t, db);
  assert.deepEqual((await call(orders.mySales, sellerA)).body.items.map((item) => item.shippingHeld), [false, true, true]);
  assert.equal((await call(orders.updateOrderStatus, { ...sellerA, params: { id: 'order-1' }, body: { status: 'SHIPPED' } })).statusCode, 200);
  assert.deepEqual(statuses(db), { Part: 'SHIPPED', Whole: 'PAID', Undecided: 'PAID' });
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
  assert.deepEqual(parseShipment({ courier: ' J&T ', trackingNumber: '  ' }), { data: { courier: 'J&T', trackingNumber: null, trackingUrl: null } });
  assert.deepEqual(parseShipment({}), { data: { courier: null, trackingNumber: null, trackingUrl: null } });
  assert.equal(parseShipment({ courier: 'x'.repeat(80), trackingNumber: 'x'.repeat(120) }).error, undefined);
  assert.equal(parseShipment({ courier: 'x'.repeat(81) }).field, 'courier');
  assert.equal(parseShipment({ trackingNumber: 'x'.repeat(121) }).field, 'trackingNumber');
  assert.equal(parseShipment({ courier: 5 }).field, 'courier');
});

test('a tracking link must be a plain https address', () => {
  const { parseShipment } = require('../src/utils/orderStatus');
  assert.equal(parseShipment({ trackingUrl: ' https://jtexpress.com.kh/track?no=1 ' }).data.trackingUrl, 'https://jtexpress.com.kh/track?no=1');
  assert.equal(parseShipment({ trackingUrl: '  ' }).data.trackingUrl, null);
  for (const bad of ['javascript:alert(1)', 'http://jtexpress.com.kh', 'https://aba.com.kh@evil.example/x', 'https://localhost/x', `https://a.com/${'x'.repeat(490)}`, 42,
    // Lookalike and malformed hosts: the buyer would see a host that isn't where the link goes, or no link at all.
    'https://\u0430ba.com.kh/x', 'https://aba.com.kh\u2215evil.example', 'https:/aba.com.kh', 'https://evil.com\\@aba.com.kh', 'https://.', 'https://aba.com.kh\\.evil.example', 'https://a.com/x y']) {
    assert.equal(parseShipment({ trackingUrl: bad }).field, 'trackingUrl', String(bad));
  }
});

test('shipping and correcting tracking save the link', async (t) => {
  const db = orderDb(['Shirt', 'seller-a', 'PAID']);
  const { updateSaleStatus, updateTracking } = controller(t, db);
  await call(updateSaleStatus, { ...sellerA, params: { id: 'Shirt' }, body: { status: 'SHIPPED', trackingUrl: 'https://a.com/1' } });
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/1');
  await call(updateTracking, { ...sellerA, params: { id: 'order-1' }, body: { trackingUrl: 'https://a.com/2' } });
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/2');
  const res = await call(updateTracking, { ...sellerA, params: { id: 'order-1' }, body: { trackingUrl: 'http://a.com/3' } });
  assert.equal(res.statusCode, 400);
  assert.equal(db.store.orderItem[0].trackingUrl, 'https://a.com/2');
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
  assert.equal(listWhere.buyerId, 'buyer-1');
  assert.deepEqual(listWhere.orderItem.status, { not: 'CANCELLED' });
});

// --- Order history ---

const { orderHistory } = require('../src/utils/orderHistory');

test('order history lists events oldest first and groups one change to several items', () => {
  const at = (minute, second = 0) => new Date(Date.UTC(2026, 11, 12, 9, minute, second));
  const order = { id: 'order-1', buyerId: 'buyer-1', createdAt: at(0), items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const item = (entityId, toStatus, actorId, createdAt) => ({ entityType: 'ORDER_ITEM', entityId, action: 'STATUS_CHANGED', toStatus, actorId, createdAt });
  const events = [
    item('c', 'SHIPPED', 'seller-b', at(5)),
    { entityType: 'ORDER', entityId: 'order-1', action: 'PAID', actorId: null, createdAt: at(1) },
    item('a', 'SHIPPED', 'seller-a', at(4)),
    item('b', 'SHIPPED', 'seller-a', at(4, 2)),
    item('a', 'CANCELLED', 'buyer-1', at(6)),
    item('x', 'SHIPPED', 'seller-a', at(4)), // another order's item
  ];
  assert.deepEqual(orderHistory(order, events), [
    { at: at(0), event: 'PLACED', by: 'you', itemIds: [] },
    { at: at(1), event: 'PAID', by: 'system', itemIds: [] },
    { at: at(4), event: 'SHIPPED', by: 'seller', itemIds: ['a', 'b'] },
    { at: at(5), event: 'SHIPPED', by: 'seller', itemIds: ['c'] },
    { at: at(6), event: 'CANCELLED', by: 'you', itemIds: ['a'] },
  ]);
});

test('order history of an order with no events, and of unpaid ones', () => {
  const placed = new Date(Date.UTC(2026, 11, 12, 9));
  const later = new Date(Date.UTC(2026, 11, 12, 9, 30));
  const order = { id: 'order-1', buyerId: 'buyer-1', createdAt: placed, items: [{ id: 'a' }] };
  const orderEvent = (action, actorId) => [{ entityType: 'ORDER', entityId: 'order-1', action, actorId, createdAt: later }];
  assert.deepEqual(orderHistory(order, []), [{ at: placed, event: 'PLACED', by: 'you', itemIds: [] }]);
  assert.deepEqual(orderHistory(order, orderEvent('EXPIRED', null))[1], { at: later, event: 'EXPIRED', by: 'system', itemIds: [] });
  assert.deepEqual(orderHistory(order, orderEvent('CANCELLED_UNPAID', 'buyer-1'))[1], { at: later, event: 'CANCELLED', by: 'you', itemIds: [] });
  // The shop owner closing an unpaid order (adminController solvePayment) is not the seller.
  assert.deepEqual(orderHistory(order, orderEvent('CANCELLED_UNPAID', 'admin-1'))[1], { at: later, event: 'CANCELLED', by: 'system', itemIds: [] });
});

test('my orders include their history and read only their own events', async (t) => {
  const at = new Date(Date.UTC(2026, 11, 12, 9));
  const db = fakeDb({
    order: [{ id: 'order-1', buyerId: 'buyer-1', createdAt: at }, { id: 'order-2', buyerId: 'buyer-2', createdAt: at }],
    product: [product('Shirt', 'seller-a'), product('Mug', 'seller-a')],
    orderItem: [
      { id: 'a', orderId: 'order-1', productId: 'Shirt', sellerId: 'seller-a', quantity: 1, unitPrice: '5.00', status: 'SHIPPED' },
      { id: 'z', orderId: 'order-2', productId: 'Mug', sellerId: 'seller-a', quantity: 1, unitPrice: '5.00', status: 'SHIPPED' },
    ],
    auditEvent: [
      { entityType: 'ORDER', entityId: 'order-1', action: 'PAID', actorId: null, createdAt: at },
      { entityType: 'ORDER_ITEM', entityId: 'a', action: 'STATUS_CHANGED', toStatus: 'SHIPPED', actorId: 'seller-a', createdAt: at },
      { entityType: 'ORDER', entityId: 'order-2', action: 'PAID', actorId: null, createdAt: at },
      { entityType: 'ORDER_ITEM', entityId: 'z', action: 'STATUS_CHANGED', toStatus: 'SHIPPED', actorId: 'seller-a', createdAt: at },
    ],
  });
  const { myOrders } = load(t, 'controllers/orderController.js', db);
  const res = await call(myOrders, buyer);
  assert.equal(res.body.orders.length, 1);
  assert.deepEqual(res.body.orders[0].history.map(({ event, itemIds }) => [event, itemIds]), [['PLACED', []], ['PAID', []], ['SHIPPED', ['a']]]);
  const auditQuery = db.queries.find((query) => query.name === 'auditEvent');
  assert.ok(!JSON.stringify(auditQuery.args.where).includes('order-2') && !JSON.stringify(auditQuery.args.where).includes('"z"'));
});
