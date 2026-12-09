const { verifyToken } = require('../utils/auth');
const prisma = require('../config/prisma');

// Verifies the JWT, checks that no password change has ended it, and attaches { id, email, isSeller } to req.user
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token' });
  }

  const reject = () => res.status(401).json({ error: 'Invalid or expired token' });
  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return reject();
  }

  // A database failure goes to next(), not 401: the apps log out on 401.
  prisma.user.findUnique({ where: { id: payload.sub }, select: { tokenVersion: true } }).then((user) => {
    // Tokens from before v1.4.1 have no version and count as 0.
    if (!user || user.tokenVersion !== (payload.tokenVersion ?? 0)) return reject();
    req.user = { id: payload.sub, email: payload.email, isSeller: payload.isSeller };
    return next();
  }).catch(next);
}

// For public pages that show more to some users: requireAuth's checks, but a missing or bad token carries on as anyone.
// A database failure still goes to next(error).
function optionalAuth(req, res, next) {
  requireAuth(req, { status: () => ({ json: () => next() }) }, next);
}

function requireSeller(req, res, next) {
  if (!req.user?.id) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  prisma.user.findUnique({
    where: { id: req.user.id },
    select: { isSeller: true, sellerProfile: { select: { userId: true } } },
  }).then((user) => {
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    req.user.isSeller = Boolean(user.isSeller && user.sellerProfile);
    if (!req.user.isSeller) {
      return res.status(403).json({ error: 'Seller profile required for this action' });
    }
    return next();
  }).catch(next);
}

// The owner. Read from the database each time, so taking the right away works at once.
function requireAdmin(req, res, next) {
  prisma.user.findUnique({ where: { id: req.user.id }, select: { isAdmin: true } })
    .then((user) => (user?.isAdmin ? next() : res.status(403).json({ error: 'Only the shop owner can do this' })))
    .catch(next);
}

module.exports = { requireAuth, optionalAuth, requireSeller, requireAdmin };
