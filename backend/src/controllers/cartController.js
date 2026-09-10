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
  const item = await prisma.cartItem.upsert({
    where: { userId_productId: { userId: req.user.id, productId } },
    update: { quantity: { increment: quantity } },
    create: { userId: req.user.id, productId, quantity },
  });
  res.status(201).json({ item });
}

async function updateCartItem(req, res) {
  const { quantity } = req.body;
  const item = await prisma.cartItem.update({
    where: { id: req.params.id },
    data: { quantity },
  });
  res.json({ item });
}

async function removeCartItem(req, res) {
  await prisma.cartItem.delete({ where: { id: req.params.id } });
  res.status(204).send();
}

module.exports = { getCart, addToCart, updateCartItem, removeCartItem };
