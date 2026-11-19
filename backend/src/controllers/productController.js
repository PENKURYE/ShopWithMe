const prisma = require('../config/prisma');

// Public marketplace feed (buyer side): search, filter by category, pagination.
async function listProducts(req, res) {
  const { q, categoryId, page = 1, pageSize = 20 } = req.query;
  const take = Math.min(Number(pageSize), 50);
  const skip = (Number(page) - 1) * take;

  const where = {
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
      include: { seller: { select: { id: true, fullName: true, sellerProfile: true } }, category: true },
    }),
    prisma.product.count({ where }),
  ]);

  // Convert images JSON string back to array for each product
  const productsWithImages = items.map(item => ({
    ...item,
    images: item.images ? JSON.parse(item.images) : []
  }));

  res.json({ items: productsWithImages, total, page: Number(page), pageSize: take });
}

async function getProduct(req, res) {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: {
      seller: { select: { id: true, fullName: true, sellerProfile: true } },
      category: true,
      reviews: { include: { author: { select: { fullName: true } } } },
    },
  });
  if (!product) return res.status(404).json({ error: 'Product not found' });

  // Convert images JSON string back to array
  const productWithImages = {
    ...product,
    images: product.images ? JSON.parse(product.images) : []
  };

  res.json({ product: productWithImages });
}

// Seller-only: create/update/delete their own listings.
async function createProduct(req, res) {
  const { title, description, price, stock, images = [], categoryId } = req.body;
  if (!title || !description || price == null) {
    return res.status(400).json({ error: 'title, description and price are required' });
  }

  // Convert images array to JSON string for SQLite storage
  const imagesJson = JSON.stringify(images);

  // Build create data, conditionally including categoryId if provided
  const data = {
    title: title,
    description: description,
    price: price,
    stock: stock || 0,
    images: imagesJson,
    sellerId: req.user.id
  };

  // Only include categoryId if it was provided in the request
  if (categoryId !== undefined) {
    data.categoryId = categoryId;
  }

  const product = await prisma.product.create({
    data: data,
  });
  res.status(201).json({ product });
}

async function updateProduct(req, res) {
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  if (existing.sellerId !== req.user.id) return res.status(403).json({ error: 'Not your product' });

  // Handle images field: convert array to JSON string if present
  const updateData = {...req.body};
  if (updateData.images !== undefined) {
    if (Array.isArray(updateData.images)) {
      updateData.images = JSON.stringify(updateData.images);
    }
    // If it's already a string, leave it as is (assuming it's already JSON)
  }

  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: updateData,
  });
  res.json({ product });
}

async function deleteProduct(req, res) {
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  if (existing.sellerId !== req.user.id) return res.status(403).json({ error: 'Not your product' });

  await prisma.product.delete({ where: { id: req.params.id } });
  res.status(204).send();
}

module.exports = { listProducts, getProduct, createProduct, updateProduct, deleteProduct };