// The payment company. Each provider has form, check, close and refund. Each throws when there is no clear answer.
//   form(payment, { returnUrl, cancelUrl, minutes }) -> { action, fields }
//   check(payment) -> { status: PAID | OPEN | DECLINED | CLOSED | NOT_FOUND, amountMinor, refundedMinor, approvalCode }
//   close(payment)
//   refund(payment, amountMinor) -> { result: DONE | BUSY | REFUSED, reason }
// A payment made before PAYMENTS changed still belongs to the company in its `provider`.
function getProvider(name = process.env.PAYMENTS) {
  if (!name) return null;
  if (name === 'test') {
    if (process.env.NODE_ENV === 'production') throw new Error('PAYMENTS="test" is not allowed in production');
    return require('./testProvider');
  }
  if (name === 'payway') {
    const payway = require('./payway');
    payway.checkSettings();
    return payway;
  }
  throw new Error(`Unknown PAYMENTS setting "${name}"`);
}

module.exports = { getProvider };
