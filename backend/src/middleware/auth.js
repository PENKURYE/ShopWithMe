const { verifyToken } = require('../utils/auth');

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

// Gates seller-only routes (listing products, seller dashboard, etc).
// A user becomes a seller by completing a seller profile — see sellerController.
function requireSeller(req, res, next) {
  if (!req.user?.isSeller) {
    return res.status(403).json({ error: 'Seller profile required for this action' });
  }
  next();
}

module.exports = { requireAuth, requireSeller };
