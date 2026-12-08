const router = require('express').Router();
const { register, login, me, updateMe, changePassword, forgotPassword, resetPassword } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const {
  loginLimits, registerLimit, forgotPasswordLimit, resetPasswordLimit, currentPasswordLimit,
} = require('../middleware/limits');
const asyncHandler = require('../middleware/asyncHandler');

router.post('/register', registerLimit, asyncHandler(register));
router.post('/login', loginLimits, asyncHandler(login));
router.post('/forgot-password', forgotPasswordLimit, asyncHandler(forgotPassword));
router.post('/reset-password', resetPasswordLimit, asyncHandler(resetPassword));
router.get('/me', requireAuth, asyncHandler(me));
router.put('/me', requireAuth, asyncHandler(updateMe));
router.put('/password', requireAuth, currentPasswordLimit, asyncHandler(changePassword));

module.exports = router;
