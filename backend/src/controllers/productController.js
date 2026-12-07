const prisma = require('../config/prisma');

const productStatuses = ['DRAFT', 'PUBLISHED', 'UNPUBLISHED'];
const productSorts = {
  createdAt: { createdAt: 'desc' },
  name: { title: 'asc' },
  price: { price: 'asc' },
  stock: { stock: 'asc' },
};

function parseImages(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const images = JSON.parse(value);
    return Array.isArray(images) ? images : [];
  } catch {
    return [];
  }
}

function presentProduct(product) {
  return { ...product, images: parseImages(product.images) };
}

// Public marketplace feed (buyer side): search, filter by category, pagination.
async function listProducts(req, res) {
  const { q, categoryId } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const take = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20)); // Prisma reads a negative take as "from the end"
  const skip = (page - 1) * take;

  const where = {
    status: 'PUBLISHED',
    isActive: true,
    ...(categoryId ? { categoryId } : {}),
    ...(q ? { title: { contains: q } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      take,
      skip,
      orderBy: { createdAt: 'desc' },
      include: {
        seller: {
          select: {
            id: true,
            fullName: true,
            sellerProfile: {
              select: { storeName: true, description: true, logoUrl: true, bannerUrl: true, rating: true },
            },
          },
        },
        category: true,
      },
    }),
    prisma.product.count({ where }),
  ]);

  // Convert images JSON string back to array for each product
  res.json({ items: items.map(presentProduct), total, page, pageSize: take });
}

async function listCategories(req, res) {
  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
  res.json({ categories });
}

async function getProduct(req, res) {
  const product = await prisma.product.findFirst({
    where: { id: req.params.id, status: 'PUBLISHED', isActive: true },
    include: {
      seller: {
        select: {
          id: true,
          fullName: true,
          sellerProfile: {
            select: { storeName: true, description: true, logoUrl: true, bannerUrl: true, rating: true },
          },
        },
      },
      category: true,
      warrantyPolicy: {
        select: {
          enabled: true,
          type: true,
          durationValue: true,
          durationUnit: true,
          coverage: true,
          exclusions: true,
        },
      },
    },
  });
  if (!product) return res.status(404).json({ error: 'Product not found' });

  res.json({ product: presentProduct(product) });
}

// Seller-only: create/update/delete their own listings.
async function createProduct(req, res) {
  const {
    title, description, sku, brand, price, originalPrice, stock = 0,
    lowStockThreshold = 5, trackInventory = true, images = [], categoryId,
    status = 'PUBLISHED',
  } = req.body;
  const validationError = validateProduct({
    title, description, sku, brand, price, originalPrice, stock, lowStockThreshold,
    trackInventory, categoryId, images, status,
  });
  if (validationError) return res.status(400).json({ error: validationError });

  try {
    const product = await prisma.product.create({
      data: {
        title: title.trim(),
        description: description.trim(),
        sku: sku?.trim() || null,
        brand: brand?.trim() || null,
        price: String(price),
        originalPrice: originalPrice == null || originalPrice === '' ? null : String(originalPrice),
        stock: Number(stock),
        lowStockThreshold: Number(lowStockThreshold),
        trackInventory: Boolean(trackInventory),
        images: JSON.stringify(images),
        status,
        isActive: status === 'PUBLISHED',
        categoryId: categoryId || null,
        sellerId: req.user.id,
      },
    });
    res.status(201).json({ product: presentProduct(product) });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'That SKU is already used by one of your products' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'Select a valid category' });
    throw error;
  }
}

async function updateProduct(req, res) {
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  if (existing.sellerId !== req.user.id) return res.status(403).json({ error: 'Not your product' });

  const allowedFields = [
    'title', 'description', 'sku', 'brand', 'price', 'originalPrice', 'stock',
    'lowStockThreshold', 'trackInventory', 'images', 'categoryId', 'status',
  ];
  const input = Object.fromEntries(
    Object.entries(req.body).filter(([key]) => allowedFields.includes(key))
  );
  const validationError = validateProduct({
    title: input.title ?? existing.title,
    description: input.description ?? existing.description,
    sku: input.sku === undefined ? existing.sku : input.sku,
    brand: input.brand === undefined ? existing.brand : input.brand,
    categoryId: input.categoryId === undefined ? existing.categoryId : input.categoryId,
    price: input.price ?? existing.price,
    originalPrice: input.originalPrice === undefined ? existing.originalPrice : input.originalPrice,
    stock: input.stock ?? existing.stock,
    lowStockThreshold: input.lowStockThreshold ?? existing.lowStockThreshold,
    trackInventory: input.trackInventory ?? existing.trackInventory,
    images: input.images === undefined ? parseImages(existing.images) : input.images,
    status: input.status ?? existing.status,
  });
  if (validationError) return res.status(400).json({ error: validationError });

  const updateData = { ...input };
  if (input.images !== undefined) updateData.images = JSON.stringify(input.images);
  if (input.price !== undefined) updateData.price = String(input.price);
  if (input.originalPrice !== undefined) {
    updateData.originalPrice = input.originalPrice === '' || input.originalPrice == null
      ? null
      : String(input.originalPrice);
  }
  if (input.sku !== undefined) updateData.sku = (input.sku || '').trim() || null;
  if (input.brand !== undefined) updateData.brand = (input.brand || '').trim() || null;
  if (input.title !== undefined) updateData.title = input.title.trim();
  if (input.description !== undefined) updateData.description = input.description.trim();
  if (input.categoryId !== undefined) updateData.categoryId = input.categoryId || null;
  if (input.status !== undefined) updateData.isActive = input.status === 'PUBLISHED';

  try {
    const product = await prisma.product.update({
      where: { id: req.params.id },
      data: updateData,
    });
    res.json({ product: presentProduct(product) });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'That SKU is already used by one of your products' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'Select a valid category' });
    throw error;
  }
}

