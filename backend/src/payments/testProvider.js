// A pretend payment company for development and tests. It moves no money.
// Its records are files in the temp folder, so they survive a restart of the server, as a real company's would.
const fs = require('fs');
const os = require('os');
const path = require('path');

const directory = path.join(os.tmpdir(), 'shopwithme-test-payments');
const file = (payment) => path.join(directory, payment.tranId);
const settings = { unreachable: false, nextRefund: null };

function read(payment) {
  try {
    return JSON.parse(fs.readFileSync(file(payment), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { status: 'NOT_FOUND', amountMinor: 0, refundedMinor: 0, approvalCode: null };
    throw error;
  }
}

function write(payment, record) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(file(payment), JSON.stringify(record));
}

function reach() {
  if (settings.unreachable) throw new Error('The pretend payment company is unreachable');
}

function form(payment) {
  const record = read(payment);
  if (record.status === 'NOT_FOUND') write(payment, { ...record, status: 'OPEN', amountMinor: payment.amountMinor });
  return { action: `/api/payments/test/${payment.code}`, fields: {}, buttons: [['pay', 'Pay'], ['fail', 'Fail']] };
}

async function check(payment) {
  reach();
  return read(payment);
}

async function close(payment) {
  reach();
  const record = read(payment);
  if (record.status === 'OPEN') write(payment, { ...record, status: 'CLOSED' });
}

async function refund(payment, amountMinor) {
  reach();
  const { nextRefund } = settings;
  settings.nextRefund = null;
  if (nextRefund === 'LOST_BEFORE') throw new Error('No answer from the pretend payment company');
  if (nextRefund === 'BUSY') return { result: 'BUSY' };
  if (nextRefund === 'REFUSED') return { result: 'REFUSED', reason: 'The balance is too low' };
  const record = read(payment);
  if (record.status !== 'PAID') throw new Error('The pretend payment company has no such payment');
  if (record.refundedMinor + amountMinor > record.amountMinor) return { result: 'REFUSED', reason: 'More than was paid' };
  write(payment, { ...record, refundedMinor: record.refundedMinor + amountMinor });
  if (nextRefund === 'LOST_AFTER') throw new Error('No answer from the pretend payment company');
  return { result: 'DONE' };
}

// The buyer presses Pay or Fail. `amountMinor` lets a test pay a wrong amount.
function act(payment, choice, amountMinor = payment.amountMinor) {
  const record = read(payment);
  if (!['NOT_FOUND', 'OPEN'].includes(record.status)) return;
  write(payment, choice === 'pay'
    ? { status: 'PAID', amountMinor, refundedMinor: 0, approvalCode: String(Date.now() % 1_000_000).padStart(6, '0') }
    : { ...record, status: 'DECLINED', amountMinor });
}

// Makes the company fail on purpose. nextRefund: LOST_BEFORE, LOST_AFTER, BUSY or REFUSED, for one refund.
const control = (changes) => Object.assign(settings, changes);

module.exports = { name: 'test', form, check, close, refund, act, control };
