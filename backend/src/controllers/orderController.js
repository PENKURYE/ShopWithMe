const prisma = require('../config/prisma');
const { validateShippingAddress, validatePhone } = require('../utils/addressValidation');
const { toMinor } = require('../utils/money');
const { getProvider } = require('../payments/provider');
const { PAY_MINUTES, MINUTE, createPayment, inStockOrder } = require('../payments/payments');
const { sendSoon } = require('../payments/refunds');
const { apiOrigin, parsePaymentChoice } = require('./paymentController');
const {
  visibleToSeller, undecidedRefunds, isShippingHeld, parseShipment, deriveOrderStatus, changeItemStatus,
} = require('../utils/orderStatus');
const { orderHistory } = require('../utils/orderHistory');

const MAX_UNPAID_ORDERS = 3; // so nobody can lock up a shop's stock
const MAX_TOTAL_MINOR = 2_147_483_647; // the largest whole number a payment can hold

const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

// Buyer checkout: turns the cart into an unpaid order, reserves its stock and starts a payment.
// Sellers see the order, and are alerted, only once it is paid (payments/payments.js).
async function checkout(req, res) {
  if (!getProvider()) return res.status(503).json({ error: 'Payments are not available right now.' });
  const choice = parsePaymentChoice(req.body);
  if (choice.error) return res.status(400).json(choice);
  const { addressId, shippingAddress: addressInput, phone: phoneInput } = req.body;
  if (addressId && addressInput) {
    return res.status(400).json({ error: 'Provide either an addressId or a shippingAddress, not both' });
  }

  let shippingAddress = null;
  let savedAddress = null;
  let missingPhone = null;
  if (addressId) {
    savedAddress = await prisma.address.findFirst({
      where: { id: addressId, userId: req.user.id, archivedAt: null },
    });
    if (!savedAddress) return res.status(404).json({ error: 'Shipping address not found' });
    // Addresses saved before v1.4 have no phone; a phone already on the address is never replaced here.
    if (!savedAddress.phone) {
      const { phone, error, field } = validatePhone(phoneInput);
      if (error) return res.status(400).json({ error, field });
      missingPhone = phone;
    }
  } else {
    const validation = validateShippingAddress(addressInput);
    if (validation.error) return res.status(400).json({ error: validation.error, field: validation.field });
    shippingAddress = validation.address;
  }

  const { order, payUrl } = await prisma.$transaction(async (tx) => {
    // One checkout per buyer at a time, so the same cart can't be ordered twice.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.user.id} FOR NO KEY UPDATE`;
    const unpaid = await tx.order.count({ where: { buyerId: req.user.id, status: 'PENDING', payBy: { not: null } } });
    if (unpaid >= MAX_UNPAID_ORDERS) refuse(409, `You have ${unpaid} unpaid orders. Pay or cancel one first.`);

    const cartItems = await tx.cartItem.findMany({
      where: { userId: req.user.id },
      include: { product: { include: { warrantyPolicy: true } } },
    });
    if (cartItems.length === 0) refuse(400, 'Cart is empty');
    let totalMinor = 0;
    for (const { product, quantity } of cartItems) {
      if (product.status !== 'PUBLISHED' || !product.isActive) refuse(409, `${product.title} is no longer available`);
      if (product.trackInventory && product.stock < quantity) refuse(409, `Not enough stock for ${product.title}`);
      const priceMinor = toMinor(product.price);
      // Only a price saved before v1.6 can have more than two decimals.
      if (priceMinor === null) refuse(409, `${product.title} can't be bought until its seller corrects the price`);
      totalMinor += priceMinor * quantity;
    }
    if (totalMinor > MAX_TOTAL_MINOR) refuse(409, 'This order is too large to pay at once. Remove something from your cart.');

    for (const item of inStockOrder(cartItems)) {
      if (!item.product.trackInventory) continue;
      const updatedStock = await tx.product.updateMany({
        where: {
          id: item.productId,
          status: 'PUBLISHED',
          isActive: true,
          stock: { gte: item.quantity },
        },
        data: { stock: { decrement: item.quantity } },
      });
      if (!updatedStock.count) refuse(409, `Not enough stock for ${item.product.title}`);
    }

    const address = savedAddress || await tx.address.create({
      data: { ...shippingAddress, userId: req.user.id },
    });
    if (missingPhone) {
      await tx.address.updateMany({ where: { id: address.id, phone: null }, data: { phone: missingPhone } });
    }

    const created = await tx.order.create({
      data: {
        buyerId: req.user.id,
        addressId: address.id,
        totalAmount: (totalMinor / 100).toFixed(2),
        payBy: new Date(Date.now() + PAY_MINUTES * MINUTE),
        items: {
          create: cartItems.map((item) => ({
            productId: item.productId,
            sellerId: item.product.sellerId,
            quantity: item.quantity,
            unitPrice: item.product.price,
          })),
        },
      },
      include: { items: true },
    });

    for (const item of created.items) {
      const purchasedProduct = cartItems.find((cartItem) => cartItem.productId === item.productId)?.product;
      const policy = purchasedProduct?.warrantyPolicy;
      if (!policy?.enabled) continue;

      const startsAt = created.createdAt;
      const expiresAt = addWarrantyDuration(startsAt, policy.durationValue, policy.durationUnit);
      await tx.warrantyEntitlement.create({
        data: {
          orderItemId: item.id,
          productId: item.productId,
          buyerId: req.user.id,
          sellerId: item.sellerId,
          type: policy.type,
          durationValue: policy.durationValue,
          durationUnit: policy.durationUnit,
          coverage: policy.coverage,
          exclusions: policy.exclusions,
          startsAt,
          expiresAt,
        },
      });
    }

    await tx.cartItem.deleteMany({ where: { userId: req.user.id } });
    return { order: created, ...await createPayment(tx, created, choice) };
  });

  res.status(201).json({ order, payUrl: apiOrigin(req) + payUrl });
}

