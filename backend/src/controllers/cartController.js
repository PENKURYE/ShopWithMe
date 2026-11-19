const prisma = require('../config/prisma');

async function getCart(req, res) {
  const items = await prisma.cartItem.findMany({
    where: { userId: req.user.id },
    include: { product: true },
  });
  res.json({ items });
}

async function addToCart(req, res) {
  const { productId, quantity = 1 } = req.body;
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'Quantity must be a positive whole number' });
  }
  const item = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, status: 'PUBLISHED', isActive: true },
    });
    if (!product) {
      const error = new Error('Product not found');
      error.status = 404;
      throw error;
    }

    const existing = await tx.cartItem.findUnique({
      where: { userId_productId: { userId: req.user.id, productId } },
    });
    const updatedQuantity = (existing?.quantity || 0) + quantity;
    if (product.trackInventory && product.stock < updatedQuantity) {
      const error = new Error('Not enough stock available');
      error.status = 409;
      throw error;
    }

    return tx.cartItem.upsert({
      where: { userId_productId: { userId: req.user.id, productId } },
      update: { quantity: updatedQuantity },
      create: { userId: req.user.id, productId, quantity },
    });
  });
  res.status(201).json({ item });
}

async function updateCartItem(req, res) {
  const { quantity } = req.body;
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'Quantity must be a positive whole number' });
  }
  const existing = await prisma.cartItem.findFirst({
    where: { id: req.params.id, userId: req.user.id },
    include: { product: true },
  });
  if (!existing) return res.status(404).json({ error: 'Cart item not found' });
  if (existing.product.trackInventory && existing.product.stock < quantity) {
    return res.status(409).json({ error: 'Not enough stock available' });
  }
  const item = await prisma.cartItem.update({
    where: { id: existing.id },
    data: { quantity },
  });
  res.json({ item });
}

async function removeCartItem(req, res) {
  const result = await prisma.cartItem.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
  if (!result.count) return res.status(404).json({ error: 'Cart item not found' });
  res.status(204).send();
}

module.exports = { getCart, addToCart, updateCartItem, removeCartItem };
