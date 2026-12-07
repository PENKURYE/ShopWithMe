const router = require('express').Router();
const {
  checkout, myAddresses, myOrders, mySales, updateOrderStatus, updateSaleStatus, updateTracking, cancelOrderItem,
} = require('../controllers/orderController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.post('/checkout', asyncHandler(checkout));
router.get('/addresses', asyncHandler(myAddresses));
router.get('/mine', asyncHandler(myOrders));              // buyer view
router.get('/sales', requireSeller, asyncHandler(mySales)); // seller view
router.put('/sales/:id/status', requireSeller, asyncHandler(updateSaleStatus));
router.put('/:id/status', requireSeller, asyncHandler(updateOrderStatus));
router.put('/:id/tracking', requireSeller, asyncHandler(updateTracking));
router.patch('/items/:id/cancel', asyncHandler(cancelOrderItem)); // buyer

module.exports = router;
