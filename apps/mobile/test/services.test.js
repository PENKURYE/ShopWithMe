const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveMobileApiUrl } = require('../src/services/apiConfig');
const { checkoutWithConfirmation } = require('../src/services/checkout');

test('mobile API configuration requires a valid HTTP URL without a localhost fallback', () => {
  assert.throws(() => resolveMobileApiUrl(undefined), /EXPO_PUBLIC_API_URL/);
  assert.throws(() => resolveMobileApiUrl('not-a-url'), /absolute HTTP or HTTPS/);
  assert.throws(() => resolveMobileApiUrl('file:///api'), /HTTP or HTTPS/);
  assert.equal(resolveMobileApiUrl('http://10.0.2.2:4000/api/'), 'http://10.0.2.2:4000/api');
});

test('mobile checkout only returns an order after API confirmation', async () => {
  const confirmedApi = {
    checkout: async (payload) => {
      assert.deepEqual(payload.shippingAddress, { line1: '1 Main St' });
      return { data: { order: { id: 'order-123' } } };
    },
  };
  const order = await checkoutWithConfirmation(confirmedApi, { shippingAddress: { line1: '1 Main St' } });
  assert.equal(order.id, 'order-123');

  const savedAddressApi = {
    checkout: async (payload) => {
      assert.deepEqual(payload, { addressId: 'address-123' });
      return { data: { order: { id: 'order-456' } } };
    },
  };
  const savedAddressOrder = await checkoutWithConfirmation(savedAddressApi, { addressId: 'address-123' });
  assert.equal(savedAddressOrder.id, 'order-456');

  await assert.rejects(
    checkoutWithConfirmation({ checkout: async () => ({ data: {} }) }, {}),
    /without an order confirmation/
  );
  await assert.rejects(
    checkoutWithConfirmation({ checkout: async () => { throw new Error('network failed'); } }, {}),
    /network failed/
  );
});
