// The only place that creates refunds. `key` names the reason (cancel:<itemId>, request:<requestId> or
// extra:<paymentId>), so the database refuses a second refund for the same one.
function createRefund(tx, { key, payment, orderItemId, refundRequestId, amountMinor, initiatedById }) {
  return tx.refundTransaction.create({
    data: {
      idempotencyKey: key,
      paymentId: payment.id,
      provider: payment.provider,
      currency: payment.currency,
      orderItemId,
      refundRequestId,
      amountMinor,
      initiatedById,
    },
  });
}

module.exports = { createRefund };
