const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveImageUri, svgXmlFromDataUri } = require('../src/services/apiConfig');

const API = 'http://172.16.10.0:4000/api';

test('resolveImageUri points localhost upload URLs at the API host the phone can reach', () => {
  assert.equal(
    resolveImageUri('http://localhost:4000/uploads/a.jpg', API),
    'http://172.16.10.0:4000/uploads/a.jpg',
  );
  assert.equal(resolveImageUri('http://127.0.0.1:4000/uploads/b.png?v=2', API), 'http://172.16.10.0:4000/uploads/b.png?v=2');
  assert.equal(resolveImageUri('/uploads/c.webp', API), 'http://172.16.10.0:4000/uploads/c.webp');
});

test('resolveImageUri leaves reachable and inline images alone, and blanks junk', () => {
  assert.equal(resolveImageUri('https://cdn.example.com/x.jpg', API), 'https://cdn.example.com/x.jpg');
  assert.equal(resolveImageUri('data:image/png;base64,AAAA', API), 'data:image/png;base64,AAAA');
  assert.equal(resolveImageUri(undefined, API), '');
  assert.equal(resolveImageUri('   ', API), '');
});

test('svgXmlFromDataUri decodes inline SVG images and ignores everything else', () => {
  const xml = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
  const b64 = Buffer.from(xml).toString('base64');
  assert.equal(svgXmlFromDataUri(`data:image/svg+xml;base64,${b64}`), xml);
  assert.equal(svgXmlFromDataUri(`data:image/svg+xml;utf8,${encodeURIComponent(xml)}`), xml);
  assert.equal(svgXmlFromDataUri('data:image/png;base64,AAAA'), null);
  assert.equal(svgXmlFromDataUri('http://localhost:4000/uploads/a.jpg'), null);
  assert.equal(svgXmlFromDataUri(undefined), null);
});
