// Run: node --test apps/web/scripts/dark-palette.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { darkValue, parseColor, tokenName } = require('./dark-palette');

const lightness = (value) => {
  const [r, g, b] = parseColor(value);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;
};

test('text: dark ink turns light, white text on coloured fills stays white, blue stays blue but brighter', () => {
  assert.ok(lightness(darkValue(parseColor('#111b3d'), 'text')) > 0.8);
  assert.equal(darkValue(parseColor('#fff'), 'text'), '#ffffff');
  const blue = parseColor(darkValue(parseColor('#3e6eff'), 'text'));
  assert.ok(blue[2] > blue[0] && lightness(darkValue(parseColor('#3e6eff'), 'text')) > 0.62);
});

test('surface: white glass turns dark navy with the same alpha, brand blue fill is unchanged', () => {
  const glass = parseColor(darkValue(parseColor('rgba(255,255,255,0.66)'), 'surface'));
  assert.equal(glass[3], 0.66);
  assert.ok(lightness(darkValue(parseColor('rgba(255,255,255,0.66)'), 'surface')) < 0.2);
  assert.equal(darkValue(parseColor('#3e6eff'), 'surface'), '#3e6eff');
});

test('border: white glass edge becomes a faint light edge', () => {
  assert.equal(darkValue(parseColor('rgba(255,255,255,0.86)'), 'border'), 'rgba(255, 255, 255, 0.1)');
});

test('token names encode role, colour and alpha', () => {
  assert.equal(tokenName('surface', parseColor('rgba(255, 255, 255, 0.66)')), '--surface-ffffff-a66');
  assert.equal(tokenName('text', parseColor('white')), '--text-ffffff');
});