async function myAddresses(req, res) {
  const addresses = await prisma.address.findMany({
    where: { userId: req.user.id, archivedAt: null },
    select: {
      id: true,
      label: true,
      line1: true,
      line2: true,
      city: true,
      state: true,
      country: true,
      zip: true,
      phone: true,
      isDefault: true,
    },
    orderBy: [{ isDefault: 'desc' }, { label: 'asc' }, { id: 'asc' }],
  });
  res.json({ addresses });
}

function addWarrantyDuration(start, amount, unit) {
  const end = new Date(start);
  if (unit === 'DAYS') {
    end.setDate(end.getDate() + amount);
  } else if (unit === 'MONTHS') {
    const day = end.getDate();
    end.setDate(1);
    end.setMonth(end.getMonth() + amount);
    const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
    end.setDate(Math.min(day, lastDay));
  } else if (unit === 'YEARS') {
    const month = end.getMonth();
    const day = end.getDate();
    end.setDate(1);
    end.setFullYear(end.getFullYear() + amount);
    end.setMonth(month);
    const lastDay = new Date(end.getFullYear(), month + 1, 0).getDate();
    end.setDate(Math.min(day, lastDay));
  }
  return end;
}

// Buyer: view their own order history.
async function myOrders(req, res) {
  const orders = await prisma.order.findMany({
    where: { buyerId: req.user.id },
    include: {
      items: {
        include: {
          product: {
            include: {
              seller: {
                select: {
                  id: true,
                  fullName: true,
                  sellerProfile: { select: { storeName: true } },
                },
              },
            },
          },
          refundTransactions: { select: { amountMinor: true, status: true } },
        },
      },
      address: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  // Limited to this buyer's own order and item ids, so no one else's events are read.
  const events = orders.length ? await prisma.auditEvent.findMany({
    where: {
      OR: [
        { entityType: 'ORDER', entityId: { in: orders.map((order) => order.id) } },
        { entityType: 'ORDER_ITEM', entityId: { in: orders.flatMap((order) => order.items.map((item) => item.id)) } },
      ],
    },
    orderBy: { createdAt: 'asc' },
    select: { entityType: true, entityId: true, action: true, toStatus: true, actorId: true, createdAt: true },
  }) : [];
  res.json({ orders: orders.map((order) => ({ ...order, history: orderHistory(order, events) })) });
}

// Seller: view incoming order items for products they sell.
async function mySales(req, res) {
  const items = await prisma.orderItem.findMany({
    where: { sellerId: req.user.id, order: visibleToSeller },
    include: {
      product: true,
      refundRequests: undecidedRefunds,
      order: {
        include: {
          buyer: { select: { id: true, fullName: true, email: true } },
          // The label is the buyer's private name for the address, so sellers don't get it.
          address: { select: { line1: true, line2: true, city: true, state: true, country: true, zip: true, phone: true } },
        },
      },
    },
    orderBy: { order: { createdAt: 'desc' } },
  });
  res.json({ items: items.map(({ refundRequests, ...item }) => ({ ...item, shippingHeld: isShippingHeld({ ...item, refundRequests }) })) });
}

// Seller: move all of their own items in an order that are ready for the next step.
async function updateOrderStatus(req, res) {
  const { status } = req.body;
  if (!['PAID', 'SHIPPED', 'DELIVERED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }
  const { data: shipment, error, field } = parseShipment(req.body);
  if (error) return res.status(400).json({ error, field });
  const { items, order } = await prisma.$transaction((tx) => changeItemStatus(tx, {
    orderId: req.params.id, where: { sellerId: req.user.id, order: visibleToSeller }, actor: 'seller', actorId: req.user.id, status, shipment,
  }));
  res.json({ items, order });
}

// Seller: change one of their items (the apps use this to cancel).
async function updateSaleStatus(req, res) {
  const { status } = req.body;
  if (!['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }
  const { data: shipment, error, field } = parseShipment(req.body);
  if (error) return res.status(400).json({ error, field });
  const where = { id: req.params.id, sellerId: req.user.id, order: visibleToSeller };
  const item = await prisma.orderItem.findFirst({ where });
  if (!item) return res.status(404).json({ error: 'Sale not found' });
  const { items, refunds } = await prisma.$transaction((tx) => changeItemStatus(tx, {
    orderId: item.orderId, where, actor: 'seller', actorId: req.user.id, status, shipment,
  }));
  sendSoon(refunds);
  res.json({ item: items[0] });
}

// Seller: correct the courier or tracking number after shipping. Doesn't alert the buyer again.
async function updateTracking(req, res) {
  const { data, error, field } = parseShipment(req.body);
  if (error) return res.status(400).json({ error, field });
  const where = { orderId: req.params.id, sellerId: req.user.id };
  const changed = await prisma.orderItem.updateMany({ where: { ...where, status: 'SHIPPED' }, data });
  if (!changed.count) {
    return await prisma.orderItem.findFirst({ where })
      ? res.status(409).json({ error: 'Tracking can only be changed while items are shipped' })
      : res.status(404).json({ error: 'Order not found' });
  }
  res.json(data);
}

// Buyer: cancel one of their own items before it ships.
async function cancelOrderItem(req, res) {
  const where = { id: req.params.id, order: { buyerId: req.user.id } };
  const item = await prisma.orderItem.findFirst({ where });
  if (!item) return res.status(404).json({ error: 'Order item not found' });
  const { items, refunds } = await prisma.$transaction((tx) => changeItemStatus(tx, {
    orderId: item.orderId, where, actor: 'buyer', actorId: req.user.id, status: 'CANCELLED',
  }));
  sendSoon(refunds);
  res.json({ item: items[0] });
}

module.exports = {
  checkout, myAddresses, myOrders, mySales, updateOrderStatus, updateSaleStatus, updateTracking, cancelOrderItem, deriveOrderStatus,
};
