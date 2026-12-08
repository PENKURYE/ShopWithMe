const router = require('express').Router();
const {
  checkout, myAddresses, myOrders, mySales, updateOrderStatus, updateSaleStatus, updateTracking, cancelOrderItem,
} = require('../controllers/orderController');
const { payOrder, paymentStatus, cancelOrder } = require('../controllers/paymentController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const { payLimit } = require('../middleware/limits');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.post('/checkout', asyncHandler(checkout));
router.get('/addresses', asyncHandler(myAddresses));
router.get('/mine', asyncHandler(myOrders));              // buyer view
router.get('/sales', requireSeller, asyncHandler(mySales)); // seller view
router.put('/sales/:id/status', requireSeller, asyncHandler(updateSaleStatus));
router.put('/:id/status', requireSeller, asyncHandler(updateOrderStatus));
router.put('/:id/tracking', requireSeller, asyncHandler(updateTracking));
router.post('/:id/pay', payLimit, asyncHandler(payOrder)); // buyer
router.get('/:id/payment', asyncHandler(paymentStatus)); // buyer
router.post('/:id/cancel', asyncHandler(cancelOrder)); // buyer, only while unpaid
router.patch('/items/:id/cancel', asyncHandler(cancelOrderItem)); // buyer

module.exports = router;
