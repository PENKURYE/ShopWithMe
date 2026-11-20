const router = require('express').Router();
const {
  listMyWarranties,
  listSellerPolicies,
  savePolicy,
  listSellerClaims,
  submitClaim,
  updateClaim,
  cancelClaim,
} = require('../controllers/warrantyController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.get('/mine', asyncHandler(listMyWarranties));
router.post('/entitlements/:entitlementId/claims', asyncHandler(submitClaim));
router.patch('/claims/:id/cancel', asyncHandler(cancelClaim));
router.get('/seller/policies', requireSeller, asyncHandler(listSellerPolicies));
router.put('/seller/products/:productId/policy', requireSeller, asyncHandler(savePolicy));
router.get('/seller/claims', requireSeller, asyncHandler(listSellerClaims));
router.patch('/seller/claims/:id', requireSeller, asyncHandler(updateClaim));

module.exports = router;
