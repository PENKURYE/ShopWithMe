const prisma = require('../config/prisma');
const { audit, notify } = require('../utils/moduleEvents');
const { visibleToSeller } = require('../utils/orderStatus');

const claimStatuses = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'AWAITING_PRODUCT_RETURN',
  'REPAIR_IN_PROGRESS',
  'REPLACEMENT_PROCESSING',
  'RESOLVED',
  'CANCELLED',
];
const activeClaimStatuses = claimStatuses.filter((status) => !['RESOLVED', 'REJECTED', 'CANCELLED'].includes(status));
const allowedClaimTransitions = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWAITING_PRODUCT_RETURN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'AWAITING_PRODUCT_RETURN'],
  APPROVED: ['AWAITING_PRODUCT_RETURN', 'REPAIR_IN_PROGRESS', 'REPLACEMENT_PROCESSING', 'RESOLVED'],
  AWAITING_PRODUCT_RETURN: ['REPAIR_IN_PROGRESS', 'REPLACEMENT_PROCESSING', 'REJECTED'],
  REPAIR_IN_PROGRESS: ['RESOLVED'],
  REPLACEMENT_PROCESSING: ['RESOLVED'],
};

async function listMyWarranties(req, res) {
  const entitlements = await prisma.warrantyEntitlement.findMany({
    where: { buyerId: req.user.id, orderItem: { status: { not: 'CANCELLED' }, order: visibleToSeller } },
    include: {
      product: { select: { id: true, title: true, images: true } },
      orderItem: { include: { order: { select: { id: true, createdAt: true } } } },
      claims: { orderBy: { createdAt: 'desc' } },
    },
    orderBy: { expiresAt: 'desc' },
  });
  res.json({ warranties: entitlements });
}

async function listSellerPolicies(req, res) {
  const products = await prisma.product.findMany({
    where: { sellerId: req.user.id },
    include: { warrantyPolicy: true },
    orderBy: { updatedAt: 'desc' },
  });
  res.json({ products });
}

async function savePolicy(req, res) {
  const { enabled, type, durationValue, durationUnit, coverage, exclusions } = req.body;
  const validationError = validatePolicy({ enabled, type, durationValue, durationUnit, coverage, exclusions });
  if (validationError) return res.status(400).json({ error: validationError });

  const product = await prisma.product.findFirst({
    where: { id: req.params.productId, sellerId: req.user.id },
    select: { id: true },
  });
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const policy = await prisma.warrantyPolicy.upsert({
    where: { productId: product.id },
    create: {
      productId: product.id,
      sellerId: req.user.id,
      enabled,
      type: type.toUpperCase(),
      durationValue: Number(durationValue),
      durationUnit: durationUnit.toUpperCase(),
      coverage: coverage.trim(),
      exclusions: exclusions?.trim() || null,
    },
    update: {
      enabled,
      type: type.toUpperCase(),
      durationValue: Number(durationValue),
      durationUnit: durationUnit.toUpperCase(),
      coverage: coverage.trim(),
      exclusions: exclusions?.trim() || null,
    },
  });
  res.json({ policy });
}

async function listSellerClaims(req, res) {
  const claims = await prisma.warrantyClaim.findMany({
    where: { sellerId: req.user.id },
    include: {
      buyer: { select: { id: true, fullName: true, email: true } },
      entitlement: {
        include: {
          product: { select: { id: true, title: true, images: true } },
          orderItem: { include: { order: { select: { id: true, createdAt: true } } } },
        },
      },
      supportTicket: {
        include: { messages: { include: { attachments: true }, orderBy: { createdAt: 'asc' } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ claims });
}

async function submitClaim(req, res) {
  const { problem } = req.body;
  if (typeof problem !== 'string' || !problem.trim() || problem.trim().length > 5000) {
    return res.status(400).json({ error: 'Describe the problem in 1 to 5,000 characters' });
  }

  const entitlement = await prisma.warrantyEntitlement.findFirst({
    where: { id: req.params.entitlementId, buyerId: req.user.id },
    include: { product: { select: { title: true } }, orderItem: { select: { status: true, order: { select: { payBy: true, paidAt: true } } } } },
  });
  if (!entitlement) return res.status(404).json({ error: 'Warranty not found' });
  if (entitlement.orderItem.status === 'CANCELLED') return res.status(409).json({ error: 'This item was cancelled, so it has no warranty' });
  if (entitlement.orderItem.order.payBy && !entitlement.orderItem.order.paidAt) return res.status(409).json({ error: 'This order is not paid yet' });
  if (entitlement.expiresAt < new Date()) return res.status(409).json({ error: 'This warranty has expired' });
  const openClaim = await prisma.warrantyClaim.findFirst({
    where: { entitlementId: entitlement.id, status: { in: activeClaimStatuses } },
    select: { id: true },
  });
  if (openClaim) return res.status(409).json({ error: 'There is already an open claim for this warranty' });

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.create({
      data: {
        buyerId: req.user.id,
        sellerId: entitlement.sellerId,
        orderId: (await tx.orderItem.findUnique({ where: { id: entitlement.orderItemId }, select: { orderId: true } })).orderId,
        productId: entitlement.productId,
        subject: `Warranty claim: ${entitlement.product.title}`,
        buyerLastReadAt: new Date(),
      },
    });
    await tx.supportMessage.create({
      data: { ticketId: ticket.id, senderId: req.user.id, body: problem.trim() },
    });
    const claim = await tx.warrantyClaim.create({
      data: {
        entitlementId: entitlement.id,
        activeEntitlementId: entitlement.id,
        buyerId: req.user.id,
        sellerId: entitlement.sellerId,
        supportTicketId: ticket.id,
        problem: problem.trim(),
      },
    });
    await audit(tx, req.user.id, 'WARRANTY_CLAIM', claim.id, 'SUBMITTED', null, 'SUBMITTED');
    await notify(tx, entitlement.sellerId, 'WARRANTY_CLAIM_SUBMITTED', 'New warranty claim', `A buyer submitted a claim for ${entitlement.product.title}.`, 'warrantyClaim', claim.id);
    await notify(tx, req.user.id, 'WARRANTY_CLAIM_SUBMITTED', 'Warranty claim submitted', `Your warranty claim for ${entitlement.product.title} has been submitted.`, 'warrantyClaim', claim.id);
    return claim;
    });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'There is already an open claim for this warranty' });
    throw error;
  }
  res.status(201).json({ claim: created });
}

