const router = require('express').Router();
const { checkout, myOrders, mySales, updateOrderStatus } = require('../controllers/orderController');
const { requireAuth, requireSeller } = require('../middleware/auth');

router.use(requireAuth);
router.post('/checkout', checkout);
router.get('/mine', myOrders);              // buyer view
router.get('/sales', requireSeller, mySales); // seller view
router.put('/:id/status', requireSeller, updateOrderStatus);

module.exports = router;
