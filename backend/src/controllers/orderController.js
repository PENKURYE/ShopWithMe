const prisma = require('../config/prisma');
const { validateShippingAddress, validatePhone } = require('../utils/addressValidation');
const { notify } = require('../utils/moduleEvents');
const orderStatusProgress = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'];

// Buyer checkout: turns current cart into an order, snapshots prices, clears cart.
async function checkout(req, res) {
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

  const cartItems = await prisma.cartItem.findMany({
    where: { userId: req.user.id },
    include: { product: { include: { warrantyPolicy: true } } },
  });
  if (cartItems.length === 0) return res.status(400).json({ error: 'Cart is empty' });
  const unavailable = cartItems.find(({ product, quantity }) => (
    product.status !== 'PUBLISHED'
    || !product.isActive
    || (product.trackInventory && product.stock < quantity)
  ));
  if (unavailable) {
    return res.status(409).json({
      error: unavailable.product.status !== 'PUBLISHED' || !unavailable.product.isActive
        ? `${unavailable.product.title} is no longer available`
        : `Not enough stock for ${unavailable.product.title}`,
    });
  }

  const totalAmount = cartItems.reduce(
    (sum, item) => sum + Number(item.product.price) * item.quantity,
    0
  );

  const order = await prisma.$transaction(async (tx) => {
    for (const item of cartItems) {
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
      if (!updatedStock.count) {
        const error = new Error(`Not enough stock for ${item.product.title}`);
        error.status = 409;
        throw error;
      }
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
        totalAmount: String(totalAmount),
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

    for (const sellerId of new Set(cartItems.map((item) => item.product.sellerId))) {
      const summary = cartItems
        .filter((item) => item.product.sellerId === sellerId)
        .map((item) => `${item.product.title} × ${item.quantity}`)
        .join(', ');
      await notify(tx, sellerId, 'NEW_ORDER', 'New order', summary, 'sale', created.id);
    }

    await tx.cartItem.deleteMany({ where: { userId: req.user.id } });
    return created;
  });

  res.status(201).json({ order });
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
        },
      },
      address: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ orders });
}

// Seller: view incoming order items for products they sell.
async function mySales(req, res) {
  const items = await prisma.orderItem.findMany({
    where: { sellerId: req.user.id },
    include: {
      product: true,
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
  res.json({ items });
}

async function updateOrderStatus(req, res) {
  const { status } = req.body;
  if (!['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }
  const ownedItems = await prisma.orderItem.findMany({
    where: { orderId: req.params.id },
    select: { sellerId: true },
  });
  if (!ownedItems.length) return res.status(404).json({ error: 'Order not found' });
  if (ownedItems.some((item) => item.sellerId !== req.user.id)) {
    return res.status(403).json({ error: 'This order contains items from another seller' });
  }
  const order = await prisma.$transaction(async (tx) => {
    const items = await tx.orderItem.findMany({
      where: { orderId: req.params.id },
      include: { product: true },
    });
    for (const item of items) {
      if (!item.product.trackInventory) continue;
      if (item.status !== 'CANCELLED' && status === 'CANCELLED') {
        await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
      } else if (item.status === 'CANCELLED' && status !== 'CANCELLED') {
        const updatedStock = await tx.product.updateMany({
          where: { id: item.productId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (!updatedStock.count) {
          const error = new Error(`Not enough stock to reopen ${item.product.title}`);
          error.status = 409;
          throw error;
        }
      }
    }
    await tx.orderItem.updateMany({ where: { orderId: req.params.id }, data: { status } });
    return synchronizeOrderStatus(tx, req.params.id);
  });
  res.json({ order });
}

async function updateSaleStatus(req, res) {
  const { status } = req.body;
  if (!['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }
  const item = await prisma.orderItem.findFirst({
    where: { id: req.params.id, sellerId: req.user.id },
    include: { product: true },
  });
  if (!item) return res.status(404).json({ error: 'Sale not found' });
  const updated = await prisma.$transaction(async (tx) => {
    if (item.product.trackInventory && item.status !== 'CANCELLED' && status === 'CANCELLED') {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    } else if (item.product.trackInventory && item.status === 'CANCELLED' && status !== 'CANCELLED') {
      const updatedStock = await tx.product.updateMany({
        where: { id: item.productId, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (!updatedStock.count) {
        const error = new Error(`Not enough stock to reopen ${item.product.title}`);
        error.status = 409;
        throw error;
      }
    }
    const updatedItem = await tx.orderItem.update({
      where: { id: item.id },
      data: { status },
    });
    await synchronizeOrderStatus(tx, item.orderId);
    return updatedItem;
  });
  res.json({ item: updated });
}

async function synchronizeOrderStatus(tx, orderId) {
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: { status: true },
  });
  const status = deriveOrderStatus(items.map((item) => item.status));
  return tx.order.update({ where: { id: orderId }, data: { status } });
}

function deriveOrderStatus(statuses) {
  const activeStatuses = statuses.filter((status) => status !== 'CANCELLED');
  if (activeStatuses.length === 0) return 'CANCELLED';
  if (activeStatuses.some((status) => !orderStatusProgress.includes(status))) {
    throw new Error('An order item has an unsupported status');
  }
  return activeStatuses.reduce((leastAdvanced, status) => (
    orderStatusProgress.indexOf(status) < orderStatusProgress.indexOf(leastAdvanced)
      ? status
      : leastAdvanced
  ));
}

module.exports = { checkout, myAddresses, myOrders, mySales, updateOrderStatus, updateSaleStatus, deriveOrderStatus };
