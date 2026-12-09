// Product reviews. Only a buyer who received the product may write one, one per product, and may change or delete it.
const prisma = require('../config/prisma');

const REVIEW_MAX = 1000;

// Returns { data: { rating, comment } } with a trimmed comment (blank -> null), or { error, field }.
// packages/shared/src/reviews.js (reviewDraftError) has a copy; apps/mobile/test/reviews.test.js checks they agree.
function parseReview(body) {
  const { rating, comment = null } = body || {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: 'Choose a rating from 1 to 5 stars', field: 'rating' };
  if (comment !== null && typeof comment !== 'string') return { error: 'The review must be text', field: 'comment' };
  const text = (comment || '').trim();
  if (text.length > REVIEW_MAX) return { error: `The review must be ${REVIEW_MAX} characters or fewer`, field: 'comment' };
  return { data: { rating, comment: text || null } };
}

const findProduct = (id) => prisma.product.findFirst({ where: { id, status: 'PUBLISHED', isActive: true } });

// A delivered item of this product in one of the user's own orders, and not the product's seller.
async function canReview(userId, product) {
  if (product.sellerId === userId) return false;
  const item = await prisma.orderItem.findFirst({ where: { productId: product.id, status: 'DELIVERED', order: { buyerId: userId } } });
  return Boolean(item);
}

// Stamps within a second of each other come from one save.
const presentOwn = (review) => review && ({
  id: review.id,
  rating: review.rating,
  comment: review.comment,
  createdAt: review.createdAt,
  edited: Boolean(review.updatedAt) && review.updatedAt - review.createdAt > 1000,
  hidden: Boolean(review.hiddenAt),
});

const own = (productId, authorId) => ({ productId_authorId: { productId, authorId } });

async function myReview(req, res) {
  const product = await findProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const review = await prisma.review.findUnique({ where: own(product.id, req.user.id) });
  res.json({ canReview: await canReview(req.user.id, product), review: presentOwn(review) });
}

async function saveReview(req, res) {
  const product = await findProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const { data, error, field } = parseReview(req.body);
  if (error) return res.status(400).json({ error, field });
  if (!(await canReview(req.user.id, product))) {
    return res.status(403).json({ error: 'Only buyers who received this product can review it' });
  }
  try {
    const review = await prisma.review.create({ data: { ...data, productId: product.id, authorId: req.user.id } });
    return res.status(201).json({ review: presentOwn(review) });
  } catch (createError) {
    if (createError.code !== 'P2002') throw createError;
  }
  // Already reviewed, or a second tap won the race: change that review. Its hidden state stays.
  const review = await prisma.review.update({ where: own(product.id, req.user.id), data: { ...data, updatedAt: new Date() } });
  res.json({ review: presentOwn(review) });
}

async function deleteReview(req, res) {
  const product = await findProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const review = await prisma.review.findUnique({ where: own(product.id, req.user.id) });
  if (!review) return res.status(404).json({ error: 'Review not found' });
  await prisma.review.deleteMany({ where: { id: review.id } });
  res.status(204).send();
}

module.exports = { REVIEW_MAX, parseReview, canReview, myReview, saveReview, deleteReview };
