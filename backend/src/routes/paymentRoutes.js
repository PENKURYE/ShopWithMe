const express = require('express');
const { paymentPage, returnPage, paywayMessage, testOnly, testPay, testControl } = require('../controllers/paymentController');
const asyncHandler = require('../middleware/asyncHandler');

// No login: a browser opens these, and the payment company sends people back here.
const router = express.Router();
router.get('/return', returnPage);
router.post('/payway', asyncHandler(paywayMessage));
router.post('/test/control', testOnly, testControl);
router.post('/test/:code', testOnly, express.urlencoded({ extended: false }), asyncHandler(testPay));
router.get('/:code', asyncHandler(paymentPage));

module.exports = router;
