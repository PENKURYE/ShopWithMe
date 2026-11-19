const router = require('express').Router();
const { getCart, addToCart, updateCartItem, removeCartItem } = require('../controllers/cartController');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.get('/', asyncHandler(getCart));
router.post('/', asyncHandler(addToCart));
router.put('/:id', asyncHandler(updateCartItem));
router.delete('/:id', asyncHandler(removeCartItem));

module.exports = router;
