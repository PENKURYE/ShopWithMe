const prisma = require('../config/prisma');

// Buyer checkout: turns current cart into an order, snapshots prices, clears cart.
async function checkout(req, res) {
  const { addressId } = req.body;
  if (!addressId) return res.status(400).json({ error: 'addressId is required' });

  const cartItems = await prisma.cartItem.findMany({
    where: { userId: req.user.id },
    include: { product: true },
  });
  if (cartItems.length === 0) return res.status(400).json({ error: 'Cart is empty' });

  const totalAmount = cartItems.reduce(
    (sum, item) => sum + Number(item.product.price) * item.quantity,
    0
  );

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        buyerId: req.user.id,
        addressId,
        totalAmount,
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
    include: { product: true, order: { include: { buyer: { select: { fullName: true, email: true } } } } },
    orderBy: { id: 'desc' },
  });
  res.json({ items });
}

async function updateOrderStatus(req, res) {
  const { status } = req.body;
  const order = await prisma.order.update({
    where: { id: req.params.id },
    data: { status },
  });
  res.json({ order });
}

module.exports = { checkout, myOrders, mySales, updateOrderStatus };