async function updateClaim(req, res) {
  const { status, resolution, resolutionDetails } = req.body;
  if (!claimStatuses.includes(status)) return res.status(400).json({ error: 'Invalid warranty claim status' });
  if (resolution != null && !['REPAIR', 'REPLACEMENT', 'REFUND'].includes(resolution)) {
    return res.status(400).json({ error: 'Invalid claim resolution' });
  }
  if (resolutionDetails != null && (typeof resolutionDetails !== 'string' || resolutionDetails.length > 3000)) {
    return res.status(400).json({ error: 'Resolution details must be 3,000 characters or fewer' });
  }

  const claim = await prisma.warrantyClaim.findFirst({
    where: { id: req.params.id, sellerId: req.user.id },
  });
  if (!claim) return res.status(404).json({ error: 'Warranty claim not found' });
  if (!allowedClaimTransitions[claim.status]?.includes(status)) {
    return res.status(409).json({ error: `Cannot change a ${claim.status.toLowerCase().replace(/_/g, ' ')} claim to ${status.toLowerCase().replace(/_/g, ' ')}` });
  }
  if (status === 'RESOLVED' && !resolution) {
    return res.status(400).json({ error: 'Choose a resolution before resolving the claim' });
  }
  if (status === 'CANCELLED') return res.status(400).json({ error: 'Only the buyer can cancel a claim' });

  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.warrantyClaim.updateMany({
      where: { id: claim.id, sellerId: req.user.id, status: claim.status },
      data: {
        status,
        activeEntitlementId: ['RESOLVED', 'REJECTED'].includes(status) ? null : claim.activeEntitlementId,
        resolution: resolution || claim.resolution,
        resolutionDetails: resolutionDetails?.trim() || claim.resolutionDetails,
        reviewedAt: claim.reviewedAt || new Date(),
        resolvedAt: status === 'RESOLVED' ? new Date() : null,
      },
    });
    if (!changed.count) {
      const error = new Error('This claim changed. Reload it and try again.');
      error.status = 409;
      throw error;
    }
    await audit(tx, req.user.id, 'WARRANTY_CLAIM', claim.id, 'STATUS_CHANGED', claim.status, status);
    await notify(tx, claim.buyerId, status === 'APPROVED' ? 'WARRANTY_CLAIM_APPROVED' : status === 'REJECTED' ? 'WARRANTY_CLAIM_REJECTED' : 'WARRANTY_CLAIM_UPDATED', 'Warranty claim updated', `Your warranty claim is now ${status.toLowerCase().replace(/_/g, ' ')}.`, 'warrantyClaim', claim.id);
    const next = await tx.warrantyClaim.findUnique({ where: { id: claim.id } });
    return next;
  });
  res.json({ claim: updated });
}

async function cancelClaim(req, res) {
  const claim = await prisma.warrantyClaim.findFirst({
    where: { id: req.params.id, buyerId: req.user.id },
  });
  if (!claim) return res.status(404).json({ error: 'Warranty claim not found' });
  if (claim.status !== 'SUBMITTED') return res.status(409).json({ error: 'Only submitted claims can be cancelled' });

  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.warrantyClaim.updateMany({
      where: { id: claim.id, buyerId: req.user.id, status: 'SUBMITTED' },
      data: { status: 'CANCELLED', activeEntitlementId: null },
    });
    if (!changed.count) {
      const error = new Error('This claim changed and can no longer be cancelled');
      error.status = 409;
      throw error;
    }
    await audit(tx, req.user.id, 'WARRANTY_CLAIM', claim.id, 'STATUS_CHANGED', claim.status, 'CANCELLED');
    await notify(tx, claim.sellerId, 'WARRANTY_CLAIM_CANCELLED', 'Warranty claim cancelled', 'A buyer cancelled a warranty claim.', 'warrantyClaim', claim.id);
    return tx.warrantyClaim.findUnique({ where: { id: claim.id } });
  });
  res.json({ claim: updated });
}

function validatePolicy({ enabled, type, durationValue, durationUnit, coverage, exclusions }) {
  if (typeof enabled !== 'boolean') return 'Warranty enabled must be true or false';
  if (!['manufacturer', 'seller', 'extended'].includes(type)) return 'Choose a valid warranty type';
  if (!Number.isInteger(Number(durationValue)) || Number(durationValue) < 1 || Number(durationValue) > 3650) {
    return 'Warranty duration must be from 1 to 3,650';
  }
  if (!['days', 'months', 'years'].includes(durationUnit)) return 'Choose days, months, or years';
  if (typeof coverage !== 'string' || !coverage.trim() || coverage.length > 5000) {
    return 'Coverage is required and must be 5,000 characters or fewer';
  }
  if (exclusions != null && (typeof exclusions !== 'string' || exclusions.length > 5000)) {
    return 'Exclusions must be 5,000 characters or fewer';
  }
  return null;
}

module.exports = {
  allowedClaimTransitions,
  listMyWarranties,
  listSellerPolicies,
  savePolicy,
  listSellerClaims,
  submitClaim,
  updateClaim,
  cancelClaim,
};
