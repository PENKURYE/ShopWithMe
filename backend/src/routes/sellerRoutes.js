const router = require('express').Router();
const {
  becomeSeller, getMyStore, updateStore, getDashboard,
  getCategories, uploadImages,
} = require('../controllers/sellerController');
const { requireAuth, requireSeller } = require('../middleware/auth');
const { upload, khqrUpload } = require('../middleware/upload');
const { currentPasswordLimit } = require('../middleware/limits');
const asyncHandler = require('../middleware/asyncHandler');
const { listSellerProducts, getSellerProduct } = require('../controllers/productController');
const { getPayoutDetails, savePayoutDetails, getKhqr, getEarnings } = require('../controllers/payoutController');

// Any logged-in buyer can opt in to become a seller.
router.post('/become', requireAuth, asyncHandler(becomeSeller));

// These require an existing seller profile.
router.get('/me', requireAuth, requireSeller, asyncHandler(getMyStore));
router.put('/me', requireAuth, requireSeller, asyncHandler(updateStore));
router.get('/dashboard', requireAuth, requireSeller, asyncHandler(getDashboard));
router.get('/products', requireAuth, requireSeller, asyncHandler(listSellerProducts));
router.get('/products/:id', requireAuth, requireSeller, asyncHandler(getSellerProduct));
router.get('/categories', requireAuth, requireSeller, asyncHandler(getCategories));
router.post('/images', requireAuth, requireSeller, upload.array('images', 10), asyncHandler(uploadImages));
router.get('/earnings', requireAuth, requireSeller, asyncHandler(getEarnings));
router.get('/payout-details', requireAuth, requireSeller, asyncHandler(getPayoutDetails));
router.put('/payout-details', requireAuth, requireSeller, currentPasswordLimit, khqrUpload.single('khqr'), asyncHandler(savePayoutDetails));
router.get('/payout-details/khqr', requireAuth, requireSeller, asyncHandler(getKhqr));

module.exports = router;
