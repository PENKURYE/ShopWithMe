const router = require('express').Router();
const {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  listCategories,
} = require('../controllers/productController');
const { myReview, saveReview, deleteReview, listReviews } = require('../controllers/reviewController');
const { requireAuth, optionalAuth, requireSeller } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

// Public marketplace browsing
router.get('/categories', asyncHandler(listCategories));
router.get('/', asyncHandler(listProducts));
router.get('/:id', asyncHandler(getProduct));

// Reviews: anyone may read; the shop owner also sees hidden ones
router.get('/:id/reviews', optionalAuth, asyncHandler(listReviews));

// The signed-in user's own review of a product
router.get('/:id/reviews/mine', requireAuth, asyncHandler(myReview));
router.put('/:id/reviews/mine', requireAuth, asyncHandler(saveReview));
router.delete('/:id/reviews/mine', requireAuth, asyncHandler(deleteReview));

// Seller-only management of their own listings
router.post('/', requireAuth, requireSeller, asyncHandler(createProduct));
router.put('/:id', requireAuth, requireSeller, asyncHandler(updateProduct));
router.delete('/:id', requireAuth, requireSeller, asyncHandler(deleteProduct));

module.exports = router;
