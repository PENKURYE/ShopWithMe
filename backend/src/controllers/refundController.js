const prisma = require('../config/prisma');
const { audit, notify } = require('../utils/moduleEvents');
const { parseAmountMinor } = require('../utils/money');
const { refundItem, sendSoon } = require('../payments/refunds');

const refundStatuses = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'AWAITING_RETURN',
  'RETURN_RECEIVED',
  'REFUND_PROCESSING',
  'REFUNDED',
  'CANCELLED',
];
const allowedTransitions = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  AWAITING_RETURN: ['RETURN_RECEIVED', 'REJECTED'],
  RETURN_RECEIVED: ['APPROVED', 'REJECTED'],
};
const reasons = ['DAMAGED_PRODUCT', 'WRONG_PRODUCT', 'NOT_AS_DESCRIBED', 'MISSING_ITEMS', 'DEFECTIVE_PRODUCT', 'OTHER'];
const withOrder = { orderItem: { include: { order: true } } };

async function listMyRefunds(req, res) {
  const refunds = await prisma.refundRequest.findMany({
    where: { buyerId: req.user.id },
    include: {
      orderItem: { include: { product: { select: { title: true, images: true } }, order: { select: { id: true, createdAt: true } } } },
      supportTicket: { select: { id: true, status: true, lastActivityAt: true } },
      transactions: { select: { id: true, amountMinor: true, currency: true, status: true, confirmedAt: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ refunds });
}

async function requestRefund(req, res) {
  const { orderItemId, quantity, reason, description, requestedResolution, requestedAmount } = req.body;
  const parsedQuantity = Number(quantity);
  if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
    return res.status(400).json({ error: 'Refund quantity must be a positive whole number' });
  }
  if (!reasons.includes(reason)) return res.status(400).json({ error: 'Choose a valid refund reason' });
  if (typeof description !== 'string' || !description.trim() || description.trim().length > 5000) {
    return res.status(400).json({ error: 'Description is required and must be 5,000 characters or fewer' });
  }
  if (!['REFUND', 'REPLACEMENT', 'REPAIR'].includes(requestedResolution)) {
    return res.status(400).json({ error: 'Choose a valid requested resolution' });
  }
  const requestedAmountMinor = parseAmountMinor(requestedAmount);
  if (requestedAmountMinor === null || requestedAmountMinor < 1) {
    return res.status(400).json({ error: 'Enter a refund amount greater than zero with no more than 2 decimal places' });
  }

  const item = await prisma.orderItem.findFirst({
    where: { id: orderItemId, order: { buyerId: req.user.id } },
    include: {
      product: { select: { title: true } },
      order: { select: { id: true, status: true, payBy: true, paidAt: true } },
    },
  });
  if (!item || item.status === 'CANCELLED' || item.order.status === 'CANCELLED') {
    return res.status(404).json({ error: 'Eligible order item not found' });
  }
  if (item.order.payBy && !item.order.paidAt) return res.status(409).json({ error: 'This order is not paid yet' });
  if (parsedQuantity > item.quantity) return res.status(400).json({ error: 'Refund quantity exceeds the purchased quantity' });
  const lineAmountMinor = parseAmountMinor(item.unitPrice, true);
  if (lineAmountMinor === null) return res.status(409).json({ error: 'The original order amount cannot be safely converted to currency minor units' });
  const maximumAmount = lineAmountMinor * parsedQuantity;
  const maximumLineAmount = lineAmountMinor * item.quantity;
  if (!Number.isSafeInteger(maximumLineAmount) || maximumLineAmount > 2147483647) {
    return res.status(409).json({ error: 'The order item value exceeds the supported refund amount range' });
  }
  if (requestedAmountMinor > maximumAmount) {
    return res.status(400).json({ error: 'Requested amount exceeds the value of the selected quantity' });
  }

  const seller = await prisma.user.findUnique({
    where: { id: item.sellerId },
    select: { id: true },
  });
  if (!seller) return res.status(409).json({ error: 'The seller for this order item is unavailable' });

  const initialMessage = [
    `Refund reason: ${reason.replace(/_/g, ' ').toLowerCase()}`,
    `Quantity: ${parsedQuantity}`,
    `Requested resolution: ${requestedResolution.toLowerCase()}`,
    `Requested amount: ${(requestedAmountMinor / 100).toFixed(2)} USD`,
    description.trim(),
  ].join('\n');

  const created = await prisma.$transaction(async (tx) => {
    const reservation = await tx.orderItem.updateMany({
      where: {
        id: item.id,
        status: { not: 'CANCELLED' },
        refundReservedQuantity: { lte: item.quantity - parsedQuantity },
        refundReservedAmountMinor: { lte: lineAmountMinor * item.quantity - requestedAmountMinor },
      },
      data: {
        refundReservedQuantity: { increment: parsedQuantity },
        refundReservedAmountMinor: { increment: requestedAmountMinor },
      },
    });
    if (!reservation.count) {
      const error = new Error('This order item was cancelled or already has requests for some or all of its refundable quantity or amount');
      error.status = 409;
      throw error;
    }
    const ticket = await tx.supportTicket.create({
      data: {
        buyerId: req.user.id,
        sellerId: item.sellerId,
        orderId: item.orderId,
        productId: item.productId,
        subject: `Refund request: ${item.product.title}`,
        buyerLastReadAt: new Date(),
      },
    });
    await tx.supportMessage.create({
      data: { ticketId: ticket.id, senderId: req.user.id, body: initialMessage },
    });
    const refund = await tx.refundRequest.create({
      data: {
        orderItemId: item.id,
        buyerId: req.user.id,
        sellerId: item.sellerId,
        supportTicketId: ticket.id,
        quantity: parsedQuantity,
        reason,
        description: description.trim(),
        requestedResolution,
        requestedAmountMinor,
        currency: 'USD',
      },
      include: {
        orderItem: {
          include: {
            product: { select: { title: true, images: true } },
            order: { select: { id: true, createdAt: true } },
          },
        },
        supportTicket: { select: { id: true, status: true, lastActivityAt: true } },
        transactions: { select: { id: true, amountMinor: true, currency: true, status: true, confirmedAt: true } },
      },
    });
    await audit(tx, req.user.id, 'REFUND_REQUEST', refund.id, 'SUBMITTED', null, 'SUBMITTED');
    await notify(tx, item.sellerId, 'REFUND_REQUEST_SUBMITTED', 'New refund request', `A buyer requested a refund for ${item.product.title}.`, 'refundRequest', refund.id);
    await notify(tx, req.user.id, 'REFUND_REQUEST_SUBMITTED', 'Refund request submitted', `Your refund request for ${item.product.title} has been submitted.`, 'refundRequest', refund.id);
    return refund;
  });
  res.status(201).json({ refund: created });
}

async function listSellerRefunds(req, res) {
  const refunds = await prisma.refundRequest.findMany({
    where: { sellerId: req.user.id },
    include: {
      buyer: { select: { id: true, fullName: true, email: true } },
      orderItem: { include: { product: { select: { id: true, title: true, images: true } }, order: { select: { id: true, createdAt: true, payBy: true } } } },
      supportTicket: { select: { id: true, status: true } },
      transactions: { select: { id: true, amountMinor: true, currency: true, status: true, confirmedAt: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const totalRefundedMinor = refunds
    .filter((refund) => refund.status === 'REFUNDED')
    .reduce((sum, refund) => sum + (refund.approvedAmountMinor || 0), 0);
  res.json({
    refunds,
    totals: {
      total: refunds.length,
      pending: refunds.filter((refund) => ['SUBMITTED', 'UNDER_REVIEW', 'AWAITING_RETURN', 'RETURN_RECEIVED'].includes(refund.status)).length,
      approved: refunds.filter((refund) => refund.status === 'APPROVED').length,
      rejected: refunds.filter((refund) => refund.status === 'REJECTED').length,
      refundedAmountMinor: totalRefundedMinor,
      currency: 'USD',
    },
  });
}

async function updateRefund(req, res) {
  const { status, approvedAmount, rejectionReason, returnTrackingNumber } = req.body;
  if (!refundStatuses.includes(status) || ['REFUND_PROCESSING', 'REFUNDED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Choose a seller-reviewable refund status' });
  }
  const refund = await prisma.refundRequest.findFirst({
    where: { id: req.params.id, sellerId: req.user.id },
    include: withOrder,
  });
  if (!refund) return res.status(404).json({ error: 'Refund request not found' });
  if (!allowedTransitions[refund.status]?.includes(status)) {
    return res.status(409).json({ error: `Cannot change a ${refund.status.toLowerCase().replace(/_/g, ' ')} request to ${status.toLowerCase().replace(/_/g, ' ')}` });
  }

  if (status === 'REJECTED' && (typeof rejectionReason !== 'string' || !rejectionReason.trim() || rejectionReason.trim().length > 2000)) {
    return res.status(400).json({ error: 'A rejection reason of up to 2,000 characters is required' });
  }
  if (status === 'APPROVED') {
    const amount = approvedAmount === undefined ? refund.requestedAmountMinor : parseAmountMinor(approvedAmount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > refund.requestedAmountMinor) {
      return res.status(400).json({ error: 'Approved amount must be positive and no greater than the requested amount' });
    }
  }
  if (returnTrackingNumber != null && (typeof returnTrackingNumber !== 'string' || returnTrackingNumber.length > 120)) {
    return res.status(400).json({ error: 'Return tracking number must be 120 characters or fewer' });
  }

  const { updated, sending } = await prisma.$transaction(async (tx) => {
    const data = {
      status,
      approvedAmountMinor: status === 'APPROVED'
        ? (approvedAmount === undefined ? refund.requestedAmountMinor : parseAmountMinor(approvedAmount))
        : refund.approvedAmountMinor,
      rejectionReason: status === 'REJECTED' ? rejectionReason.trim() : refund.rejectionReason,
      returnTrackingNumber: returnTrackingNumber?.trim() || refund.returnTrackingNumber,
      approvedAt: status === 'APPROVED' ? new Date() : refund.approvedAt,
    };
    const changed = await tx.refundRequest.updateMany({
      where: { id: refund.id, sellerId: req.user.id, status: refund.status },
      data,
    });
    if (!changed.count) {
      const error = new Error('This refund request changed. Reload it and try again.');
      error.status = 409;
      throw error;
    }

    if (status === 'REJECTED') {
      await releaseRefundReservation(tx, refund, status);
    } else if (status === 'APPROVED') {
      const approvedMinor = approvedAmount === undefined ? refund.requestedAmountMinor : parseAmountMinor(approvedAmount);
      await releaseRefundReservation(tx, refund, status, approvedMinor);
    }
    await audit(tx, req.user.id, 'REFUND_REQUEST', refund.id, 'STATUS_CHANGED', refund.status, status);
    await notify(tx, refund.buyerId, status === 'APPROVED' ? 'REFUND_REQUEST_APPROVED' : status === 'REJECTED' ? 'REFUND_REQUEST_REJECTED' : 'REFUND_REQUEST_UPDATED', 'Refund request updated', `Your refund request is now ${status.toLowerCase().replace(/_/g, ' ')}.`, 'refundRequest', refund.id);
    const sendsMoney = status === 'APPROVED' && refund.requestedResolution === 'REFUND' && refund.orderItem.order.payBy;
    return {
      sending: sendsMoney ? [await startMoneyRefund(tx, refund, data.approvedAmountMinor, req.user.id)] : [],
      updated: await tx.refundRequest.findUnique({ where: { id: refund.id } }),
    };
  });
  sendSoon(sending);
  res.json({ refund: updated });
}

async function cancelRefund(req, res) {
  const refund = await prisma.refundRequest.findFirst({ where: { id: req.params.id, buyerId: req.user.id } });
  if (!refund) return res.status(404).json({ error: 'Refund request not found' });
  if (!['SUBMITTED', 'UNDER_REVIEW'].includes(refund.status)) {
    return res.status(409).json({ error: 'This refund request can no longer be cancelled' });
  }
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.refundRequest.updateMany({
      where: { id: refund.id, buyerId: req.user.id, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      data: { status: 'CANCELLED' },
    });
    if (!changed.count) {
      const error = new Error('This refund request changed and can no longer be cancelled');
      error.status = 409;
      throw error;
    }
    await releaseRefundReservation(tx, refund, 'CANCELLED');
    const next = await tx.refundRequest.findUnique({ where: { id: refund.id } });
    await audit(tx, req.user.id, 'REFUND_REQUEST', refund.id, 'STATUS_CHANGED', refund.status, 'CANCELLED');
    await notify(tx, refund.sellerId, 'REFUND_REQUEST_CANCELLED', 'Refund request cancelled', 'A buyer cancelled a refund request.', 'refundRequest', refund.id);
    return next;
  });
  res.json({ refund: updated });
}

// APPROVED -> REFUND_PROCESSING, with the refund that sends the money.
async function startMoneyRefund(tx, refund, amountMinor, sellerId) {
  const changed = await tx.refundRequest.updateMany({ where: { id: refund.id, status: 'APPROVED' }, data: { status: 'REFUND_PROCESSING' } });
  if (!changed.count) throw Object.assign(new Error('This refund request changed. Reload it and try again.'), { status: 409 });
  await audit(tx, sellerId, 'REFUND_REQUEST', refund.id, 'STATUS_CHANGED', 'APPROVED', 'REFUND_PROCESSING');
  return refundItem(tx, refund.orderItem, { key: `request:${refund.id}`, refundRequestId: refund.id, amountMinor, initiatedById: sellerId });
}

// Seller: send money after all for an approved replacement or repair.
async function processRefund(req, res) {
  const refund = await prisma.refundRequest.findFirst({ where: { id: req.params.id, sellerId: req.user.id }, include: withOrder });
  if (!refund) return res.status(404).json({ error: 'Refund request not found' });
  if (refund.status !== 'APPROVED') return res.status(409).json({ error: 'Only approved refunds can be processed' });
  if (!refund.orderItem.order.payBy) {
    return res.status(409).json({ error: 'This order was not paid in the app, so no money can be sent back from here.' });
  }
  const { updated, sending } = await prisma.$transaction(async (tx) => ({
    sending: [await startMoneyRefund(tx, refund, refund.approvedAmountMinor, req.user.id)],
    updated: await tx.refundRequest.findUnique({ where: { id: refund.id } }),
  }));
  sendSoon(sending);
  return res.json({ refund: updated });
}

async function releaseRefundReservation(tx, refund, nextStatus, approvedAmountMinor) {
  const reservedAmountMinor = refund.approvedAmountMinor ?? refund.requestedAmountMinor;
  const releaseQuantity = ['REJECTED', 'CANCELLED'].includes(nextStatus) ? refund.quantity : 0;
  const releaseAmountMinor = nextStatus === 'APPROVED'
    ? reservedAmountMinor - approvedAmountMinor
    : ['REJECTED', 'CANCELLED'].includes(nextStatus) ? reservedAmountMinor : 0;
  if (releaseQuantity || releaseAmountMinor) {
    await tx.orderItem.update({
      where: { id: refund.orderItemId },
      data: {
        ...(releaseQuantity ? { refundReservedQuantity: { decrement: releaseQuantity } } : {}),
        ...(releaseAmountMinor ? { refundReservedAmountMinor: { decrement: releaseAmountMinor } } : {}),
      },
    });
  }
}

module.exports = {
  allowedTransitions,
  listMyRefunds,
  requestRefund,
  listSellerRefunds,
  updateRefund,
  cancelRefund,
  processRefund,
  releaseRefundReservation,
};
