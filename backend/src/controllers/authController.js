const prisma = require('../config/prisma');
const { hashPassword, comparePassword, signToken } = require('../utils/auth');
const { normalizeEmail, validatePassword, validateProfile } = require('../utils/accountRules');
const { audit } = require('../utils/moduleEvents');
const { emailAvailable, sendEmail, sendInBackground } = require('../utils/mailer');
const { issueCode, checkCode } = require('../utils/passwordReset');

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
  sendPasswordChanged(user.email);
  res.json({ token: signToken(updated), user: sanitize(updated) });
}

async function forgotPassword(req, res) {
  if (!emailAvailable()) return res.status(503).json({ error: 'Password reset is unavailable right now. Please try again later.' });
  // Replies before looking for the account, so neither the reply nor its timing shows whether it exists.
  res.json({ message: 'If this email has an account, we sent a code.' });
  const email = normalizeEmail(req.body.email);
  sendInBackground(async () => {
    const user = email && await prisma.user.findUnique({ where: { email } });
    const code = user && await issueCode(prisma, user.id);
    if (code) await sendEmail({ to: user.email, subject: 'Your ShopWithMe code', text: codeEmail(code) });
  });
}

async function resetPassword(req, res) {
  const { password, error, field } = validatePassword(req.body.password);
  if (error) return res.status(400).json({ error, field });
  const badCode = () => res.status(400).json({ error: 'That code is wrong or has expired.', field: 'code' });
  const email = normalizeEmail(req.body.email);
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) return badCode();
  const user = await prisma.user.findUnique({ where: { email } });
  const codeHash = user && await checkCode(prisma, user.id, code);
  if (!codeHash) return badCode();

  const passwordHash = await hashPassword(password);
  const updated = await prisma.$transaction(async (tx) => {
    const used = await tx.passwordReset.updateMany({ where: { userId: user.id, codeHash }, data: { codeHash: null } });
    return used.count ? setPassword(tx, user, passwordHash) : null;
  });
  if (!updated) return badCode(); // used by another request, or replaced by a newer code
  sendPasswordChanged(user.email);
  res.json({ token: signToken(updated), user: sanitize(updated) });
}

function codeEmail(code) {
  return `Your ShopWithMe password reset code is ${code}

It works for 15 minutes. Never share it with anyone.
If you didn't ask for it, ignore this email.

លេខកូដកំណត់ពាក្យសម្ងាត់ ShopWithMe ថ្មីរបស់អ្នកគឺ ${code}

លេខកូដនេះប្រើបានរយៈពេល 15 នាទី។ កុំប្រាប់លេខកូដនេះទៅអ្នកណាឡើយ។
បើអ្នកមិនបានស្នើសុំទេ សូមកុំខ្វល់ពីអ៊ីមែលនេះ។`;
}

function sendPasswordChanged(to) {
  if (!emailAvailable()) return;
  sendInBackground(() => sendEmail({
    to,
    subject: 'Your ShopWithMe password was changed',
    text: `Your ShopWithMe password was changed, and your other devices were logged out.
If this wasn't you, use "Forgot password?" on the login page to take your account back.

ពាក្យសម្ងាត់ ShopWithMe របស់អ្នកត្រូវបានប្តូរ ហើយឧបករណ៍ផ្សេងទៀតត្រូវបានចាកចេញពីគណនី។
បើមិនមែនជាអ្នកទេ សូមប្រើ «ភ្លេចពាក្យសម្ងាត់?» នៅទំព័រចូលគណនី ដើម្បីយកគណនីរបស់អ្នកមកវិញ។`,
  }));
}

// Ends every existing login and any reset code. `user` is the row just read: if its password changed since, nothing happens.
async function setPassword(tx, user, passwordHash) {
  // Before the user row, as in resetPassword: opposite orders make the database cancel one of two requests at once.
  await tx.passwordReset.updateMany({ where: { userId: user.id }, data: { codeHash: null } });
  const changed = await tx.user.updateMany({
    where: { id: user.id, passwordHash: user.passwordHash },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  if (!changed.count) {
    throw Object.assign(new Error('Your password was just changed. Please log in again.'), { status: 409 });
  }
  await audit(tx, user.id, 'USER', user.id, 'PASSWORD_CHANGED');
  return tx.user.findUnique({ where: { id: user.id }, include: { sellerProfile: true } });
}

function sanitize(user) {
  const { passwordHash, tokenVersion, ...safe } = user;
  return safe;
}

module.exports = { register, login, me, updateMe, changePassword, forgotPassword, resetPassword };
