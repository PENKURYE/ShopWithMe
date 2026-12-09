const { PrismaClient } = require('../../generated/postgres-client');

// Left out of every reply unless a query selects them.
const omit = {
  product: { priceAmount: true }, // only for sorting and filtering
  orderItem: { commissionBps: true },
  payment: { code: true },
};

// Reuse a single PrismaClient instance across the app (and across hot reloads in dev).
const prisma = global.__prisma || new PrismaClient({ omit });
if (process.env.NODE_ENV !== 'production') global.__prisma = prisma;

module.exports = prisma;
