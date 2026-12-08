const { PrismaClient } = require('../generated/postgres-client');
const prisma = new PrismaClient();

async function main() {
  const categories = ['Electronics', 'Fashion', 'Home & Living', 'Beauty', 'Sports', 'Toys', 'Other'];
  for (const name of categories) {
    await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
  }
  console.log('Seeded categories:', categories.join(', '));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
