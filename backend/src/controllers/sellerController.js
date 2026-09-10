const prisma = require('../config/prisma');
const { signToken } = require('../utils/auth');

// Turns a buyer account into a seller-enabled account by creating a SellerProfile.
// Returns a fresh token because isSeller is embedded in the JWT payload.
async function becomeSeller(req, res) {
  const { storeName, description, logoUrl } = req.body;
  if (!storeName) return res.status(400).json({ error: 'storeName is required' });

  const existingProfile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
  if (existingProfile) {
    return res.status(409).json({ error: 'Seller profile already exists' });
  }

  await prisma.sellerProfile.create({
    data: { userId: req.user.id, storeName, description, logoUrl },
  });

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { isSeller: true },
  });

  const token = signToken(user);
  res.status(201).json({ token, message: 'Seller profile created' });
}

async function getMyStore(req, res) {
  const profile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
  const products = await prisma.product.findMany({ where: { sellerId: req.user.id } });
  res.json({ profile, products });
}

async function updateStore(req, res) {
  const { storeName, description, logoUrl } = req.body;
  const profile = await prisma.sellerProfile.update({
    where: { userId: req.user.id },
    data: { storeName, description, logoUrl },
  });
  res.json({ profile });
}

module.exports = { becomeSeller, getMyStore, updateStore };
