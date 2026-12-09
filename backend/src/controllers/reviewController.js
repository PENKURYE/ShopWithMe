// Product reviews. Only a buyer who received the product may write one, one per product, and may change or delete it.
const prisma = require('../config/prisma');
const { paging } = require('../utils/catalogQuery');
const { audit } = require('../utils/moduleEvents');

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
  // Deleting and writing it again would make a hidden review public again.
  if (review.hiddenAt) return res.status(409).json({ error: 'The shop hid this review, so it cannot be deleted' });
  await prisma.review.deleteMany({ where: { id: review.id } });
  res.status(204).send();
}

// groupBy({ by: ['rating'], _count: true }) rows -> { average (1 decimal, null when none), count, stars: { 1..5: count } }.
function reviewSummary(groups) {
  const stars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const { rating, _count } of groups) stars[rating] = _count;
  const count = Object.values(stars).reduce((sum, n) => sum + n, 0);
  const total = Object.entries(stars).reduce((sum, [rating, n]) => sum + rating * n, 0);
  return { average: count ? Math.round((total / count) * 10) / 10 : null, count, stars };
}

// Public. The shop owner (optionalAuth sets req.user) also gets hidden reviews, marked hidden; the summary never counts them.
async function listReviews(req, res) {
  const product = await findProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const isOwner = Boolean(req.user) && Boolean((await prisma.user.findUnique({ where: { id: req.user.id }, select: { isAdmin: true } }))?.isAdmin);
  const { page, pageSize, skip } = paging(req.query || {}, 10);
  const visible = { productId: product.id, hiddenAt: null };
  const where = isOwner ? { productId: product.id } : visible;
  const [rows, total, groups] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
      select: { id: true, rating: true, comment: true, createdAt: true, updatedAt: true, hiddenAt: true, author: { select: { fullName: true } } },
    }),
    prisma.review.count({ where }),
    prisma.review.groupBy({ by: ['rating'], where: visible, _count: true }),
  ]);
  const reviews = rows.map(({ author, hiddenAt, ...review }) => ({
    ...presentOwn({ ...review, hiddenAt }),
    // First name only; null when there is none, and the apps say "Buyer".
    name: (author?.fullName || '').trim().split(/\s+/)[0] || null,
  })).map(({ hidden, ...review }) => (isOwner ? { ...review, hidden } : review));
  res.json({ summary: reviewSummary(groups), reviews, page, pageSize, total });
}

// Shop owner only (adminRoutes). Hiding isn't an edit, so updatedAt is kept.
async function hideReview(req, res) {
  const { hidden } = req.body || {};
  if (typeof hidden !== 'boolean') return res.status(400).json({ error: 'hidden must be true or false', field: 'hidden' });
  const review = await prisma.review.findUnique({ where: { id: req.params.id } });
  if (!review) return res.status(404).json({ error: 'Review not found' });
  const updated = await prisma.review.update({
    where: { id: review.id },
    data: { hiddenAt: hidden ? review.hiddenAt || new Date() : null, updatedAt: review.updatedAt },
  });
  await audit(prisma, req.user.id, 'REVIEW', review.id, hidden ? 'HIDDEN' : 'SHOWN');
  res.json({ review: presentOwn(updated) });
}

module.exports = { REVIEW_MAX, parseReview, canReview, reviewSummary, myReview, saveReview, deleteReview, listReviews, hideReview };
