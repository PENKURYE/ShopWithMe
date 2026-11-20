const { verifyToken } = require('../utils/auth');
const prisma = require('../config/prisma');

// Verifies the JWT and attaches { id, email, isSeller } to req.user
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token' });
  }

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, email: payload.email, isSeller: payload.isSeller };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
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

module.exports = { requireAuth, requireSeller };
