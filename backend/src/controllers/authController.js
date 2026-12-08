const prisma = require('../config/prisma');
const { hashPassword, comparePassword, signToken } = require('../utils/auth');
const { validatePassword, validateProfile } = require('../utils/accountRules');
const { audit } = require('../utils/moduleEvents');

// Compared when the email is unknown, so login takes as long as for a real account.
const DUMMY_HASH = '$2a$10$g42de1sBZNdOUQ6I/wNOD.yvMSCjKWPotTPBbbm8IXeLY.xUqfDju';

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
  const { error, field } = validatePassword(password);
  if (error) return res.status(400).json({ error, field });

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
  const passwordMatches = await comparePassword(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !passwordMatches) {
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

async function updateMe(req, res) {
  const { data, error, field } = validateProfile(req.body);
  if (error) return res.status(400).json({ error, field });
  const user = await prisma.user.update({ where: { id: req.user.id }, data, include: { sellerProfile: true } });
  res.json({ user: sanitize(user) });
}

async function changePassword(req, res) {
  const { currentPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  // 400, not 401: the apps log out on 401.
  if (typeof currentPassword !== 'string' || !(await comparePassword(currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: 'Current password is wrong', field: 'currentPassword' });
  }
  const { password, error, field } = validatePassword(req.body.password);
  if (error) return res.status(400).json({ error, field });
  const passwordHash = await hashPassword(password);
  const updated = await prisma.$transaction((tx) => setPassword(tx, user, passwordHash));
  res.json({ token: signToken(updated), user: sanitize(updated) });
}

// Ends every existing login and any reset code. `user` is the row just read: if its password changed since, nothing happens.
async function setPassword(tx, user, passwordHash) {
  const changed = await tx.user.updateMany({
    where: { id: user.id, passwordHash: user.passwordHash },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  if (!changed.count) {
    throw Object.assign(new Error('Your password was just changed. Please log in again.'), { status: 409 });
  }
  await tx.passwordReset.updateMany({ where: { userId: user.id }, data: { codeHash: null } });
  await audit(tx, user.id, 'USER', user.id, 'PASSWORD_CHANGED');
  return tx.user.findUnique({ where: { id: user.id }, include: { sellerProfile: true } });
}

function sanitize(user) {
  const { passwordHash, tokenVersion, ...safe } = user;
  return safe;
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

module.exports = { register, login, me, updateMe, changePassword, normalizeEmail };