async function deleteProduct(req, res) {
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  if (existing.sellerId !== req.user.id) return res.status(403).json({ error: 'Not your product' });

  try {
    await prisma.product.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (error) {
    // PG 18+ reports ON DELETE RESTRICT as SQLSTATE 23001, which Prisma 5 doesn't map to P2003.
    if (error.code === 'P2003' || /\b23001\b/.test(error.message || '')) {
      return res.status(409).json({ error: 'This product has order history and cannot be deleted. Unpublish it instead.' });
    }
    throw error;
  }
}

async function listSellerProducts(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 10));
  const sort = productSorts[req.query.sort] || productSorts.createdAt;
  const where = {
    sellerId: req.user.id,
    ...(req.query.status && productStatuses.includes(req.query.status) ? { status: req.query.status } : {}),
    ...(req.query.categoryId ? { categoryId: req.query.categoryId } : {}),
    ...(req.query.q ? {
      OR: [
        { title: { contains: String(req.query.q) } },
        { sku: { contains: String(req.query.q) } },
      ],
    } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { category: true },
      orderBy: sort,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);
  res.json({ items: items.map(presentProduct), total, page, pageSize });
}

async function getSellerProduct(req, res) {
  const product = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: req.user.id },
    include: { category: true },
  });
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json({ product: presentProduct(product) });
}

function validateProduct(product) {
  if (typeof product.title !== 'string' || !product.title.trim()) return 'Product name is required';
  if (product.title.length > 160) return 'Product name must be 160 characters or fewer';
  if (typeof product.description !== 'string' || !product.description.trim()) return 'Description is required';
  if (product.description.length > 5000) return 'Description must be 5,000 characters or fewer';
  if (!['string', 'number'].includes(typeof product.price)
    || !Number.isFinite(Number(product.price)) || Number(product.price) <= 0) {
    return 'Selling price must be greater than zero';
  }
  if (product.sku !== undefined && product.sku !== null && (typeof product.sku !== 'string' || product.sku.length > 80)) {
    return 'SKU must be text and 80 characters or fewer';
  }
  if (product.brand !== undefined && product.brand !== null && (typeof product.brand !== 'string' || product.brand.length > 100)) {
    return 'Brand must be text and 100 characters or fewer';
  }
  if (product.categoryId !== undefined && product.categoryId !== null && typeof product.categoryId !== 'string') {
    return 'Select a valid category';
  }
  if (product.originalPrice !== null && product.originalPrice !== '' && product.originalPrice !== undefined
    && (!['string', 'number'].includes(typeof product.originalPrice)
      || !Number.isFinite(Number(product.originalPrice)) || Number(product.originalPrice) <= 0)) {
    return 'Original price must be greater than zero';
  }
  if (!['string', 'number'].includes(typeof product.stock)
    || !Number.isInteger(Number(product.stock)) || Number(product.stock) < 0) return 'Stock must be a non-negative whole number';
  if (!['string', 'number'].includes(typeof product.lowStockThreshold)
    || !Number.isInteger(Number(product.lowStockThreshold)) || Number(product.lowStockThreshold) < 0) {
    return 'Low stock threshold must be a non-negative whole number';
  }
  if (product.trackInventory !== undefined && typeof product.trackInventory !== 'boolean') return 'Inventory tracking must be true or false';
  if (!Array.isArray(product.images) || product.images.length > 10
    || product.images.some((image) => typeof image !== 'string' || image.length > 2048)) {
    return 'Provide up to 10 valid image URLs';
  }
  if (!productStatuses.includes(product.status)) return 'Status must be Draft, Published, or Unpublished';
  return null;
}

module.exports = {
  listProducts, listCategories, getProduct, createProduct, updateProduct, deleteProduct,
  listSellerProducts, getSellerProduct,
};