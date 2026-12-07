const test = require('node:test');
const assert = require('node:assert/strict');
const { safeNextPath } = require('../lib/safeNextPath');

test('keeps paths on this site, with their query and hash', () => {
  for (const path of ['/', '/cart', '/orders?placed=1#top', '/products/a%20b', '/support?next=//evil.test']) {
    assert.equal(safeNextPath(path), path);
  }
});

test('sends anything that can leave this site to the fallback', () => {
  for (const value of [
    undefined, '', ['/cart'], 'cart', 'https://evil.test', 'javascript:alert(1)',
    '//evil.test', '/\\evil.test', '/\t/evil.test', '/\n/evil.test', '/\r\\evil.test', '\t//evil.test',
    '/.//evil.test', '/a/..//evil.test', '/%2e//evil.test', '//',
  ]) {
    assert.equal(safeNextPath(value), '/', JSON.stringify(value));
    assert.equal(safeNextPath(value, ''), '');
  }
});
