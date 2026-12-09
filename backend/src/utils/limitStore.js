const crypto = require('crypto');

// A store for express-rate-limit that keeps the counts in PostgreSQL, so they survive a restart and are shared by
// every copy of the server. Each limiter has its own prefix, so two limits on the same key (a user id) don't add up.
function createLimitStore(prisma, prefix) {
  let windowMs = 60_000;
  // Hashed, so no email address or IP is kept in the database.
  const keyOf = (key) => crypto.createHash('sha256').update(`${prefix}\0${key}`).digest('hex');
  const info = (row) => row && { totalHits: row.hits, resetTime: row.resetAt };

  return {
    prefix,
    localKeys: false,
    init(options) {
      windowMs = options.windowMs;
    },
    async get(key) {
      const [row] = await prisma.$queryRaw`
        SELECT "hits", "resetAt" FROM "RateLimit" WHERE "key" = ${keyOf(key)} AND "resetAt" > now()`;
      return info(row);
    },
    // One statement, so tries at the same moment can't both read the old count.
    async increment(key) {
      const [row] = await prisma.$queryRaw`
        INSERT INTO "RateLimit" ("key", "hits", "resetAt")
        VALUES (${keyOf(key)}, 1, now() + ${windowMs}::integer * interval '1 millisecond')
        ON CONFLICT ("key") DO UPDATE SET
          "hits" = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit"."hits" + 1 END,
          "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
        RETURNING "hits", "resetAt"`;
      return info(row);
    },
    async decrement(key) {
      await prisma.$executeRaw`
        UPDATE "RateLimit" SET "hits" = GREATEST("hits" - 1, 0) WHERE "key" = ${keyOf(key)} AND "resetAt" > now()`;
    },
    async resetKey(key) {
      await prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "key" = ${keyOf(key)}`;
    },
  };
}

const removeOldLimits = (prisma) => prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" <= now()`;

module.exports = { createLimitStore, removeOldLimits };
