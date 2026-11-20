const prisma = require('../config/prisma');
const { signToken } = require('../utils/auth');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { uploadDirectory } = require('../middleware/upload');

async function becomeSeller(req, res) {
  const { storeName, description, logoUrl } = req.body;
  if (typeof storeName !== 'string' || !storeName.trim() || storeName.length > 120) {
    return res.status(400).json({ error: 'Store name is required and must be 120 characters or fewer' });
  }
  if (description != null && (typeof description !== 'string' || description.length > 3000)) {
    return res.status(400).json({ error: 'Store description must be text and 3,000 characters or fewer' });
  }
  if (logoUrl != null && (typeof logoUrl !== 'string' || logoUrl.length > 2048)) {
    return res.status(400).json({ error: 'Store logo URL must be text and 2,048 characters or fewer' });
  }

  const existingProfile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
  if (existingProfile) return res.status(409).json({ error: 'Seller profile already exists' });

  const user = await prisma.$transaction(async (tx) => {
    await tx.sellerProfile.create({
      data: {
        userId: req.user.id,
        storeName: storeName.trim(),
        description: description?.trim() || null,
        logoUrl: logoUrl || null,
      },
    });
    return tx.user.update({ where: { id: req.user.id }, data: { isSeller: true } });
  });

  res.status(201).json({ token: signToken(user), message: 'Seller profile created' });
}

async function getMyStore(req, res) {
  const profile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
  if (!profile) return res.status(404).json({ error: 'Seller profile not found' });
  const products = await prisma.product.findMany({
    where: { sellerId: req.user.id },
    include: { category: true },
    orderBy: { updatedAt: 'desc' },
  });
  res.json({ profile, products: products.map(presentProduct) });
}

async function updateStore(req, res) {
  const fields = [
    'storeName', 'description', 'logoUrl', 'bannerUrl', 'contactEmail', 'contactPhone',
    'addressLine1', 'addressLine2', 'city', 'state', 'country', 'postalCode',
  ];
  const data = Object.fromEntries(
    Object.entries(req.body).filter(([key]) => fields.includes(key))
  );
  const maxLengths = {
    storeName: 120, description: 3000, logoUrl: 2048, bannerUrl: 2048,
    contactEmail: 254, contactPhone: 50, addressLine1: 200, addressLine2: 200,
    city: 100, state: 100, country: 100, postalCode: 30,
  };
  for (const [key, value] of Object.entries(data)) {
    if (value != null && typeof value !== 'string') {
      return res.status(400).json({ error: `${key} must be text` });
    }
    if (typeof value === 'string' && value.length > maxLengths[key]) {
      return res.status(400).json({ error: `${key} must be ${maxLengths[key]} characters or fewer` });
    }
    if (typeof value === 'string') data[key] = value.trim() || (key === 'storeName' ? '' : null);
  }
  if (data.storeName !== undefined && !data.storeName) {
    return res.status(400).json({ error: 'Store name is required' });
  }
  const profile = await prisma.sellerProfile.update({
    where: { userId: req.user.id },
    data,
  });
  res.json({ profile });
}

