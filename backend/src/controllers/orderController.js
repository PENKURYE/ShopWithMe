const prisma = require('../config/prisma');

// Buyer checkout: turns current cart into an order, snapshots prices, clears cart.
async function checkout(req, res) {
  const { addressId, shippingAddress: addressInput } = req.body;
  if (addressId && addressInput) {
    return res.status(400).json({ error: 'Provide either an addressId or a shippingAddress, not both' });
  }

  let shippingAddress = null;
  let savedAddress = null;
  if (addressId) {
    savedAddress = await prisma.address.findFirst({
      where: { id: addressId, userId: req.user.id },
    });
    if (!savedAddress) return res.status(404).json({ error: 'Shipping address not found' });
  } else {
    const validation = validateShippingAddress(addressInput);
    if (validation.error) return res.status(400).json({ error: validation.error });
    shippingAddress = validation.address;
  }

  const cartItems = await prisma.cartItem.findMany({
    where: { userId: req.user.id },
    include: { product: true },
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

    await tx.cartItem.deleteMany({ where: { userId: req.user.id } });
    return created;
  });

  res.status(201).json({ order });
}

function validateShippingAddress(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Shipping address is required' };
  }

  const requiredFields = {
    line1: 'Street address',
    city: 'City',
    country: 'Country',
    zip: 'Postal code',
  };
  const address = {};
  for (const [field, label] of Object.entries(requiredFields)) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      return { error: `${label} is required` };
    }
    if (input[field].trim().length > 160) return { error: `${label} must be 160 characters or fewer` };
    address[field] = input[field].trim();
  }

  for (const field of ['label', 'line2', 'state']) {
    if (input[field] !== undefined && input[field] !== null && typeof input[field] !== 'string') {
      return { error: `Invalid ${field}` };
    }
    const value = input[field]?.trim() || null;
    if (value && value.length > 160) return { error: `${field} must be 160 characters or fewer` };
    address[field] = value;
  }
  address.label = address.label || 'Home';

  return { address };
}

// Buyer: view their own order history.
async function myOrders(req, res) {
  const orders = await prisma.order.findMany({
    where: { buyerId: req.user.id },
    include: { items: { include: { product: true } }, address: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ orders });
}

// Seller: view incoming order items for products they sell.
async function mySales(req, res) {
  const items = await prisma.orderItem.findMany({
    where: { sellerId: req.user.id },
    include: { product: true, order: { include: { buyer: { select: { id: true, fullName: true, email: true } } } } },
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
    return tx.order.update({ where: { id: req.params.id }, data: { status } });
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
    const statuses = await tx.orderItem.findMany({
      where: { orderId: item.orderId },
      select: { status: true },
    });
    const remainingStatuses = statuses.map((orderItem) => orderItem.status).filter((value) => value !== 'CANCELLED');
    const orderStatus = remainingStatuses.length
      ? remainingStatuses.reduce((leastAdvanced, value) => (
        ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'].indexOf(value)
          < ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'].indexOf(leastAdvanced)
          ? value
          : leastAdvanced
      ))
      : 'CANCELLED';
    await tx.order.update({ where: { id: item.orderId }, data: { status: orderStatus } });
    return updatedItem;
  });
  res.json({ item: updated });
}

module.exports = { checkout, myOrders, mySales, updateOrderStatus, updateSaleStatus };
