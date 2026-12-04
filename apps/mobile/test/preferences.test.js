const test = require('node:test');
const assert = require('node:assert/strict');
const { THEME_MODES, resolveTheme } = require('@shopwithme/shared');

test('resolveTheme: Device follows the device, Light/Dark override it, unknown acts like Device', () => {
  assert.deepEqual(THEME_MODES, ['system', 'light', 'dark']);
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('bogus', true), 'dark');
  assert.equal(resolveTheme(null, false), 'light');
});
