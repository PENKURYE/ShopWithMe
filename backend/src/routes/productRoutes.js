const router = require('express').Router();
const {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  listCategories,
} = require('../controllers/productController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

// Public marketplace browsing
router.get('/categories', asyncHandler(listCategories));
router.get('/', asyncHandler(listProducts));
router.get('/:id', asyncHandler(getProduct));

// Seller-only management of their own listings
router.post('/', requireAuth, requireSeller, asyncHandler(createProduct));
router.put('/:id', requireAuth, requireSeller, asyncHandler(updateProduct));
router.delete('/:id', requireAuth, requireSeller, asyncHandler(deleteProduct));

module.exports = router;
