const router = require('express').Router();
const {
  listMyRefunds,
  requestRefund,
  listSellerRefunds,
  updateRefund,
  cancelRefund,
  processRefund,
} = require('../controllers/refundController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.get('/mine', asyncHandler(listMyRefunds));
router.post('/', asyncHandler(requestRefund));
router.patch('/:id/cancel', asyncHandler(cancelRefund));
router.get('/seller', requireSeller, asyncHandler(listSellerRefunds));
router.patch('/seller/:id', requireSeller, asyncHandler(updateRefund));
router.post('/seller/:id/process', requireSeller, asyncHandler(processRefund));

module.exports = router;
