const prisma = require('../config/prisma');
const { validateShippingAddress } = require('../utils/addressValidation');

const MAX_ACTIVE_ADDRESSES = 20;
const addressFields = {
  id: true, label: true, line1: true, line2: true, city: true, state: true, country: true, zip: true, phone: true, isDefault: true,
};
const notFound = (res) => res.status(404).json({ error: 'Address not found' });

// Another buyer's or an archived address is "not found", never 403.
function findActiveAddress(db, req) {
  return db.address.findFirst({ where: { id: req.params.id, userId: req.user.id, archivedAt: null } });
}

// shortcut: count-then-create is not atomic, so two simultaneous requests by the same buyer can exceed the
// limit or create two defaults; fine for one buyer clicking, revisit if addresses are created by automation.
async function createAddress(req, res) {
  const { address, error, field } = validateShippingAddress(req.body);
  if (error) return res.status(400).json({ error, field });

  const active = await prisma.address.count({ where: { userId: req.user.id, archivedAt: null } });
  if (active >= MAX_ACTIVE_ADDRESSES) {
    return res.status(400).json({ error: `You can save up to ${MAX_ACTIVE_ADDRESSES} addresses. Remove one first.` });
  }
  // The first address becomes the default; so does a new one when older (checkout-created) addresses have none.
  const hasDefault = await prisma.address.count({ where: { userId: req.user.id, archivedAt: null, isDefault: true } });
  const created = await prisma.address.create({
    data: { ...address, userId: req.user.id, isDefault: hasDefault === 0 },
    select: addressFields,
  });
  res.status(201).json({ address: created });
}

async function updateAddress(req, res) {
  const { address, error, field } = validateShippingAddress(req.body);
  if (error) return res.status(400).json({ error, field });

  const existing = await findActiveAddress(prisma, req);
  if (!existing) return notFound(res);

  // Orders point at the address row, so an address already used by an order is never edited in place:
  // archive it and save the edit as a new row, keeping past orders' delivery address unchanged.
  const usedByOrders = await prisma.order.count({ where: { addressId: existing.id } });
  const updated = usedByOrders
    ? await prisma.$transaction(async (tx) => {
      await tx.address.update({ where: { id: existing.id }, data: { archivedAt: new Date(), isDefault: false } });
      return tx.address.create({
        data: { ...address, userId: req.user.id, isDefault: existing.isDefault },
        select: addressFields,
      });
    })
    : await prisma.address.update({ where: { id: existing.id }, data: address, select: addressFields });
  res.json({ address: updated });
}

async function setDefaultAddress(req, res) {
  const existing = await findActiveAddress(prisma, req);
  if (!existing) return notFound(res);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.address.updateMany({ where: { userId: req.user.id, isDefault: true }, data: { isDefault: false } });
    return tx.address.update({ where: { id: existing.id }, data: { isDefault: true }, select: addressFields });
  });
  res.json({ address: updated });
}

// "Delete" archives the address: it disappears from lists and checkout, past orders keep it.
async function archiveAddress(req, res) {
  const existing = await findActiveAddress(prisma, req);
  if (!existing) return notFound(res);
  await prisma.$transaction(async (tx) => {
    await tx.address.update({ where: { id: existing.id }, data: { archivedAt: new Date(), isDefault: false } });
    if (!existing.isDefault) return;
    const next = await tx.address.findFirst({
      where: { userId: req.user.id, archivedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
  });
  res.status(204).send();
}

module.exports = { createAddress, updateAddress, setDefaultAddress, archiveAddress, MAX_ACTIVE_ADDRESSES };
