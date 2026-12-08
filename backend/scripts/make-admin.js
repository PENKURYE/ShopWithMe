// Gives an account the owner's Payments page. Usage, from backend/: npm run make-admin -- someone@example.com
require('dotenv').config();
const prisma = require('../src/config/prisma');
const { normalizeEmail } = require('../src/utils/accountRules');
const { audit } = require('../src/utils/moduleEvents');

async function main() {
  const email = normalizeEmail(process.argv[2]);
  const user = email && await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error('No account has this email. Usage: npm run make-admin -- someone@example.com');
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { isAdmin: true } });
    await audit(tx, null, 'USER', user.id, 'MADE_ADMIN');
  });
  console.log(`${email} can now open the Payments page. Reload the website to see it.`);
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
