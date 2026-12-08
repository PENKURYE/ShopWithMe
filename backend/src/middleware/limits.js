const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { normalizeEmail } = require('../utils/accountRules');

// shortcut: counted in memory, so for one server and reset by a restart; use a shared store when there are more servers.
// Behind a proxy the app must also set `trust proxy`, or every visitor counts as one connection.
const MINUTE = 60 * 1000;
const connection = (req) => ipKeyGenerator(req.ip);
const limit = (max, options) => rateLimit({
  windowMs: 15 * MINUTE,
  limit: max,
  keyGenerator: connection,
  legacyHeaders: false,
  message: { error: 'Too many tries. Please wait and try again later.' },
  ...options,
});

module.exports = {
  // Both count only failed logins. The first includes the connection, so a stranger can't lock someone out of their account.
  loginLimits: [
    limit(10, { skipSuccessfulRequests: true, keyGenerator: (req) => `${connection(req)} ${normalizeEmail(req.body.email)}` }),
    limit(100, { skipSuccessfulRequests: true }),
  ],
  // For every route that asks for the password of a logged-in account, so they share one count of wrong guesses.
  currentPasswordLimit: limit(10, { skipSuccessfulRequests: true, keyGenerator: (req) => req.user.id }),
  payLimit: limit(30, { keyGenerator: (req) => req.user.id }),
  forgotPasswordLimit: limit(30),
  resetPasswordLimit: limit(30),
  // SIGNUP_LIMIT exists for the scenario runner, which creates many accounts.
  registerLimit: limit(Number(process.env.SIGNUP_LIMIT) || 20, { windowMs: 60 * MINUTE }),
};
