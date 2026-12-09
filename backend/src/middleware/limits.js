const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { normalizeEmail } = require('../utils/accountRules');
const { createLimitStore } = require('../utils/limitStore');

// Counted in PostgreSQL on a live server, so the counts survive a restart; in memory on a developer's computer and in
// tests. Behind a proxy the app must also set `trust proxy` (TRUST_PROXY), or every visitor counts as one connection.
const MINUTE = 60 * 1000;
const inDatabase = process.env.NODE_ENV === 'production' || process.env.RATE_LIMITS === 'database';
const connection = (req) => ipKeyGenerator(req.ip);
// Each limit has its own prefix, so two limits on the same key keep separate counts.
const limit = (prefix, max, options) => rateLimit({
  windowMs: 15 * MINUTE,
  limit: max,
  keyGenerator: connection,
  legacyHeaders: false,
  message: { error: 'Too many tries. Please wait and try again later.' },
  ...(inDatabase && { store: createLimitStore(require('../config/prisma'), prefix) }),
  ...options,
});

module.exports = {
  // Both count only failed logins. The first includes the connection, so a stranger can't lock someone out of their account.
  loginLimits: [
    limit('login', 10, { skipSuccessfulRequests: true, keyGenerator: (req) => `${connection(req)} ${normalizeEmail(req.body.email)}` }),
    limit('login-all', 100, { skipSuccessfulRequests: true }),
  ],
  // For every route that asks for the password of a logged-in account, so they share one count of wrong guesses.
  currentPasswordLimit: limit('password', 10, { skipSuccessfulRequests: true, keyGenerator: (req) => req.user.id }),
  payLimit: limit('pay', 30, { keyGenerator: (req) => req.user.id }),
  forgotPasswordLimit: limit('forgot', 30),
  resetPasswordLimit: limit('reset', 30),
  // SIGNUP_LIMIT exists for the scenario runner, which creates many accounts.
  registerLimit: limit('register', Number(process.env.SIGNUP_LIMIT) || 20, { windowMs: 60 * MINUTE }),
};
