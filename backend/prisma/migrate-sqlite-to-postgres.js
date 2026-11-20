const { PrismaClient } = require('../generated/postgres-client');
const { PrismaClient: SQLitePrismaClient } = require('../generated/sqlite-client');

const tables = [
  'user',
  'category',
  'sellerProfile',
  'product',
  'cartItem',
  'address',
  'order',
  'orderItem',
  'review',
];

const postgres = new PrismaClient();
const sqlite = new SQLitePrismaClient();

async function main() {
  const [sourceCounts, targetCounts] = await Promise.all([
    Promise.all(tables.map(async (table) => [table, await sqlite[table].count()])),
    Promise.all(tables.map(async (table) => [table, await postgres[table].count()])),
  ]);
  const populatedTables = targetCounts.filter(([, count]) => count > 0);

  if (populatedTables.length) {
    throw new Error(
      `Refusing to copy into a non-empty PostgreSQL database (${populatedTables.map(([table]) => table).join(', ')}).`,
    );
  }

  await postgres.$transaction(async (transaction) => {
    for (const [table, count] of sourceCounts) {
      if (!count) continue;
      const rows = await sqlite[table].findMany();
      await transaction[table].createMany({ data: rows });
    }

    const copiedCounts = await Promise.all(
      tables.map(async (table) => [table, await transaction[table].count()]),
    );
    const mismatches = sourceCounts.filter(
      ([table, count]) => copiedCounts.find(([copiedTable]) => copiedTable === table)[1] !== count,
    );

    if (mismatches.length) {
      throw new Error(`Record count verification failed for: ${mismatches.map(([table]) => table).join(', ')}.`);
    }
  });

  console.log('SQLite data copied and verified:');
  for (const [table, count] of sourceCounts) {
    console.log(`  ${table}: ${count}`);
  }
}

main()
  .catch((error) => {
    console.error('SQLite-to-PostgreSQL migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([postgres.$disconnect(), sqlite.$disconnect()]);
  });