async function getDashboard(req, res) {
  const [products, items] = await Promise.all([
    prisma.product.findMany({ where: { sellerId: req.user.id }, include: { category: true } }),
    prisma.orderItem.findMany({
      where: { sellerId: req.user.id },
      include: {
        product: { select: { id: true, title: true, images: true, stock: true } },
        order: { include: { buyer: { select: { id: true, fullName: true } } } },
      },
      orderBy: { order: { createdAt: 'desc' } },
    }),
  ]);
  const activeItems = items.filter((item) => item.status !== 'CANCELLED' && item.order.status !== 'CANCELLED');
  const orderIds = [...new Set(items.map((item) => item.orderId))];
  const bestSelling = new Map();
  for (const item of activeItems) {
    const aggregate = bestSelling.get(item.productId) || {
      productId: item.productId,
      title: item.product.title,
      images: parseImages(item.product.images),
      unitsSold: 0,
      revenue: 0,
    };
    aggregate.unitsSold += item.quantity;
    aggregate.revenue += Number(item.unitPrice) * item.quantity;
    bestSelling.set(item.productId, aggregate);
  }

  const now = new Date();
  const salesOverview = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return { month: date.toLocaleString('en', { month: 'short' }), revenue: 0 };
  });
  for (const item of activeItems) {
    const date = new Date(item.order.createdAt);
    const index = (date.getFullYear() - (now.getFullYear())) * 12 + date.getMonth() - now.getMonth() + 5;
    if (index >= 0 && index < salesOverview.length) {
      salesOverview[index].revenue += Number(item.unitPrice) * item.quantity;
    }
  }

  const recentOrders = [];
  for (const item of items) {
    if (recentOrders.some((order) => order.id === item.orderId)) continue;
    recentOrders.push({
      id: item.orderId,
      createdAt: item.order.createdAt,
      status: item.order.status,
      buyer: item.order.buyer.fullName,
      itemCount: items.filter((orderItem) => orderItem.orderId === item.orderId)
        .reduce((sum, orderItem) => sum + orderItem.quantity, 0),
      amount: items.filter((orderItem) => orderItem.orderId === item.orderId)
        .reduce((sum, orderItem) => sum + Number(orderItem.unitPrice) * orderItem.quantity, 0),
    });
    if (recentOrders.length === 5) break;
  }

  const lowStock = products.filter(
    (product) => product.trackInventory && product.stock <= product.lowStockThreshold
  );
  res.json({
    stats: {
      totalProducts: products.length,
      publishedProducts: products.filter((product) => product.status === 'PUBLISHED').length,
      pendingProducts: products.filter((product) => product.status === 'DRAFT').length,
      totalOrders: orderIds.length,
      totalSales: activeItems.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0),
      lowStockProducts: lowStock.length,
    },
    recentOrders,
    bestSelling: [...bestSelling.values()].sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 5),
    lowStock: lowStock.slice(0, 8).map((product) => ({
      id: product.id,
      title: product.title,
      stock: product.stock,
      lowStockThreshold: product.lowStockThreshold,
    })),
    salesOverview,
  });
}

async function getCategories(req, res) {
  const categories = await prisma.category.findMany({
    include: { _count: { select: { products: { where: { sellerId: req.user.id } } } } },
    orderBy: { name: 'asc' },
  });
  res.json({
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      productCount: category._count.products,
    })),
  });
}

async function uploadImages(req, res) {
  if (!req.files?.length) return res.status(400).json({ error: 'Choose at least one image to upload' });
  const invalidFile = req.files.find((file) => !matchesImageSignature(file.buffer, file.mimetype));
  if (invalidFile) {
    return res.status(400).json({ error: `${invalidFile.originalname} does not match an allowed image type` });
  }

  await fs.promises.mkdir(uploadDirectory, { recursive: true });
  const savedPaths = [];
  const extensionByMime = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const filenames = [];
  try {
    for (const file of req.files) {
      const filename = `${crypto.randomUUID()}.${extensionByMime[file.mimetype]}`;
      const filePath = path.join(uploadDirectory, filename);
      await fs.promises.writeFile(filePath, file.buffer, { flag: 'wx' });
      filenames.push(filename);
      savedPaths.push(filePath);
    }
  } catch (error) {
    await Promise.all(savedPaths.map((filePath) => fs.promises.unlink(filePath).catch((unlinkError) => {
      if (unlinkError.code !== 'ENOENT') throw unlinkError;
    })));
    throw error;
  }

  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.status(201).json({
    images: filenames.map((filename) => `${baseUrl}/uploads/${encodeURIComponent(filename)}`),
  });
}

function matchesImageSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimeType === 'image/jpeg') return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/webp') return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mimeType === 'image/gif') return ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6));
  return false;
}

function parseImages(value) {
  try {
    const images = JSON.parse(value || '[]');
    return Array.isArray(images) ? images : [];
  } catch {
    return [];
  }
}

function presentProduct(product) {
  return { ...product, images: parseImages(product.images) };
}

module.exports = {
  becomeSeller, getMyStore, updateStore, getDashboard, getCategories, uploadImages,
  matchesImageSignature,
};
