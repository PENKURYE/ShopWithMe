const test = require('node:test');
const assert = require('node:assert/strict');
const { statusTone } = require('../src/theme');

test('statusTone matches web order-status colours', () => {
  assert.deepEqual(statusTone('PENDING'), { color: '#986a1e', backgroundColor: 'rgba(222,164,71,0.14)' });
  assert.deepEqual(statusTone('PAID'), { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' });
  assert.deepEqual(statusTone('SHIPPED'), statusTone('PAID'));
  assert.deepEqual(statusTone('DELIVERED'), { color: '#287c5b', backgroundColor: 'rgba(52,151,110,0.13)' });
  assert.deepEqual(statusTone('CANCELLED'), { color: '#96384a', backgroundColor: 'rgba(176,75,91,0.1)' });
});

test('statusTone is case-insensitive and neutral for unknown values', () => {
  const neutral = { color: '#68728f', backgroundColor: 'rgba(104,114,143,0.12)' };
  assert.deepEqual(statusTone('delivered'), statusTone('DELIVERED'));
  assert.deepEqual(statusTone('REFUNDED'), neutral);
  assert.deepEqual(statusTone(undefined), neutral);
  assert.deepEqual(statusTone(''), neutral);
});

test('dark palette and gradients define exactly the same names as light', () => {
  const { palettes, gradientSets } = require('../src/theme');
  assert.deepEqual(Object.keys(palettes.dark).sort(), Object.keys(palettes.light).sort());
  assert.deepEqual(Object.keys(gradientSets.dark).sort(), Object.keys(gradientSets.light).sort());
});
