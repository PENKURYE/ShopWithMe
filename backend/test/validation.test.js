const test = require('node:test');
const assert = require('node:assert/strict');
const { validateShippingAddress } = require('../src/utils/addressValidation');
const { validateStoreProfile, isValidPhone } = require('../src/utils/storeValidation');

const fullStore = {
  storeName: 'Corner Shop', addressLine1: '1 Main St', city: 'Phnom Penh', country: 'Cambodia',
};

test('address validation requires line1, city, country and zip, naming the field', () => {
  const base = { line1: '1 Main St', city: 'Town', country: 'KH', zip: '12000', phone: '012 345 678' };
  for (const field of ['line1', 'city', 'country', 'zip']) {
    const result = validateShippingAddress({ ...base, [field]: '  ' });
    assert.equal(result.field, field);
    assert.match(result.error, /is required/);
  }
  assert.equal(validateShippingAddress(null).error, 'Shipping address is required');
});

test('address validation trims, defaults the label, turns blank optionals into null and caps length', () => {
  const { address } = validateShippingAddress({ line1: ' 1 Main St ', city: ' Town ', country: ' KH ', zip: ' 12000 ', line2: '   ', state: '', label: ' ', phone: ' 012 345 678 ' });
  assert.deepEqual(address, { line1: '1 Main St', city: 'Town', country: 'KH', zip: '12000', line2: null, state: null, label: 'Home', phone: '012 345 678' });
  const long = validateShippingAddress({ line1: 'x'.repeat(161), city: 'T', country: 'K', zip: '1' });
  assert.equal(long.field, 'line1');
  assert.match(long.error, /160 characters/);
});

test('store validation with requireAll names each missing required field', () => {
  for (const field of ['storeName', 'addressLine1', 'city', 'country']) {
    const result = validateStoreProfile({ ...fullStore, [field]: ' ' }, { requireAll: true });
    assert.equal(result.field, field);
    assert.match(result.error, /is required/);
  }
  const missing = validateStoreProfile({ storeName: 'Shop' }, { requireAll: true });
  assert.equal(missing.field, 'addressLine1');
});

test('store validation trims strings and stores blank optional fields as null', () => {
  const { data } = validateStoreProfile({
    ...fullStore, storeName: '  Corner Shop  ', description: '   ', contactPhone: '', state: ' ', postalCode: ' 12000 ',
  }, { requireAll: true });
  assert.equal(data.storeName, 'Corner Shop');
  assert.equal(data.postalCode, '12000');
  assert.equal(data.description, null);
  assert.equal(data.contactPhone, null);
  assert.equal(data.state, null);
});

test('store validation enforces max lengths and rejects non-text values', () => {
  const limits = { storeName: 120, description: 3000, contactEmail: 254, addressLine1: 200, city: 100, postalCode: 30 };
  for (const [field, max] of Object.entries(limits)) {
    const result = validateStoreProfile({ ...fullStore, [field]: 'a'.repeat(max + 1) }, { requireAll: true });
    assert.equal(result.field, field);
    assert.match(result.error, new RegExp(`${max} characters`));
  }
  assert.equal(validateStoreProfile({ city: 5 }).field, 'city');
});

test('store validation rejects a bad contact email and a bad phone', () => {
  for (const email of ['nope', 'a@b', 'a b@c.com']) {
    assert.equal(validateStoreProfile({ ...fullStore, contactEmail: email }, { requireAll: true }).field, 'contactEmail');
  }
  assert.equal(validateStoreProfile({ ...fullStore, contactEmail: ' shop@example.com ' }, { requireAll: true }).data.contactEmail, 'shop@example.com');
  for (const phone of ['12345', '+1 (555) abc-1234', '1'.repeat(21), '555\t1234567']) {
    assert.equal(validateStoreProfile({ ...fullStore, contactPhone: phone }, { requireAll: true }).field, 'contactPhone');
  }
  assert.ok(isValidPhone('+855 (12) 345-678'));
});

test('partial store validation keeps only sent fields, drops unknown keys and still protects the store name', () => {
  const { data } = validateStoreProfile({ city: ' Siem Reap ', isSeller: true, userId: 'x', id: 'y' });
  assert.deepEqual(data, { city: 'Siem Reap' });
  assert.equal(validateStoreProfile({ storeName: '  ' }).field, 'storeName');
  assert.equal(validateStoreProfile({ storeName: null }).field, 'storeName');
  assert.deepEqual(validateStoreProfile({ addressLine1: '' }).data, { addressLine1: null });
});
