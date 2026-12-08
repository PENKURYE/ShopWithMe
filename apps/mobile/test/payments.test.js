const test = require('node:test');
const assert = require('node:assert/strict');
const { awaitingPayment, itemRefund, minutesLeft, signedMoney, watchPayment } = require('@shopwithme/shared');
const { refundableItems } = require('../src/services/orderSupport');

const payBy = '2026-12-11T10:30:00.000Z';
const waiting = { status: 'PENDING', payBy, paidAt: null };

test('only a new unpaid order waits for payment', () => {
  assert.equal(awaitingPayment(waiting), true);
  assert.equal(awaitingPayment({ ...waiting, payBy: null }), false, 'from before v1.6');
  assert.equal(awaitingPayment({ ...waiting, status: 'PAID', paidAt: payBy }), false);
  assert.equal(awaitingPayment({ ...waiting, status: 'CANCELLED' }), false);
});

test('money below zero shows its sign before the dollar', () => {
  assert.deepEqual([0, 5, 1010, -1010].map(signedMoney), ['$0.00', '$0.05', '$10.10', '-$10.10']);
});

test('minutes left are rounded up and never negative', () => {
  assert.equal(minutesLeft(waiting, Date.parse('2026-12-11T10:00:00Z')), 30);
  assert.equal(minutesLeft(waiting, Date.parse('2026-12-11T10:28:59Z')), 2);
  assert.equal(minutesLeft(waiting, Date.parse('2026-12-11T10:30:00Z')), 0);
  assert.equal(minutesLeft(waiting, Date.parse('2026-12-11T11:00:00Z')), 0);
});

test('an order waiting for payment has nothing to refund', () => {
  const items = [{ id: 'a', status: 'PENDING', quantity: 1 }];
  assert.deepEqual(refundableItems([{ ...waiting, items }], []), []);
  assert.equal(refundableItems([{ ...waiting, payBy: null, items }], []).length, 1);
});

test('an item shows its refund as done only when all of its money was sent', () => {
  const refunds = (...statuses) => itemRefund({ refundTransactions: statuses.map((status) => ({ status, amountMinor: 150 })) });
  assert.equal(itemRefund({}), null, 'a seller\'s item');
  assert.equal(refunds(), null);
  for (const status of ['PENDING', 'SENDING', 'FAILED']) assert.deepEqual(refunds(status), { done: false, amount: '1.50' });
  for (const status of ['CONFIRMED', 'MANUAL']) assert.deepEqual(refunds(status), { done: true, amount: '1.50' });
  assert.deepEqual(refunds('CONFIRMED', 'PENDING'), { done: false, amount: '3.00' });
});

// Answers are given one by one: a status, or an error to throw.
function watch(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = []; const waitingAnswers = [];
  let asked = 0;
  const api = {
    paymentStatus: () => {
      asked += 1;
      return new Promise((resolve, reject) => waitingAnswers.push({ resolve, reject }));
    },
  };
  const stop = watchPayment(api, 'order-1', (payment) => seen.push(payment.status));
  const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
  return {
    seen, stop, asked: () => asked,
    answer: async (value) => {
      const next = waitingAnswers.shift();
      if (value instanceof Error) next.reject(value); else next.resolve({ data: { status: value } });
      await flush();
    },
    tick: async (ms) => { t.mock.timers.tick(ms); await flush(); },
  };
}

test('watching asks every 3 seconds, one question at a time, until the result is final', async (t) => {
  for (const final of ['PAID', 'CANCELLED', 'PROBLEM']) {
    const w = watch(t);
    assert.equal(w.asked(), 1);
    await w.tick(10_000);
    assert.equal(w.asked(), 1, 'the first answer has not arrived');
    await w.answer('WAITING');
    await w.tick(2999);
    assert.equal(w.asked(), 1);
    await w.tick(1);
    await w.answer('DECLINED');
    await w.tick(3000);
    await w.answer(final);
    await w.tick(60_000);
    assert.equal(w.asked(), 3);
    assert.deepEqual(w.seen, ['WAITING', 'DECLINED', final]);
    t.mock.timers.reset();
  }
});

test('watching continues after a network or server error', async (t) => {
  const w = watch(t);
  await w.answer(new Error('Network Error'));
  await w.tick(3000);
  await w.answer(Object.assign(new Error('x'), { response: { status: 503 } }));
  await w.tick(3000);
  await w.answer('PAID');
  assert.deepEqual(w.seen, ['PAID']);
});

test('watching ends when the order is not the buyer\'s or the login ended', async (t) => {
  for (const [status, seen] of [[404, ['NOT_FOUND']], [401, []]]) {
    const w = watch(t);
    await w.answer(Object.assign(new Error('x'), { response: { status } }));
    await w.tick(60_000);
    assert.equal(w.asked(), 1);
    assert.deepEqual(w.seen, seen);
    t.mock.timers.reset();
  }
});

test('after stop, nothing is asked and a late answer is ignored', async (t) => {
  const w = watch(t);
  w.stop();
  await w.answer('PAID');
  await w.tick(60_000);
  assert.equal(w.asked(), 1);
  assert.deepEqual(w.seen, []);
});
