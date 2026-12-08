const crypto = require('crypto');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MAX_TRIES = 5;
const MAX_PER_DAY = 10;

// Keyed with the server's secret: six digits are quick to guess from a plain hash in a leaked database.
function hashCode(userId, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${userId}:${code}`).digest('hex');
}

// Replaces any earlier code. Returns the new one, or null when the last was sent under a minute ago or 10 were sent today.
async function issueCode(db, userId) {
  const now = Date.now();
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await db.passwordReset.upsert({ where: { userId }, create: { userId }, update: {} });
  await db.passwordReset.updateMany({
    where: { userId, dayStartedAt: { lte: new Date(now - DAY) } },
    data: { dayStartedAt: new Date(now), sentToday: 0 },
  });
  const issued = await db.passwordReset.updateMany({
    where: { userId, sentToday: { lt: MAX_PER_DAY }, OR: [{ lastSentAt: null }, { lastSentAt: { lte: new Date(now - MINUTE) } }] },
    data: {
      codeHash: hashCode(userId, code), expiresAt: new Date(now + 15 * MINUTE), attempts: 0,
      lastSentAt: new Date(now), sentToday: { increment: 1 },
    },
  });
  return issued.count ? code : null;
}

// Returns the code's hash if the code is right, else null. The try is counted before comparing, so many guesses sent
// at once can't get past the limit. Don't call this in a transaction: a rollback would give the try back.
async function checkCode(db, userId, code) {
  const { codeHash } = await db.passwordReset.findUnique({ where: { userId } }) || {};
  if (!codeHash) return null;
  // Naming the code here means a guess can't be counted on one code and compared with a newer one.
  const counted = await db.passwordReset.updateMany({
    where: { userId, codeHash, expiresAt: { gt: new Date() }, attempts: { lt: MAX_TRIES } },
    data: { attempts: { increment: 1 } },
  });
  if (!counted.count) return null;
  const given = hashCode(userId, code);
  return crypto.timingSafeEqual(Buffer.from(codeHash), Buffer.from(given)) ? codeHash : null;
}

module.exports = { hashCode, issueCode, checkCode };
