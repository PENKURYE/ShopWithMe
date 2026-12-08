// Where a seller wants their money. Only that seller and the owner may see it; buyers never do.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { comparePassword } = require('../utils/auth');
const { audit, notify } = require('../utils/moduleEvents');
const { sellerEarnings } = require('../payments/earnings');
const { emailAvailable, sendEmail, sendInBackground } = require('../utils/mailer');
const { privateUploadDirectory } = require('../middleware/upload');
const { matchesImageSignature } = require('./sellerController');

const METHODS = ['KHQR', 'BANK'];
const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const fileOf = (key) => path.join(privateUploadDirectory, key);
const removeFile = (key) => fs.promises.unlink(fileOf(key)).catch((error) => console.error('Could not remove a KHQR picture:', error.message));

const presentDetails = (details) => details && {
  method: details.method,
  accountName: details.accountName,
  bankName: details.bankName ?? null,
  accountNumber: details.accountNumber ?? null,
  hasKhqr: Boolean(details.khqrKey),
  updatedAt: details.updatedAt,
};

// Returns { data } with trimmed values, or { error, field }. The other method's values are kept as they are.
function parseDetails(body) {
  if (!METHODS.includes(body.method)) return { error: 'Choose how you want to be paid', field: 'method' };
  const fields = [['accountName', 'Account name', 100]];
  if (body.method === 'BANK') fields.push(['bankName', 'Bank', 100], ['accountNumber', 'Account number', 50]);
  const data = { method: body.method };
  for (const [field, label, max] of fields) {
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (!value) return { error: `${label} is required`, field };
    if (value.length > max) return { error: `${label} must be ${max} characters or fewer`, field };
    data[field] = value;
  }
  return { data };
}

async function getPayoutDetails(req, res) {
  res.json({ details: presentDetails(await prisma.payoutDetails.findUnique({ where: { sellerId: req.user.id } })) });
}

// Needs the password, so someone at a seller's open account can't send the payouts to themselves.
async function savePayoutDetails(req, res) {
  const sellerId = req.user.id;
  const { data, error, field } = parseDetails(req.body);
  if (error) return res.status(400).json({ error, field });
  const { file } = req;
  if (file && !matchesImageSignature(file.buffer, file.mimetype)) {
    return res.status(400).json({ error: 'The picture is not a real JPEG, PNG or WebP file', field: 'khqr' });
  }
  const { currentPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: sellerId } });
  // 400, not 401: the apps log out on 401.
  if (typeof currentPassword !== 'string' || !(await comparePassword(currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: 'Your password is wrong', field: 'currentPassword' });
  }
  const current = await prisma.payoutDetails.findUnique({ where: { sellerId } });
  if (data.method === 'KHQR' && !file && !current?.khqrKey) {
    return res.status(400).json({ error: 'Add a picture of your KHQR', field: 'khqr' });
  }

  if (file) {
    Object.assign(data, { khqrKey: `${crypto.randomUUID()}.${extensions[file.mimetype]}`, khqrType: file.mimetype });
    await fs.promises.mkdir(privateUploadDirectory, { recursive: true });
    await fs.promises.writeFile(fileOf(data.khqrKey), file.buffer, { flag: 'wx' });
  }
  let saved;
  let before;
  try {
    [before, saved] = await prisma.$transaction(async (tx) => {
      // Two changes at once must not both replace the same old picture.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${sellerId} FOR NO KEY UPDATE`;
      const old = await tx.payoutDetails.findUnique({ where: { sellerId } });
      const next = await tx.payoutDetails.upsert({ where: { sellerId }, create: { sellerId, ...data }, update: data });
      await audit(tx, sellerId, 'PAYOUT_DETAILS', sellerId, 'CHANGED', old?.method, next.method);
      await notify(tx, sellerId, 'PAYOUT_DETAILS_CHANGED', 'Your payout details were changed', "If this wasn't you, change your password and check your payout details now.", 'earnings', sellerId);
      return [old, next];
    });
  } catch (saveError) {
    if (file) await removeFile(data.khqrKey);
    throw saveError;
  }
  if (file && before?.khqrKey) await removeFile(before.khqrKey);
  if (emailAvailable()) {
    sendInBackground(() => sendEmail({
      to: user.email,
      subject: 'Your ShopWithMe payout details were changed',
      text: `The payout details of your ShopWithMe store were changed.
If this wasn't you, change your password now, then check your payout details on the Earnings page.

គណនីទទួលប្រាក់នៃហាង ShopWithMe របស់អ្នកត្រូវបានផ្លាស់ប្ដូរ។
ប្រសិនបើមិនមែនជាអ្នក សូមប្ដូរពាក្យសម្ងាត់ឥឡូវនេះ រួចពិនិត្យព័ត៌មានទទួលប្រាក់នៅទំព័រចំណូល។`,
    }));
  }
  return res.json({ details: presentDetails(saved) });
}

async function sendKhqr(res, sellerId) {
  const details = await prisma.payoutDetails.findUnique({ where: { sellerId } });
  if (!details?.khqrKey) return res.status(404).json({ error: 'There is no KHQR picture' });
  res.set({ 'Content-Type': details.khqrType, 'X-Content-Type-Options': 'nosniff' });
  return res.sendFile(fileOf(details.khqrKey), { cacheControl: false, headers: { 'Cache-Control': 'private, no-store' } }, (error) => {
    if (error && !res.headersSent) res.status(404).json({ error: 'There is no KHQR picture' });
  });
}

const getKhqr = (req, res) => sendKhqr(res, req.user.id);

async function getEarnings(req, res) {
  const earnings = await sellerEarnings(prisma, req.user.id);
  const payouts = await prisma.payout.findMany({
    where: { sellerId: req.user.id }, select: { id: true, amountMinor: true, reference: true, createdAt: true }, orderBy: { createdAt: 'desc' },
  });
  res.json({ ...earnings, payouts });
}

module.exports = { getPayoutDetails, savePayoutDetails, getKhqr, getEarnings, presentDetails, sendKhqr };
