const router = require('express').Router();
const { createAddress, updateAddress, setDefaultAddress, archiveAddress } = require('../controllers/addressController');
// The list handler is shared with the older GET /api/orders/addresses path.
const { myAddresses } = require('../controllers/orderController');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.get('/', asyncHandler(myAddresses));
router.post('/', asyncHandler(createAddress));
router.put('/:id', asyncHandler(updateAddress));
router.patch('/:id/default', asyncHandler(setDefaultAddress));
router.delete('/:id', asyncHandler(archiveAddress));

module.exports = router;
