const router = require('express').Router();
const { register, login, me, updateMe, changePassword } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.post('/register', asyncHandler(register));
router.post('/login', asyncHandler(login));
router.get('/me', requireAuth, asyncHandler(me));
router.put('/me', requireAuth, asyncHandler(updateMe));
router.put('/password', requireAuth, asyncHandler(changePassword));

module.exports = router;
