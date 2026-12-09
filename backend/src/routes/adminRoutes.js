const router = require('express').Router();
const { getPayments, createPayout, getSellerKhqr, retryRefund, finishRefundByHand, solvePayment } = require('../controllers/adminController');
const { hideReview } = require('../controllers/reviewController');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth, requireAdmin);
router.get('/payments', asyncHandler(getPayments));
router.post('/payouts', asyncHandler(createPayout));
router.get('/sellers/:id/khqr', asyncHandler(getSellerKhqr));
router.post('/refunds/:id/retry', asyncHandler(retryRefund));
router.post('/refunds/:id/done', asyncHandler(finishRefundByHand));
router.post('/payments/:id/done', asyncHandler(solvePayment));
router.patch('/reviews/:id', asyncHandler(hideReview));

module.exports = router;
