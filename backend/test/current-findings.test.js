const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function loadWithMocks(targetFile, mocks) {
  const cachePaths = new Map();
  for (const [file, exports] of Object.entries(mocks)) {
    const resolved = require.resolve(path.resolve(__dirname, '../src', file));
    cachePaths.set(resolved, require.cache[resolved]);
    require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  }
  const target = require.resolve(path.resolve(__dirname, '../src', targetFile));
  cachePaths.set(target, require.cache[target]);
  delete require.cache[target];
  const moduleExports = require(target);
  return {
    module: moduleExports,
    restore() {
      for (const [file, original] of cachePaths) {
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
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

test('registration and login normalize email before persistence and lookup', async (t) => {
  const lookups = [];
  let created;
  const prisma = {
    user: {
      findUnique: async (args) => {
        lookups.push(args.where.email);
        return lookups.length === 1
          ? null
          : { id: 'buyer-1', email: 'buyer@example.com', passwordHash: 'password-hash', fullName: 'Buyer', isSeller: false };
      },
      create: async ({ data }) => {
        created = data;
        return { id: 'buyer-1', ...data, isSeller: false };
      },
    },
  };
  const auth = {
    hashPassword: async () => 'password-hash',
    comparePassword: async () => true,
    signToken: () => 'test-token',
  };
  const loaded = loadWithMocks('controllers/authController.js', {
    'config/prisma.js': prisma,
    'utils/auth.js': auth,
  });
  t.after(loaded.restore);

  const registerResponse = response();
  await loaded.module.register({
    body: { email: '  BUYER@Example.COM  ', password: 'pass', fullName: 'Buyer' },
  }, registerResponse);
  assert.equal(created.email, 'buyer@example.com');
  assert.equal(registerResponse.statusCode, 201);

  const loginResponse = response();
  await loaded.module.login({
    body: { email: ' Buyer@Example.com ', password: 'pass' },
  }, loginResponse);
  assert.deepEqual(lookups, ['buyer@example.com', 'buyer@example.com']);
  assert.equal(loginResponse.statusCode, 200);
});

test('stale seller JWT claims are rejected when the database seller flag is false', async (t) => {
  const prisma = {
    user: { findUnique: async () => ({ isSeller: false, sellerProfile: null }) },
  };
  const loaded = loadWithMocks('middleware/auth.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const res = response();
  let calledNext = false;
  loaded.module.requireSeller({ user: { id: 'user-1', isSeller: true } }, res, () => { calledNext = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(res.statusCode, 403);
  assert.equal(calledNext, false);
});

test('seller authorization accepts only a current seller account and profile', async (t) => {
  const prisma = {
    user: { findUnique: async () => ({ isSeller: true, sellerProfile: { userId: 'seller-1' } }) },
  };
  const loaded = loadWithMocks('middleware/auth.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const res = response();
  let calledNext = false;
  loaded.module.requireSeller({ user: { id: 'seller-1', isSeller: false } }, res, () => { calledNext = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(res.statusCode, 200);
  assert.equal(calledNext, true);
});

test('public product list and details require published and active listings', async (t) => {
  const products = [
    { id: 'draft', status: 'DRAFT', isActive: true, images: '[]' },
    { id: 'unpublished', status: 'UNPUBLISHED', isActive: true, images: '[]' },
    { id: 'inactive', status: 'PUBLISHED', isActive: false, images: '[]' },
    { id: 'published', status: 'PUBLISHED', isActive: true, images: '[]' },
  ];
  let listWhere;
  let detailWhere;
  const prisma = {
    product: {
      findMany: async ({ where }) => {
        listWhere = where;
        return products.filter((product) => product.status === where.status && product.isActive === where.isActive);
      },
      count: async ({ where }) => products.filter((product) => product.status === where.status && product.isActive === where.isActive).length,
      findFirst: async ({ where }) => {
        detailWhere = where;
        return products.find((product) => product.id === where.id
          && product.status === where.status && product.isActive === where.isActive) || null;
      },
    },
  };
  const loaded = loadWithMocks('controllers/productController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const listResponse = response();
  await loaded.module.listProducts({ query: {} }, listResponse);
  assert.deepEqual(listWhere, { status: 'PUBLISHED', isActive: true });
  assert.deepEqual(listResponse.body.items.map((product) => product.id), ['published']);
  assert.equal(listResponse.body.total, 1);

  for (const product of products) {
    const res = response();
    await loaded.module.getProduct({ params: { id: product.id } }, res);
    assert.deepEqual(detailWhere, { id: product.id, status: 'PUBLISHED', isActive: true });
    assert.equal(res.statusCode, product.id === 'published' ? 200 : 404);
  }
});

test('mixed-seller item updates preserve per-seller scope and aggregate the parent status', async (t) => {
  const items = [
    { id: 'item-a', orderId: 'order-1', sellerId: 'seller-a', status: 'SHIPPED', quantity: 1, product: { id: 'p-a', trackInventory: false } },
    { id: 'item-b', orderId: 'order-1', sellerId: 'seller-b', status: 'PENDING', quantity: 1, product: { id: 'p-b', trackInventory: false } },
  ];
  const itemWrites = [];
  const orderWrites = [];
  const prisma = {
    orderItem: {
      findFirst: async ({ where }) => items.find((item) => item.id === where.id && item.sellerId === where.sellerId) || null,
    },
    $transaction: async (callback) => callback({
      orderItem: {
        update: async ({ where, data }) => {
          itemWrites.push(where.id);
          const item = items.find((candidate) => candidate.id === where.id);
          Object.assign(item, data);
          return item;
        },
        findMany: async ({ where }) => items.filter((item) => item.orderId === where.orderId).map(({ status }) => ({ status })),
      },
      order: {
        update: async ({ where, data }) => {
          orderWrites.push({ id: where.id, ...data });
          return { id: where.id, ...data };
        },
      },
    }),
  };
  const loaded = loadWithMocks('controllers/orderController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const res = response();
  await loaded.module.updateSaleStatus({ params: { id: 'item-a' }, user: { id: 'seller-a' }, body: { status: 'DELIVERED' } }, res);
  assert.deepEqual(itemWrites, ['item-a']);
  assert.equal(items[1].status, 'PENDING');
  assert.deepEqual(orderWrites, [{ id: 'order-1', status: 'PENDING' }]);
  assert.equal(res.body.item.status, 'DELIVERED');
});

test('checkout saves inline addresses for the authenticated buyer and scopes saved-address lookup', async (t) => {
  let savedAddress;
  let createdOrder;
  let clearedCart;
  let addressCreateCount = 0;
  const ownedAddress = {
    id: 'address-1',
    userId: 'buyer-1',
    label: 'Home',
    line1: '1 Main Street',
    city: 'Test City',
    country: 'Test Country',
    zip: '12345',
    phone: '012 345 678',
  };
  const prisma = {
    cartItem: {
      findMany: async () => [{
        productId: 'product-1',
        quantity: 1,
        product: { id: 'product-1', sellerId: 'seller-1', title: 'Item', price: '12.00', status: 'PUBLISHED', isActive: true, trackInventory: false, warrantyPolicy: null },
      }],
    },
    address: {
      findFirst: async ({ where }) => {
        assert.equal(where.userId, 'buyer-1');
        return where.id === ownedAddress.id ? ownedAddress : null;
      },
    },
    $transaction: async (callback) => callback({
      address: {
        create: async ({ data }) => {
          addressCreateCount += 1;
          savedAddress = data;
          return { id: 'address-1', ...data };
        },
      },
      order: {
        create: async ({ data }) => {
          createdOrder = data;
          return { id: 'order-1', items: [] };
        },
      },
      cartItem: {
        deleteMany: async (args) => { clearedCart = args.where; },
      },
      notification: { create: async () => ({}) },
    }),
  };
  const loaded = loadWithMocks('controllers/orderController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);
  const address = { line1: '1 Main Street', city: 'Test City', country: 'Test Country', zip: '12345', phone: '012 345 678' };
  const res = response();
  await loaded.module.checkout({ user: { id: 'buyer-1' }, body: { shippingAddress: address } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(savedAddress.userId, 'buyer-1');
  assert.equal(createdOrder.buyerId, 'buyer-1');
  assert.equal(createdOrder.addressId, 'address-1');
  assert.deepEqual(clearedCart, { userId: 'buyer-1' });

  const savedAddressResponse = response();
  await loaded.module.checkout({
    user: { id: 'buyer-1' },
    body: { addressId: ownedAddress.id },
  }, savedAddressResponse);
  assert.equal(savedAddressResponse.statusCode, 201);
  assert.equal(createdOrder.addressId, ownedAddress.id);
  assert.equal(addressCreateCount, 1);

  const foreignAddressResponse = response();
  await loaded.module.checkout({
    user: { id: 'buyer-1' },
    body: { addressId: 'someone-elses-address' },
  }, foreignAddressResponse);
  assert.equal(foreignAddressResponse.statusCode, 404);
});

test('saved address listing is scoped to the authenticated buyer', async (t) => {
  let query;
  const addresses = [{ id: 'address-1', userId: 'buyer-1', label: 'Home' }];
  const loaded = loadWithMocks('controllers/orderController.js', {
    'config/prisma.js': {
      address: {
        findMany: async (args) => {
          query = args;
          return addresses;
        },
      },
    },
  });
  t.after(loaded.restore);

  const res = response();
  await loaded.module.myAddresses({ user: { id: 'buyer-1' } }, res);
  assert.deepEqual(query.where, { userId: 'buyer-1', archivedAt: null });
  assert.deepEqual(res.body.addresses, addresses);
});

test('order-level seller updates reject orders containing another seller item', async (t) => {
  const prisma = {
    orderItem: {
      findMany: async () => [{ sellerId: 'seller-a' }, { sellerId: 'seller-b' }],
    },
    $transaction: async () => { throw new Error('transaction must not run'); },
  };
  const loaded = loadWithMocks('controllers/orderController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const res = response();
  await loaded.module.updateOrderStatus({ params: { id: 'order-1' }, user: { id: 'seller-a' }, body: { status: 'SHIPPED' } }, res);
  assert.equal(res.statusCode, 403);
});

test('order status is the least advanced non-cancelled item status', (t) => {
  const loaded = loadWithMocks('controllers/orderController.js', {
    'config/prisma.js': {},
  });
  t.after(loaded.restore);
  const { deriveOrderStatus } = loaded.module;
  assert.equal(deriveOrderStatus(['DELIVERED', 'SHIPPED']), 'SHIPPED');
  assert.equal(deriveOrderStatus(['CANCELLED', 'DELIVERED']), 'DELIVERED');
  assert.equal(deriveOrderStatus(['CANCELLED', 'CANCELLED']), 'CANCELLED');
  assert.throws(() => deriveOrderStatus(['UNKNOWN']), /unsupported status/);
});

test('refund approval, rejection, and cancellation release only the correct reservation', async (t) => {
  const loaded = loadWithMocks('controllers/refundController.js', {
    'config/prisma.js': {},
  });
  t.after(loaded.restore);
  const refund = {
    orderItemId: 'item-1',
    quantity: 2,
    requestedAmountMinor: 1200,
    approvedAmountMinor: null,
  };
  const writes = [];
  const tx = { orderItem: { update: async (args) => writes.push(args) } };

  await loaded.module.releaseRefundReservation(tx, refund, 'APPROVED', 800);
  assert.deepEqual(writes.pop().data, { refundReservedAmountMinor: { decrement: 400 } });
  await loaded.module.releaseRefundReservation(tx, refund, 'REJECTED');
  assert.deepEqual(writes.pop().data, {
    refundReservedQuantity: { decrement: 2 },
    refundReservedAmountMinor: { decrement: 1200 },
  });
  await loaded.module.releaseRefundReservation(tx, refund, 'CANCELLED');
  assert.deepEqual(writes.pop().data, {
    refundReservedQuantity: { decrement: 2 },
    refundReservedAmountMinor: { decrement: 1200 },
  });
  await loaded.module.releaseRefundReservation(tx, refund, 'AWAITING_RETURN');
  assert.equal(writes.length, 0);
});

test('refund processing cannot mark requests refunded without provider confirmation', async (t) => {
  let transactionStarted = false;
  const loaded = loadWithMocks('controllers/refundController.js', {
    'config/prisma.js': {
      refundRequest: { findFirst: async () => ({ id: 'refund-1', status: 'APPROVED' }) },
      $transaction: async () => { transactionStarted = true; },
    },
  });
  t.after(loaded.restore);
  const res = response();
  await loaded.module.processRefund({ params: { id: 'refund-1' }, user: { id: 'seller-1' } }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error.includes('Payment refunds are unavailable'), true);
  assert.equal(transactionStarted, false);
  const manualRefundResponse = response();
  await loaded.module.updateRefund({
    params: { id: 'refund-1' },
    user: { id: 'seller-1' },
    body: { status: 'REFUNDED' },
  }, manualRefundResponse);
  assert.equal(manualRefundResponse.statusCode, 400);
  assert.equal(transactionStarted, false);
});

test('partial refund approval adjusts its reservation inside the state transaction', async (t) => {
  const writes = [];
  let transactionStarted = false;
  const refund = {
    id: 'refund-1',
    orderItemId: 'item-1',
    sellerId: 'seller-1',
    buyerId: 'buyer-1',
    status: 'SUBMITTED',
    quantity: 2,
    requestedAmountMinor: 1200,
    approvedAmountMinor: null,
  };
  const prisma = {
    refundRequest: { findFirst: async () => refund },
    $transaction: async (callback) => {
      transactionStarted = true;
      return callback({
        refundRequest: {
          updateMany: async (args) => { writes.push(['refund', args]); return { count: 1 }; },
          findUnique: async () => ({ ...refund, status: 'APPROVED', approvedAmountMinor: 800 }),
        },
        orderItem: { update: async (args) => writes.push(['item', args]) },
        auditEvent: { create: async () => {} },
        notification: { create: async () => {} },
      });
    },
  };
  const loaded = loadWithMocks('controllers/refundController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);
  const res = response();
  await loaded.module.updateRefund({
    params: { id: refund.id },
    user: { id: 'seller-1' },
    body: { status: 'APPROVED', approvedAmount: '8.00' },
  }, res);
  assert.equal(transactionStarted, true);
  assert.equal(res.statusCode, 200);
  assert.equal(writes[0][0], 'refund');
  assert.equal(writes[1][0], 'item');
  assert.deepEqual(writes[1][1].data, { refundReservedAmountMinor: { decrement: 400 } });
});

test('refund cancellation changes status and releases quantity and amount in one transaction', async (t) => {
  const writes = [];
  let transactionStarted = false;
  const refund = {
    id: 'refund-1',
    orderItemId: 'item-1',
    buyerId: 'buyer-1',
    sellerId: 'seller-1',
    status: 'UNDER_REVIEW',
    quantity: 2,
    requestedAmountMinor: 1200,
    approvedAmountMinor: null,
  };
  const prisma = {
    refundRequest: { findFirst: async () => refund },
    $transaction: async (callback) => {
      transactionStarted = true;
      return callback({
        refundRequest: {
          updateMany: async (args) => { writes.push(['refund', args]); return { count: 1 }; },
          findUnique: async () => ({ ...refund, status: 'CANCELLED' }),
        },
        orderItem: { update: async (args) => writes.push(['item', args]) },
        auditEvent: { create: async () => {} },
        notification: { create: async () => {} },
      });
    },
  };
  const loaded = loadWithMocks('controllers/refundController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);
  const res = response();
  await loaded.module.cancelRefund({ params: { id: refund.id }, user: { id: 'buyer-1' } }, res);
  assert.equal(transactionStarted, true);
  assert.equal(res.statusCode, 200);
  assert.equal(writes[0][0], 'refund');
  assert.equal(writes[1][0], 'item');
  assert.deepEqual(writes[1][1].data, {
    refundReservedQuantity: { decrement: 2 },
    refundReservedAmountMinor: { decrement: 1200 },
  });
});

test('seller staff can access only assigned tickets while the owner retains full access', async (t) => {
  let ticket = { id: 'ticket-1', sellerId: 'seller-1', buyerId: 'buyer-1', assignedToId: 'staff-1' };
  let membership = { id: 'membership-1' };
  let sellerAccount = { isSeller: true, sellerProfile: { userId: 'seller-1' } };
  const prisma = {
    supportTicket: { findUnique: async () => ticket },
    user: {
      findUnique: async ({ where }) => where.id === 'seller-1'
        ? sellerAccount
        : { isSeller: false, sellerProfile: null },
    },
    sellerStaffMembership: {
      findFirst: async () => membership,
      findMany: async () => membership ? [{ sellerId: 'seller-1' }] : [],
    },
  };
  const loaded = loadWithMocks('controllers/supportController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);

  const ownerRequest = { params: { id: ticket.id }, user: { id: 'seller-1' } };
  let ownerPassed = false;
  await loaded.module.requireTicketAccess(ownerRequest, response(), () => { ownerPassed = true; });
  assert.equal(ownerPassed, true);
  assert.equal(ownerRequest.supportTicketAccess.isOwner, true);

  const assignedRequest = { params: { id: ticket.id }, user: { id: 'staff-1' } };
  let staffPassed = false;
  await loaded.module.requireTicketAccess(assignedRequest, response(), () => { staffPassed = true; });
  assert.equal(staffPassed, true);
  const staffScope = await loaded.module.getSellerTicketScope('staff-1');
  assert.equal(staffScope.label, 'assigned');
  assert.deepEqual(staffScope.where, {
    OR: [{ sellerId: { in: ['seller-1'] }, assignedToId: 'staff-1' }],
  });

  ticket = { ...ticket, assignedToId: null };
  const unassignedResponse = response();
  let unassignedPassed = false;
  await loaded.module.requireTicketAccess({ params: { id: ticket.id }, user: { id: 'staff-1' } }, unassignedResponse, () => { unassignedPassed = true; });
  assert.equal(unassignedResponse.statusCode, 404);
  assert.equal(unassignedPassed, false);

  ticket = { ...ticket, assignedToId: 'staff-1' };
  membership = null;
  const removedResponse = response();
  await loaded.module.requireTicketAccess({ params: { id: ticket.id }, user: { id: 'staff-1' } }, removedResponse, () => {});
  assert.equal(removedResponse.statusCode, 404);

  sellerAccount = { isSeller: false, sellerProfile: { userId: 'seller-1' } };
  const inactiveOwnerResponse = response();
  await loaded.module.requireTicketAccess({ params: { id: ticket.id }, user: { id: 'seller-1' } }, inactiveOwnerResponse, () => {});
  assert.equal(inactiveOwnerResponse.statusCode, 404);
});

test('removing staff deactivates membership and clears assignments atomically', async (t) => {
  const writes = [];
  const prisma = {
    user: { findUnique: async () => ({ isSeller: true, sellerProfile: { userId: 'seller-1' } }) },
    $transaction: async (callback) => callback({
      sellerStaffMembership: {
        updateMany: async (args) => {
          writes.push(['membership', args]);
          return { count: 1 };
        },
      },
      supportTicket: {
        findMany: async () => [{ id: 'ticket-1' }],
        updateMany: async (args) => writes.push(['ticket', args]),
      },
      supportAssignment: { create: async (args) => writes.push(['assignment', args]) },
    }),
  };
  const loaded = loadWithMocks('controllers/supportController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);
  const res = response();
  await loaded.module.removeStaff({ user: { id: 'seller-1' }, params: { staffId: 'staff-1' } }, res);
  assert.equal(res.statusCode, 204);
  assert.deepEqual(writes.map(([type]) => type), ['membership', 'ticket', 'assignment']);
  assert.equal(writes[0][1].data.active, false);
  assert.equal(writes[1][1].data.assignedToId, null);
  assert.equal(writes[2][1].data.assignedToId, null);
});

test('seller account owner remains a valid support-ticket assignee', async (t) => {
  const writes = [];
  const ticket = { id: 'ticket-1', sellerId: 'seller-1', assignedToId: null, status: 'OPEN' };
  const prisma = {
    user: { findUnique: async () => ({ isSeller: true, sellerProfile: { userId: 'seller-1' } }) },
    sellerStaffMembership: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    $transaction: async (callback) => callback({
      supportTicket: {
        updateMany: async (args) => {
          writes.push(args);
          return { count: 1 };
        },
        findUnique: async () => ({ ...ticket, assignedToId: 'seller-1' }),
      },
      supportAssignment: { create: async () => {} },
      notification: { create: async () => {} },
    }),
  };
  const loaded = loadWithMocks('controllers/supportController.js', { 'config/prisma.js': prisma });
  t.after(loaded.restore);
  const res = response();
  await loaded.module.updateTicket({
    user: { id: 'seller-1' },
    supportTicketAccess: { ticket, isSeller: true, isOwner: true },
    body: { assignedToId: 'seller-1' },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(writes[0].data.assignedToId, 'seller-1');
});

test('closed support tickets are terminal and resolved tickets can be reopened', async (t) => {
  const loaded = loadWithMocks('controllers/supportController.js', { 'config/prisma.js': {} });
  t.after(loaded.restore);
  const closedTransitionResponse = response();
  await loaded.module.updateTicket({
    supportTicketAccess: { ticket: { id: 'closed', status: 'CLOSED' }, isSeller: true, isOwner: true },
    body: { status: 'OPEN' },
  }, closedTransitionResponse);
  assert.equal(closedTransitionResponse.statusCode, 409);

  const writes = [];
  const notifications = [];
  const prisma = {
    $transaction: async (callback) => callback({
      supportTicket: { updateMany: async (args) => { writes.push(args); return { count: 1 }; } },
      supportMessage: { create: async () => ({ id: 'message-1' }) },
      supportTicketRead: { upsert: async () => {} },
      auditEvent: { create: async () => {} },
      notification: { create: async (args) => notifications.push(args) },
    }),
  };
  const reopened = loadWithMocks('controllers/supportController.js', { 'config/prisma.js': prisma });
  t.after(reopened.restore);
  const res = response();
  await reopened.module.sendMessage({
    user: { id: 'buyer-1' },
    supportTicketAccess: { ticket: { id: 'resolved', buyerId: 'buyer-1', sellerId: 'seller-1', status: 'RESOLVED' }, isSeller: false },
    body: { body: 'I still need help.' },
  }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(writes[0].data.status, 'OPEN');

  const sellerResponse = response();
  await reopened.module.sendMessage({
    user: { id: 'seller-1' },
    supportTicketAccess: { ticket: { id: 'resolved', buyerId: 'buyer-1', sellerId: 'seller-1', status: 'RESOLVED' }, isSeller: true },
    body: { body: 'Following up on the resolution.' },
  }, sellerResponse);
  assert.equal(sellerResponse.statusCode, 201);
  assert.equal(writes[1].data.status, 'OPEN');
  assert.equal(notifications[0].data.recipientId, 'seller-1');
  assert.equal(notifications[1].data.recipientId, 'buyer-1');

  const closedResponse = response();
  await reopened.module.sendMessage({
    user: { id: 'buyer-1' },
    supportTicketAccess: { ticket: { id: 'closed', buyerId: 'buyer-1', sellerId: 'seller-1', status: 'CLOSED' }, isSeller: false },
    body: { body: 'Please help.' },
  }, closedResponse);
  assert.equal(closedResponse.statusCode, 409);
});

test('product image uploads accept only matching supported file signatures', (t) => {
  const loaded = loadWithMocks('controllers/sellerController.js', { 'config/prisma.js': {} });
  t.after(loaded.restore);
  const { matchesImageSignature } = loaded.module;
  assert.equal(matchesImageSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg'), true);
  assert.equal(matchesImageSignature(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 'image/png'), true);
  assert.equal(matchesImageSignature(Buffer.from('RIFF0000WEBP'), 'image/webp'), true);
  assert.equal(matchesImageSignature(Buffer.from('GIF89a'), 'image/gif'), true);
  assert.equal(matchesImageSignature(Buffer.from('not an image'), 'image/png'), false);
  assert.equal(matchesImageSignature(Buffer.from('%PDF-1.7'), 'application/pdf'), false);
  const { upload } = require('../src/middleware/upload');
  assert.equal(upload.limits.fileSize, 5 * 1024 * 1024);
  assert.equal(upload.limits.files, 10);
});

test('product image uploads return host-independent /uploads paths', async (t) => {
  const loaded = loadWithMocks('controllers/sellerController.js', { 'config/prisma.js': {} });
  t.after(loaded.restore);
  const req = {
    protocol: 'http',
    get: () => 'localhost:4000',
    files: [{ originalname: 'a.png', mimetype: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) }],
  };
  const res = response();
  await loaded.module.uploadImages(req, res);
  const [image] = res.body.images;
  const saved = path.resolve(__dirname, '..', 'uploads', image.replace('/uploads/', ''));
  t.after(() => require('node:fs').rmSync(saved, { force: true }));
  assert.equal(res.statusCode, 201);
  assert.match(image, /^\/uploads\/[0-9a-f-]{36}\.png$/);
  assert.equal(require('node:fs').existsSync(saved), true);
});
