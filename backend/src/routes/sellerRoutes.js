const router = require('express').Router();
const { becomeSeller, getMyStore, updateStore } = require('../controllers/sellerController');
const { requireAuth, requireSeller } = require('../middleware/auth');

// Any logged-in buyer can opt in to become a seller.
router.post('/become', requireAuth, becomeSeller);

// These require an existing seller profile.
router.get('/me', requireAuth, requireSeller, getMyStore);
router.put('/me', requireAuth, requireSeller, updateStore);

module.exports = router;
