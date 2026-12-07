const prisma = require('../config/prisma');
const { hashPassword, comparePassword, signToken } = require('../utils/auth');

async function register(req, res) {
  const { email, password, fullName, phone } = req.body;
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || typeof password !== 'string' || !password || !fullName) {
    return res.status(400).json({ error: 'email, password and fullName are required' });
  }
  // Prisma's error for a wrong type prints the whole record, password hash included, to the log.
  if (typeof fullName !== 'string' || (phone != null && typeof phone !== 'string')) {
    return res.status(400).json({ error: 'fullName and phone must be text' });
  }

  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { email: normalizedEmail, passwordHash, fullName, phone },
  });

  const token = signToken(user);
  res.status(201).json({ token, user: sanitize(user) });
}

async function login(req, res) {
  const { email, password } = req.body;
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user || !(await comparePassword(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken(user);
  res.json({ token, user: sanitize(user) });
}

async function me(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: { sellerProfile: true },
  });
  res.json({ user: sanitize(user) });
}

function sanitize(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

module.exports = { register, login, me, normalizeEmail };
