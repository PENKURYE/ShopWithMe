const router = require('express').Router();
const {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} = require('../controllers/productController');
const { requireAuth, requireSeller } = require('../middleware/auth');

// Public marketplace browsing
router.get('/', listProducts);
router.get('/:id', getProduct);

// Seller-only management of their own listings
router.post('/', requireAuth, requireSeller, createProduct);
router.put('/:id', requireAuth, requireSeller, updateProduct);
router.delete('/:id', requireAuth, requireSeller, deleteProduct);

module.exports = router;
