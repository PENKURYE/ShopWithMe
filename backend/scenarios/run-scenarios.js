// API scenario runner for ShopWithMe_test_scenarios.md.
// Runs against a backend pointed at the isolated `shopwithme_test` database (never the dev DB).
// Usage (from backend/): node scenarios/run-scenarios.js [--only=AUTH,CART] [--out=results.json]
// Start that backend with SIGNUP_LIMIT=1000, SMTP_URL=print and PAYMENTS=test, and restart it before each run so the login limits start at zero.
// Env: SCENARIO_API (default http://localhost:4100/api), TEST_DATABASE_URL (default: backend/.env URL with db=shopwithme_test)
const fs = require('fs');
const path = require('path');

const API = process.env.SCENARIO_API || 'http://localhost:4100/api';
const ORIGIN = API.replace(/\/api$/, '');
const envUrl = (fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL="?([^"\n]+)/m) || [])[1];
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || envUrl.replace(/\/[^/?]+\?/, '/shopwithme_test?');
const { PrismaClient } = require('../generated/postgres-client');
const db = new PrismaClient();
process.env.JWT_SECRET ||= require('dotenv').parse(fs.readFileSync(path.join(__dirname, '..', '.env'))).JWT_SECRET;
const { hashCode } = require('../src/utils/passwordReset');

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const only = args.only ? args.only.split(',') : null;
const results = [];
const run = Date.now().toString(36);
let seq = 0;

// ---------- helpers ----------
async function api(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + url, { method, headers, body: form || (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const short = (r) => `${r.status} ${typeof r.data === 'string' ? r.data.slice(0, 90) : JSON.stringify(r.data?.error ?? r.data).slice(0, 110)}`;
const ids = (obj) => JSON.stringify(obj ?? {});

async function user(tag = 'u') {
  const email = `${tag}-${run}-${++seq}@scenario.test`;
  const r = await api('POST', '/auth/register', { body: { email, password: 'Passw0rd!23', fullName: `Scenario ${tag}` } });
  if (r.status !== 201) throw new Error(`register failed: ${short(r)}`);
  return { token: r.data.token, user: r.data.user, email };
}
const storeAddr = { addressLine1: '1 Store St', city: 'Phnom Penh', country: 'KH' };
let anyCategory; // publishing needs one
async function seller(tag = 's') {
  anyCategory ??= (await db.category.findUnique({ where: { name: 'Other' } })).id;
  const u = await user(tag);
  const r = await api('POST', '/sellers/become', { token: u.token, body: { storeName: `Store ${tag} ${run}-${seq}`, ...storeAddr } });
  if (r.status >= 300) throw new Error(`become seller failed: ${short(r)}`);
  return { ...u, token: r.data.token || u.token };
}
async function product(s, over = {}) {
  const r = await api('POST', '/products', { token: s.token, body: {
    title: `Item ${run}-${++seq}`, description: 'scenario product', sku: `SKU-${run}-${seq}`, price: 10,
    stock: 10, lowStockThreshold: 1, trackInventory: true, status: 'PUBLISHED', images: [], categoryId: anyCategory, ...over } });
  if (r.status >= 300) throw new Error(`create product failed: ${short(r)}`);
  return r.data.product || r.data;
}
const addr = { label: 'Home', line1: '1 Test St', line2: '', city: 'Phnom Penh', state: 'PP', country: 'KH', zip: '12000', phone: '012 345 678' };
const how = { method: 'KHQR', client: 'web' };
// Presses Pay on the pretend payment page, then waits as the app does.
async function pay(b, order, payUrl) {
  const page = await fetch(payUrl);
  if (page.status !== 200) throw new Error(`payment page failed: ${page.status}`);
  await fetch(payUrl.replace('/payments/', '/payments/test/'), { method: 'POST', body: new URLSearchParams({ result: 'pay' }) });
  const r = await api('GET', `/orders/${order.id}/payment`, { token: b.token });
  if (r.data.status !== 'PAID') throw new Error(`payment failed: ${short(r)}`);
}
// An order as they were before v1.6: never charged, and the seller marks it paid.
async function makeOld(order) {
  await db.payment.deleteMany({ where: { orderId: order.id } });
  await db.order.update({ where: { id: order.id }, data: { payBy: null } });
}
async function buy(b, items, { unpaid = false } = {}) {
  for (const [productId, quantity] of items) {
    const r = await api('POST', '/cart', { token: b.token, body: { productId, quantity } });
    if (r.status >= 300) throw new Error(`add to cart failed: ${short(r)}`);
  }
  const r = await api('POST', '/orders/checkout', { token: b.token, body: { ...how, shippingAddress: addr } });
  if (r.status >= 300) throw new Error(`checkout failed: ${short(r)}`);
  if (!unpaid) await pay(b, r.data.order, r.data.payUrl);
  return r.data.order;
}
const cartItems = (d) => d?.items || d?.cart?.items || [];
// requestedAmount is required; refund scenarios buy at price 600, so default to 600 x quantity.
const refundBody = (orderItemId, over = {}) => ({ orderItemId, quantity: 1, reason: 'DAMAGED_PRODUCT', description: 'Arrived broken',
  requestedResolution: 'REFUND', requestedAmount: (600 * (over.quantity || 1)).toFixed(2), ...over });

// verdicts: PASS, FAIL (app behaves differently than expected), NA (feature/route absent),
// DECISION (policy not defined; actual behavior recorded), ERROR (scenario setup broke)
async function row(id, scenario, expected, fn) {
  if (only && !only.some((p) => id.startsWith(p))) return;
  let verdict; let actual;
  try { [verdict, actual] = await fn(); } catch (e) { verdict = 'ERROR'; actual = e.message; }
  results.push({ id, scenario, expected, actual, verdict });
  console.log(`${verdict.padEnd(8)} ${id.padEnd(8)} ${scenario} -> ${actual}`);
}
const check = (cond, actual) => [cond ? 'PASS' : 'FAIL', actual];

// ---------- scenarios ----------
async function auth() {
  await row('AUTH-01', 'Register normalizes email', '201, stored lowercase', async () => {
    const email = `  MiXed-${run}@Example.COM  `;
    const r = await api('POST', '/auth/register', { body: { email, password: 'Passw0rd!23', fullName: 'Mixed' } });
    return check(r.status === 201 && r.data.user.email === email.trim().toLowerCase(), `${r.status} ${r.data.user?.email}`);
  });
  await row('AUTH-02', 'Login is case/whitespace insensitive', '200', async () => {
    const r = await api('POST', '/auth/login', { body: { email: ` mixed-${run}@EXAMPLE.com `, password: 'Passw0rd!23' } });
    return check(r.status === 200 && r.data.token, short(r).slice(0, 20));
  });
  await row('AUTH-03', 'Duplicate registration', '409, no second user', async () => {
    const u = await user();
    const r = await api('POST', '/auth/register', { body: { email: u.email, password: 'x12345678', fullName: 'Dup' } });
    const n = await db.user.count({ where: { email: u.email } });
    return check(r.status === 409 && n === 1, `${short(r)}; users with email=${n}`);
  });
  await row('AUTH-04', 'Wrong password', '401, no token', async () => {
    const u = await user();
    const r = await api('POST', '/auth/login', { body: { email: u.email, password: 'wrong-pass' } });
    return check(r.status === 401 && !r.data.token, short(r));
  });
  await row('AUTH-05', 'Protected route without token', '401', async () => {
    const r = await api('GET', '/cart');
    return check(r.status === 401, short(r));
  });
  await row('AUTH-06', 'Tampered JWT', '401', async () => {
    const u = await user();
    const [h, p, s] = u.token.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    payload.isSeller = true; payload.id = payload.id || payload.sub;
    const forged = [h, Buffer.from(JSON.stringify(payload)).toString('base64url'), s].join('.');
    const r1 = await api('GET', '/cart', { token: forged });
    const r2 = await api('GET', '/cart', { token: `${u.token.slice(0, -4)}AAAA` });
    return check(r1.status === 401 && r2.status === 401, `payload edit: ${r1.status}, bad signature: ${r2.status}`);
  });
  await row('AUTH-07', '/auth/me returns current user', 'user, no passwordHash', async () => {
    const u = await user();
    const r = await api('GET', '/auth/me', { token: u.token });
    const s = ids(r.data);
    return check(r.status === 200 && s.includes(u.user.id) && !/password/i.test(s), `${r.status}, has password field: ${/password/i.test(s)}`);
  });

  // Asks for a code, then replaces it with a known one, because only its hash is stored.
  async function withCode() {
    const u = await user();
    const asked = await api('POST', '/auth/forgot-password', { body: { email: u.email } });
    if (asked.status !== 200) throw new Error(`forgot-password failed: ${short(asked)}`);
    const where = { userId: u.user.id };
    for (let i = 0; i < 50 && !(await db.passwordReset.findUnique({ where }))?.codeHash; i++) await new Promise((done) => setTimeout(done, 50));
    await db.passwordReset.update({ where, data: { codeHash: hashCode(u.user.id, '123456') } });
    const reset = (code) => api('POST', '/auth/reset-password', { body: { email: u.email, code, password: 'New password 1' } });
    return { ...u, where, reset };
  }
  const meStatus = async (token) => (await api('GET', '/auth/me', { token })).status;
  await row('AUTH-08', 'Reset a forgotten password', '200, old login 401, new password works', async () => {
    const u = await withCode();
    const r = await u.reset('123456');
    const [old, now] = [await meStatus(u.token), await meStatus(r.data.token)];
    const login = await api('POST', '/auth/login', { body: { email: u.email, password: 'New password 1' } });
    return check(r.status === 200 && old === 401 && now === 200 && login.status === 200, `reset ${r.status}, old login ${old}, new login ${now}, password ${login.status}`);
  });
  await row('AUTH-09', '20 wrong codes at once', '5 tries counted, then the right code fails', async () => {
    const u = await withCode();
    const wrong = await Promise.all(Array.from({ length: 20 }, (_, i) => u.reset(String(200000 + i))));
    const { attempts } = await db.passwordReset.findUnique({ where: u.where });
    const right = await u.reset('123456');
    return check(wrong.every((r) => r.status === 400) && attempts === 5 && right.status === 400, `tries counted: ${attempts}, right code: ${right.status}`);
  });
  await row('AUTH-10', 'The right code sent twice at once', 'one 200, one 400', async () => {
    const u = await withCode();
    const both = (await Promise.all([u.reset('123456'), u.reset('123456')])).map((r) => r.status).sort();
    return check(both.join() === '200,400', both.join(' and '));
  });
  await row('AUTH-11', 'Changing the password', 'other login 401, this device 200', async () => {
    const u = await user();
    const other = await api('POST', '/auth/login', { body: { email: u.email, password: 'Passw0rd!23' } });
    const r = await api('PUT', '/auth/password', { token: u.token, body: { currentPassword: 'Passw0rd!23', password: 'New password 1' } });
    const [there, here] = [await meStatus(other.data.token), await meStatus(r.data.token)];
    return check(r.status === 200 && there === 401 && here === 200, `change ${r.status}, other login ${there}, this device ${here}`);
  });
  await row('AUTH-13', 'Reset and password change at once, 5 rounds', 'one wins each time, never 500', async () => {
    const rounds = [];
    for (let i = 0; i < 5; i++) {
      const u = await withCode();
      const change = api('PUT', '/auth/password', { token: u.token, body: { currentPassword: 'Passw0rd!23', password: 'New password 2' } });
      rounds.push((await Promise.all([u.reset('123456'), change])).map((r) => r.status));
    }
    return check(rounds.every((r) => r.filter((s) => s === 200).length === 1 && !r.includes(500)), `reset/change: ${rounds.map((r) => r.join('/')).join(', ')}`);
  });
  await row('AUTH-12', 'Profile edit ignores other fields', 'name and phone change; email and isSeller do not', async () => {
    const u = await user();
    const r = await api('PUT', '/auth/me', { token: u.token, body: { fullName: 'New Name', phone: '012 345 678', email: 'other@scenario.test', isSeller: true } });
    const row = await db.user.findUnique({ where: { id: u.user.id } });
    return check(r.status === 200 && row.fullName === 'New Name' && row.phone === '012 345 678' && row.email === u.email && !row.isSeller,
      `${r.status} ${row.fullName}, ${row.phone}, email kept: ${row.email === u.email}, isSeller: ${row.isSeller}`);
  });
}

async function sell() {
  await row('SELL-01', 'Become a seller', 'isSeller, profile, fresh token', async () => {
    const u = await user();
    const r = await api('POST', '/sellers/become', { token: u.token, body: { storeName: `Become ${run}`, ...storeAddr } });
    const claims = r.data.token ? JSON.parse(Buffer.from(r.data.token.split('.')[1], 'base64url').toString()) : {};
    const dbUser = await db.user.findUnique({ where: { id: u.user.id }, include: { sellerProfile: true } });
    return check(r.status < 300 && claims.isSeller === true && dbUser.isSeller && dbUser.sellerProfile,
      `${r.status}, token isSeller=${claims.isSeller}, db isSeller=${dbUser.isSeller}, profile=${!!dbUser.sellerProfile}`);
  });
  await row('SELL-02', 'Become a seller twice', 'no duplicate profile, not 500', async () => {
    const s = await seller();
    const r = await api('POST', '/sellers/become', { token: s.token, body: { storeName: 'Again', ...storeAddr } });
    const n = await db.sellerProfile.count({ where: { userId: s.user.id } });
    return check(r.status === 409 && n === 1, `${short(r)}; profiles=${n}`);
  });
  await row('SELL-03', 'Stale seller JWT rejected', '403', async () => {
    const s = await seller();
    await db.sellerProfile.delete({ where: { userId: s.user.id } });
    await db.user.update({ where: { id: s.user.id }, data: { isSeller: false } });
    const r = await api('GET', '/sellers/dashboard', { token: s.token });
    return check(r.status === 403, short(r));
  });
  await row('SELL-04', 'Valid seller passes guard', '200', async () => {
    const s = await seller();
    const r = await api('GET', '/sellers/dashboard', { token: s.token });
    return check(r.status === 200, `${r.status}`);
  });
  await row('SELL-05', 'Seller can still buy from another seller', 'order created', async () => {
    const a = await seller('a'); const b = await seller('b');
    const p = await product(a);
    const o = await buy(b, [[p.id, 1]]);
    const sales = await api('GET', '/orders/sales', { token: a.token });
    return check(!!o?.id && ids(sales.data).includes(o.id), `order ${o?.id ? 'created' : 'missing'}, seller A sees sale: ${ids(sales.data).includes(o?.id)}`);
  });
  await row('SELL-06', 'Mode switch is UI-only', 'buyer-only token denied seller API', async () => {
    const u = await user();
    const r = await api('GET', '/sellers/dashboard', { token: u.token });
    const s = await seller();
    const r2 = await api('GET', '/sellers/dashboard', { token: s.token });
    return check(r.status === 403 && r2.status === 200, `buyer ${r.status}, seller ${r2.status} (mode is client-side only)`);
  });
}

async function prod() {
  await row('PROD-01', 'Create product, default status', '201, DRAFT by default', async () => {
    const s = await seller();
    const r = await api('POST', '/products', { token: s.token, body: { title: 'Default', description: 'd', price: 5, stock: 1, lowStockThreshold: 1, images: [], categoryId: anyCategory } });
    const st = (r.data.product || r.data).status;
    if (r.status !== 201) return ['FAIL', short(r)];
    return [st === 'DRAFT' ? 'PASS' : 'DECISION', `${r.status}, default status=${st}`];
  });
  await row('PROD-02', 'Non-seller cannot create product', '403', async () => {
    const u = await user();
    const r = await api('POST', '/products', { token: u.token, body: { title: 'x', description: 'x', price: 1, stock: 1 } });
    return check(r.status === 403, short(r));
  });
  await row('PROD-03', 'Owner updates own product', '200, price changed', async () => {
    const s = await seller(); const p = await product(s);
    const r = await api('PUT', `/products/${p.id}`, { token: s.token, body: { price: 42.5 } });
    const after = await db.product.findUnique({ where: { id: p.id } });
    return check(r.status === 200 && Number(after.price) === 42.5, `${r.status}, price=${after.price}`);
  });
  await row('PROD-04', 'Non-owner seller cannot update', '403/404', async () => {
    const a = await seller(); const b = await seller(); const p = await product(a);
    const r = await api('PUT', `/products/${p.id}`, { token: b.token, body: { price: 1 } });
    const after = await db.product.findUnique({ where: { id: p.id } });
    return check([403, 404].includes(r.status) && Number(after.price) === 10, `${short(r)}; price=${after.price}`);
  });
  await row('PROD-05', 'Non-owner seller cannot delete', '403/404, still exists', async () => {
    const a = await seller(); const b = await seller(); const p = await product(a);
    const r = await api('DELETE', `/products/${p.id}`, { token: b.token });
    const still = await db.product.count({ where: { id: p.id } });
    return check([403, 404].includes(r.status) && still === 1, `${short(r)}; exists=${still === 1}`);
  });
  await row('PROD-06', 'Draft/unpublished hidden from public', 'not listed, detail 404', async () => {
    const s = await seller();
    const d = await product(s, { status: 'DRAFT' }); const u = await product(s, { status: 'UNPUBLISHED' });
    const list = await api('GET', '/products?pageSize=50');
    const dd = await api('GET', `/products/${d.id}`); const ud = await api('GET', `/products/${u.id}`);
    const listed = ids(list.data).includes(d.id) || ids(list.data).includes(u.id);
    return check(!listed && dd.status === 404 && ud.status === 404, `listed=${listed}, draft ${dd.status}, unpublished ${ud.status}`);
  });
  await row('PROD-07', 'Published is visible', 'in list and detail', async () => {
    const s = await seller(); const p = await product(s);
    const list = await api('GET', `/products?q=${encodeURIComponent(p.title)}`);
    const d = await api('GET', `/products/${p.id}`);
    return check(ids(list.data).includes(p.id) && d.status === 200, `listed=${ids(list.data).includes(p.id)}, detail ${d.status}`);
  });
  await row('PROD-08', 'Price validation', '400 for invalid; large handled', async () => {
    const s = await seller(); const out = [];
    let ok = true;
    for (const price of [-1, 0, 'abc']) {
      const r = await api('POST', '/products', { token: s.token, body: { title: 'p', description: 'd', price, stock: 1, categoryId: anyCategory } });
      out.push(`${JSON.stringify(price)}:${r.status}`); if (r.status !== 400) ok = false;
    }
    const big = await api('POST', '/products', { token: s.token, body: { title: 'p', description: 'd', price: 1e15, stock: 1, categoryId: anyCategory } });
    out.push(`1e15:${big.status}`); if (big.status >= 500) ok = false;
    const p = await product(s, { price: '19.99' });
    const pub = await api('GET', `/products/${p.id}`);
    out.push(`price serialized as ${typeof pub.data.product?.price ?? typeof pub.data.price}`);
    return check(ok, out.join(', '));
  });
  await row('PROD-09', 'Required fields', '400 with message', async () => {
    const s = await seller();
    const r = await api('POST', '/products', { token: s.token, body: { description: 'd', price: 1, stock: 1 } });
    return check(r.status === 400 && typeof r.data.error === 'string', short(r));
  });
  await row('PROD-10', 'Default sort newest first', 'newest first', async () => {
    const s = await seller(); const tag = `Sort${run}`;
    const ps = [];
    for (let i = 0; i < 3; i++) ps.push(await product(s, { title: `${tag} ${i}` }));
    for (let i = 0; i < 3; i++) await db.product.update({ where: { id: ps[i].id }, data: { createdAt: new Date(Date.now() - (3 - i) * 86400000) } });
    const r = await api('GET', `/products?q=${tag}`);
    const order = (r.data.items || []).map((x) => x.title.slice(-1)).join('');
    return check(order === '210', `order=${order}`);
  });
  await row('PROD-11', 'Seller category counts include drafts', 'count = all listings', async () => {
    const s = await seller();
    const cats = await api('GET', '/sellers/categories', { token: s.token });
    const cat = cats.data.categories[0];
    for (const status of ['DRAFT', 'UNPUBLISHED', 'PUBLISHED']) await product(s, { status, categoryId: cat.id });
    const after = await api('GET', '/sellers/categories', { token: s.token });
    const c = after.data.categories.find((x) => x.id === cat.id);
    const n = c?.productCount ?? c?._count?.products ?? c?.count;
    return check(n === 3, `count=${n} (${JSON.stringify(c).slice(0, 120)})`);
  });
  await row('PROD-12', 'Pagination', '10 items on page 2, correct total', async () => {
    const s = await seller(); const tag = `Page${run}`;
    for (let i = 0; i < 25; i++) await product(s, { title: `${tag} ${i}` });
    const r = await api('GET', `/products?q=${tag}&page=2&pageSize=10`);
    const sr = await api('GET', '/sellers/products?page=2&pageSize=10', { token: s.token });
    return check(r.data.items?.length === 10 && r.data.total === 25 && sr.data.items?.length === 10 && sr.data.total === 25,
      `public: ${r.data.items?.length} items total ${r.data.total}; seller: ${sr.data.items?.length} total ${sr.data.total}`);
  });
  const search = (params) => api('GET', `/products?${new URLSearchParams(params)}`);
  await row('PROD-13', 'Search places, capitals, word order, Khmer and %', 'each search finds its product only', async () => {
    const s = await seller(); const tag = `Find${run}`;
    const { storeName } = await db.sellerProfile.findUnique({ where: { userId: s.user.id } });
    const toys = await db.category.findUnique({ where: { name: 'Toys' } });
    await product(s, { title: `${tag} Red Shoe`, brand: 'Nike', categoryId: toys.id });
    await product(s, { title: `${tag} ទូរស័ព្ទថ្មី` });
    await product(s, { title: `${tag} 100% cotton` });
    const wanted = {
      [`${tag.toUpperCase()} NIKE red`]: 'Red Shoe', [`${tag} toys`]: 'Red Shoe', [`${tag} ប្រដាប់ក្មេងលេង`]: 'Red Shoe',
      [`${tag} ទូរស័ព្ទ`]: 'ទូរស័ព្ទថ្មី', [`${tag} %`]: '100% cotton',
    };
    const wrong = [];
    for (const [q, title] of Object.entries(wanted)) {
      const { data } = await search({ q });
      if (data.total !== 1 || !data.items[0].title.endsWith(title)) wrong.push(`${q}: ${data.total}`);
    }
    const store = await search({ q: storeName });
    if (store.data.total !== 3) wrong.push(`store: ${store.data.total}`);
    return check(!wrong.length, wrong.join('; ') || `${Object.keys(wanted).length + 1} searches correct`);
  });
  await row('PROD-14', 'Name match before a newer description match', 'name first', async () => {
    const s = await seller(); const tag = `Rank${run}`;
    await product(s, { title: `${tag} lamp` });
    await product(s, { title: 'Shade', description: `fits ${tag} lamp` });
    const { data } = await search({ q: `${tag} lamp` });
    return check(data.items.map((x) => x.title).join('|') === `${tag} lamp|Shade`, data.items.map((x) => x.title).join(' | '));
  });
  await row('PROD-15', 'Prices sort and filter as numbers', '9, 25, 100; 25 in one range only', async () => {
    const s = await seller(); const tag = `Cost${run}`;
    for (const price of [100, 9, 25]) await product(s, { title: `${tag} ${price}`, price });
    const prices = async (params) => (await search({ q: tag, sort: 'price-low', ...params })).data.items.map((x) => Number(x.price)).join();
    const got = [await prices({}), await prices({ sort: 'price-high' }), await prices({ belowPrice: 25 }), await prices({ minPrice: 25, belowPrice: 100 })];
    return check(got.join(' / ') === '9,25,100 / 100,25,9 / 9 / 25', got.join(' / '));
  });
  await row('PROD-16', 'Every page of a 45-product search', 'each product once, name matches first', async () => {
    const s = await seller(); const tag = `Walk${run}`;
    for (let i = 0; i < 45; i++) await product(s, i % 2 ? { title: `${tag} ${i}` } : { title: `Part ${i}`, description: `for ${tag}` });
    const seen = []; const sizes = [];
    for (let page = 1; page <= 4; page++) {
      const { data } = await search({ q: tag, page });
      sizes.push(data.items.length); seen.push(...data.items);
    }
    const names = seen.map((x) => x.title.startsWith(tag));
    return check(sizes.join() === '20,20,5,0' && new Set(seen.map((x) => x.id)).size === 45 && names.lastIndexOf(true) === 21 && names.indexOf(false) === 22,
      `pages ${sizes.join()}, ${new Set(seen.map((x) => x.id)).size} different products, ${names.lastIndexOf(true) + 1} name matches first`);
  });
  await row('PROD-17', 'Category counts match the list', 'count = total for each category', async () => {
    const wrong = []; let checked = 0;
    for (const filter of [{}, { q: `Cost${run}` }, { q: 'item', minPrice: 5, belowPrice: 25 }]) {
      const { data } = await api('GET', `/products/categories?${new URLSearchParams(filter)}`);
      for (const c of [...data.categories, { count: data.total }]) {
        const { data: list } = await search({ ...filter, ...(c.name ? { category: c.name } : {}), pageSize: 1 });
        checked++;
        if (list.total !== c.count) wrong.push(`${c.name || 'all'} ${c.count} != ${list.total}`);
      }
    }
    return check(!wrong.length, wrong.join('; ') || `${checked} counts equal`);
  });
  await row('PROD-18', 'Odd addresses', '200 for all', async () => {
    const odd = ['q=a&q=b', 'page=1e300', 'page=-1', 'pageSize=abc', 'minPrice=abc', 'minPrice=1e999', 'belowPrice[]=5', 'q=%25', 'q[a]=b', 'q=%00', 'sort=toString', 'category=a&category=b', 'category=constructor', 'categoryId=x'];
    const got = [];
    for (const query of odd) for (const route of ['/products', '/products/categories']) got.push([`${route}?${query}`, (await api('GET', `${route}?${query}`)).status]);
    const bad = got.filter(([, status]) => status !== 200);
    return check(!bad.length, bad.map((x) => x.join(' ')).join('; ') || `${got.length} addresses returned 200`);
  });
}

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082', 'hex');
function imageForm(files) {
  const f = new FormData();
  for (const [buf, name, type] of files) f.append('images', new Blob([buf], { type }), name);
  return f;
}
const createdUploads = [];
async function img() {
  const s = await seller('img');
  await row('IMG-01', 'Valid PNG accepted', 'accepted', async () => {
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm([[PNG, 'ok.png', 'image/png']]) });
    createdUploads.push(...(r.data.images || r.data.urls || []));
    return check(r.status < 300, short(r));
  });
  await row('IMG-02', 'Text file renamed .png', 'rejected', async () => {
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm([[Buffer.from('hello world'), 'fake.png', 'image/png']]) });
    return check(r.status === 400, short(r));
  });
  await row('IMG-03', 'PDF sent as image/png', 'rejected', async () => {
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm([[Buffer.from('%PDF-1.4\n%...'), 'doc.png', 'image/png']]) });
    return check(r.status === 400, short(r));
  });
  await row('IMG-04', 'Size limit 5 MB + 1 byte', '413 or 400', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 1 - PNG.length)]);
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm([[big, 'big.png', 'image/png']]) });
    return check([400, 413].includes(r.status), short(r));
  });
  await row('IMG-05', 'Count limit (11 images)', 'rejected', async () => {
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm(Array.from({ length: 11 }, (_, i) => [PNG, `${i}.png`, 'image/png'])) });
    return check(r.status >= 400 && r.status < 500, short(r));
  });
  await row('IMG-06', 'Upload to another seller\'s product', '403', async () => ['NA', 'uploads go to /sellers/images and are not tied to a product; ownership applies when the URL is saved on the product (PROD-04)']);
  await row('IMG-07', 'Uploaded file is served', '200, image content type', async () => {
    const url = createdUploads[0];
    if (!url) return ['ERROR', 'no upload URL from IMG-01'];
    const res = await fetch(url.startsWith('http') ? url : ORIGIN + url);
    return check(res.status === 200 && /image\/png/.test(res.headers.get('content-type')), `${res.status} ${res.headers.get('content-type')}`);
  });
}

async function cart() {
  const s = await seller(); const p = await product(s, { stock: 2 });
  const b = await user();
  let item;
  await row('CART-01', 'Add item', 'cart lists item', async () => {
    const r = await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 1 } });
    const c = await api('GET', '/cart', { token: b.token });
    item = cartItems(c.data)[0];
    return check(r.status < 300 && item?.productId === p.id, `${r.status}, items=${cartItems(c.data).length}`);
  });
  await row('CART-02', 'Update quantity', 'updated', async () => {
    const r = await api('PUT', `/cart/${item.id}`, { token: b.token, body: { quantity: 2 } });
    const c = await api('GET', '/cart', { token: b.token });
    return check(r.status === 200 && cartItems(c.data)[0]?.quantity === 2, `${r.status}, qty=${cartItems(c.data)[0]?.quantity}`);
  });
  await row('CART-03', 'Remove item', 'gone', async () => {
    const r = await api('DELETE', `/cart/${item.id}`, { token: b.token });
    const c = await api('GET', '/cart', { token: b.token });
    return check(r.status < 300 && cartItems(c.data).length === 0, `${r.status}, items=${cartItems(c.data).length}`);
  });
  await row('CART-04', 'Add unpublished product', 'rejected', async () => {
    const d = await product(s, { status: 'DRAFT' });
    const r = await api('POST', '/cart', { token: b.token, body: { productId: d.id, quantity: 1 } });
    return check(r.status >= 400 && r.status < 500, short(r));
  });
  await row('CART-05', 'Quantity 0, -1, 1.5', '400', async () => {
    const out = [];
    for (const q of [0, -1, 1.5]) out.push((await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: q } })).status);
    return check(out.every((x) => x === 400), out.join(','));
  });
  await row('CART-06', 'Quantity over stock (stock 2, ask 5)', 'rejected', async () => {
    const r = await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 5 } });
    return check(r.status === 409 || r.status === 400, short(r));
  });
  await row('CART-07', 'Cart isolation', 'each sees own cart', async () => {
    const b2 = await user(); const p2 = await product(s);
    await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 1 } });
    await api('POST', '/cart', { token: b2.token, body: { productId: p2.id, quantity: 1 } });
    const c1 = await api('GET', '/cart', { token: b.token }); const c2 = await api('GET', '/cart', { token: b2.token });
    const ok = !ids(c1.data).includes(p2.id) && !ids(c2.data).includes(p.id);
    const steal = await api('DELETE', `/cart/${cartItems(c1.data)[0].id}`, { token: b2.token });
    return check(ok && steal.status === 404, `isolated=${ok}, B deleting A's item: ${steal.status}`);
  });
  await row('CART-08', 'Seller adds own product to cart', 'policy needed', async () => {
    const r = await api('POST', '/cart', { token: s.token, body: { productId: p.id, quantity: 1 } });
    return ['DECISION', `currently ${r.status < 300 ? 'ALLOWED' : 'BLOCKED'} (${short(r)})`];
  });
}

async function chk() {
  const s = await seller(); const b = await user();
  let firstOrder;
  await row('CHK-01', 'Checkout inline address', 'order, address saved, cart cleared', async () => {
    const p = await product(s);
    firstOrder = await buy(b, [[p.id, 1]]);
    const addrs = await api('GET', '/orders/addresses', { token: b.token });
    const c = await api('GET', '/cart', { token: b.token });
    const n = (addrs.data.addresses || addrs.data).length;
    return check(!!firstOrder?.id && n === 1 && cartItems(c.data).length === 0, `order=${!!firstOrder?.id}, addresses=${n}, cart=${cartItems(c.data).length}`);
  });
  await row('CHK-02', 'Checkout with saved address', 'links address, none created', async () => {
    const a = (await api('GET', '/orders/addresses', { token: b.token })).data;
    const aid = (a.addresses || a)[0].id;
    const p = await product(s);
    await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 1 } });
    const r = await api('POST', '/orders/checkout', { token: b.token, body: { ...how, addressId: aid } });
    const n = await db.address.count({ where: { userId: b.user.id } });
    return check(r.status === 201 && n === 1, `${r.status}, addresses=${n}`);
  });
  await row('CHK-03', 'Someone else\'s addressId', '404', async () => {
    const other = await user(); const p = await product(s);
    await buy(other, [[p.id, 1]]);
    const oa = await db.address.findFirst({ where: { userId: other.user.id } });
    await api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 1 } });
    const r = await api('POST', '/orders/checkout', { token: b.token, body: { ...how, addressId: oa.id } });
    await api('DELETE', `/cart/${cartItems((await api('GET', '/cart', { token: b.token })).data)[0]?.id}`, { token: b.token });
    return check(r.status === 404, short(r));
  });
  await row('CHK-04', 'Empty cart checkout', '400, no order', async () => {
    const u = await user();
    const r = await api('POST', '/orders/checkout', { token: u.token, body: { ...how, shippingAddress: addr } });
    const n = await db.order.count({ where: { buyerId: u.user.id } });
    return check(r.status === 400 && n === 0, `${short(r)}; orders=${n}`);
  });
  await row('CHK-05', 'Missing zip / city', '400', async () => {
    const u = await user(); const p = await product(s);
    await api('POST', '/cart', { token: u.token, body: { productId: p.id, quantity: 1 } });
    const out = [];
    for (const k of ['zip', 'city']) {
      const r = await api('POST', '/orders/checkout', { token: u.token, body: { ...how, shippingAddress: { ...addr, [k]: '' } } });
      out.push(`${k}:${r.status}`);
    }
    return check(out.every((x) => x.endsWith('400')), out.join(', '));
  });
  await row('CHK-06', 'Mixed-seller cart', 'one order, each seller sees only own items', async () => {
    const a = await seller(); const c = await seller(); const u = await user();
    const pa = await product(a); const pc = await product(c);
    const o = await buy(u, [[pa.id, 1], [pc.id, 1]]);
    const sa = ids((await api('GET', '/orders/sales', { token: a.token })).data);
    const sc = ids((await api('GET', '/orders/sales', { token: c.token })).data);
    const orders = await db.order.count({ where: { buyerId: u.user.id } });
    return check(orders === 1 && sa.includes(pa.id) && !sa.includes(pc.id) && sc.includes(pc.id) && !sc.includes(pa.id),
      `orders=${orders}, A sees own=${sa.includes(pa.id)} other=${sa.includes(pc.id)}, C sees own=${sc.includes(pc.id)} other=${sc.includes(pa.id)} (order ${o?.id ? 'ok' : 'missing'})`);
  });
  await row('CHK-07', 'Price changes after add-to-cart', 'policy needed', async () => {
    const u = await user(); const p = await product(s, { price: 10 });
    await api('POST', '/cart', { token: u.token, body: { productId: p.id, quantity: 1 } });
    await api('PUT', `/products/${p.id}`, { token: s.token, body: { price: 15 } });
    const r = await api('POST', '/orders/checkout', { token: u.token, body: { ...how, shippingAddress: addr } });
    const item = await db.orderItem.findFirst({ where: { orderId: r.data.order?.id } });
    return ['DECISION', `${r.status}; order charged ${item?.unitPrice} (price at checkout, not at add-to-cart); buyer is not warned`];
  });
  await row('CHK-08', 'Stock decremented', '3 -> 2', async () => {
    const u = await user(); const p = await product(s, { stock: 3 });
    await buy(u, [[p.id, 1]]);
    const after = await db.product.findUnique({ where: { id: p.id } });
    return check(after.stock === 2, `stock=${after.stock}`);
  });
  await row('CHK-09', 'Race: last unit bought twice', 'exactly one succeeds, stock never < 0', async () => {
    let bad = 0; const rounds = 15; const summary = [];
    for (let i = 0; i < rounds; i++) {
      const p = await product(s, { stock: 1 });
      const buyers = [await user(), await user()];
      for (const x of buyers) await api('POST', '/cart', { token: x.token, body: { productId: p.id, quantity: 1 } });
      const rs = await Promise.all(buyers.map((x) => api('POST', '/orders/checkout', { token: x.token, body: { ...how, shippingAddress: addr } })));
      const wins = rs.filter((r) => r.status === 201).length;
      const stock = (await db.product.findUnique({ where: { id: p.id } })).stock;
      if (wins !== 1 || stock !== 0) { bad++; summary.push(`round ${i}: wins=${wins} stock=${stock} statuses=${rs.map((r) => r.status)}`); }
    }
    return check(bad === 0, bad ? summary.join('; ') : `${rounds}/${rounds} rounds: one winner, stock 0, loser got 409 (passing does not prove no race)`);
  });
  await row('CHK-10', 'Address list scoped to buyer', 'only own', async () => {
    const r = await api('GET', '/orders/addresses', { token: b.token });
    const list = r.data.addresses || r.data;
    const owners = await db.address.findMany({ where: { id: { in: list.map((x) => x.id) } }, select: { userId: true } });
    return check(owners.every((o) => o.userId === b.user.id), `${list.length} addresses, all own=${owners.every((o) => o.userId === b.user.id)}`);
  });
  await row('CHK-11', 'POST /api/addresses create', '201', async () => {
    const r = await api('POST', '/addresses', { token: b.token, body: addr });
    return check(r.status === 201 && r.data.address.phone === addr.phone, `${r.status}, phone saved=${r.data.address?.phone === addr.phone}`);
  });
  await row('CHK-12', 'Address validation', '400', async () => {
    const u = await user(); const p = await product(s);
    await api('POST', '/cart', { token: u.token, body: { productId: p.id, quantity: 1 } });
    const r1 = await api('POST', '/orders/checkout', { token: u.token, body: { ...how, shippingAddress: { ...addr, line1: '' } } });
    const r2 = await api('POST', '/orders/checkout', { token: u.token, body: { ...how, shippingAddress: { ...addr, country: '!!' } } });
    if (r1.status !== 400) return ['FAIL', `missing line1: ${short(r1)}`];
    return [r2.status === 400 ? 'PASS' : 'DECISION', `missing line1: 400; country "!!": ${r2.status === 400 ? 400 : `${r2.status} accepted (no country validation)`}`];
  });
}

async function ord() {
  const a = await seller(); const c = await seller(); const b = await user(); const b2 = await user();
  const pa = await product(a); const pc = await product(c);
  const mixed = await buy(b, [[pa.id, 1], [pc.id, 1]]);
  const solo = await buy(b2, [[pa.id, 1]]);
  const itemOf = async (orderId, sellerId) => db.orderItem.findFirst({ where: { orderId, sellerId } });
  await row('ORD-01', 'Seller sales shows own items only', 'own only', async () => {
    const r = ids((await api('GET', '/orders/sales', { token: a.token })).data);
    return check(r.includes(pa.id) && !r.includes(pc.id), `own=${r.includes(pa.id)}, other seller's=${r.includes(pc.id)}`);
  });
  await row('ORD-02', 'Buyer sees own orders only', 'own only', async () => {
    const r = ids((await api('GET', '/orders/mine', { token: b2.token })).data);
    return check(r.includes(solo.id) && !r.includes(mixed.id), `own=${r.includes(solo.id)}, other buyer's=${r.includes(mixed.id)}`);
  });
  await row('ORD-03', 'Owner updates item status', 'item SHIPPED, parent derived', async () => {
    const it = await itemOf(mixed.id, a.user.id);
    const r = await api('PUT', `/orders/sales/${it.id}/status`, { token: a.token, body: { status: 'SHIPPED' } });
    const o = await db.order.findUnique({ where: { id: mixed.id } });
    return check(r.status === 200 && (await itemOf(mixed.id, a.user.id)).status === 'SHIPPED' && o.status === 'PAID',
      `${r.status}, parent=${o.status} (other item still PAID)`);
  });
  await row('ORD-04', 'Other seller updates item', '403/404', async () => {
    const it = await itemOf(mixed.id, a.user.id);
    const r = await api('PUT', `/orders/sales/${it.id}/status`, { token: c.token, body: { status: 'DELIVERED' } });
    return check([403, 404].includes(r.status), short(r));
  });
  await row('ORD-05', 'Order-level update on mixed order', '200, only own items change', async () => {
    const o = await buy(b, [[pa.id, 1], [pc.id, 1]]);
    const r = await api('PUT', `/orders/${o.id}/status`, { token: a.token, body: { status: 'SHIPPED', courier: 'J&T', trackingNumber: '880' } });
    const own = await itemOf(o.id, a.user.id); const other = await itemOf(o.id, c.user.id);
    return check(r.status === 200 && own.status === 'SHIPPED' && own.trackingNumber === '880' && other.status === 'PAID' && !other.trackingNumber,
      `${r.status}, own=${own.status}, other seller's=${other.status}`);
  });
  await row('ORD-06', 'Derived status DELIVERED+SHIPPED', 'SHIPPED', async () => {
    const ia = await itemOf(mixed.id, a.user.id); const ic = await itemOf(mixed.id, c.user.id);
    await api('PUT', `/orders/sales/${ia.id}/status`, { token: a.token, body: { status: 'DELIVERED' } });
    await api('PUT', `/orders/sales/${ic.id}/status`, { token: c.token, body: { status: 'SHIPPED' } });
    const o = await db.order.findUnique({ where: { id: mixed.id } });
    return check(o.status === 'SHIPPED', `parent=${o.status}`);
  });
  await row('ORD-07', 'CANCELLED + DELIVERED', 'DELIVERED', async () => {
    const ia = await itemOf(mixed.id, a.user.id); const ic = await itemOf(mixed.id, c.user.id);
    await api('PUT', `/orders/sales/${ic.id}/status`, { token: c.token, body: { status: 'CANCELLED' } });
    const o = await db.order.findUnique({ where: { id: mixed.id } });
    return check(o.status === 'DELIVERED', `items ${ia.status}/CANCELLED -> parent=${o.status}`);
  });
  await row('ORD-08', 'All cancelled', 'CANCELLED', async () => {
    const fresh = await buy(b, [[pa.id, 1], [pc.id, 1]]);
    const ia = await itemOf(fresh.id, a.user.id); const ic = await itemOf(fresh.id, c.user.id);
    await api('PUT', `/orders/sales/${ic.id}/status`, { token: c.token, body: { status: 'CANCELLED' } });
    const r = await api('PUT', `/orders/sales/${ia.id}/status`, { token: a.token, body: { status: 'CANCELLED' } });
    const o = await db.order.findUnique({ where: { id: fresh.id } });
    return check(o.status === 'CANCELLED', `${r.status}, parent=${o.status}`);
  });
  await row('ORD-09', 'Unknown status', '400', async () => {
    const it = await itemOf(solo.id, a.user.id);
    const r = await api('PUT', `/orders/sales/${it.id}/status`, { token: a.token, body: { status: 'UNKNOWN' } });
    return check(r.status === 400, short(r));
  });
  await row('ORD-10', 'DELIVERED back to PENDING', '409, still DELIVERED', async () => {
    const it = await itemOf(solo.id, a.user.id);
    for (const status of ['SHIPPED', 'DELIVERED']) await api('PUT', `/orders/sales/${it.id}/status`, { token: a.token, body: { status } });
    const r = await api('PUT', `/orders/sales/${it.id}/status`, { token: a.token, body: { status: 'PENDING' } });
    const now = (await itemOf(solo.id, a.user.id)).status;
    return check(r.status === 409 && now === 'DELIVERED', `${short(r)}; item now ${now}`);
  });

  // Each case gets its own product (stock 10) and an order for 2 of them, so stock is 8 while the item is active.
  const ordered = async () => {
    const p = await product(a, { price: 600 });
    const o = await buy(b, [[p.id, 2]]);
    return { orderId: o.id, item: await itemOf(o.id, a.user.id), stock: async () => (await db.product.findUnique({ where: { id: p.id } })).stock };
  };
  const cancel = (item, token = b.token) => api('PATCH', `/orders/items/${item.id}/cancel`, { token });
  const ship = (orderId) => api('PUT', `/orders/${orderId}/status`, { token: a.token, body: { status: 'SHIPPED' } });
  const statusOf = async (item) => (await db.orderItem.findUnique({ where: { id: item.id } })).status;

  await row('ORD-11', 'Buyer cancels before shipping', 'CANCELLED, stock restored; other buyers 404', async () => {
    const { item, stock } = await ordered();
    const stranger = await cancel(item, b2.token);
    const r = await cancel(item);
    return check(stranger.status === 404 && r.status === 200 && await statusOf(item) === 'CANCELLED' && await stock() === 10,
      `stranger ${stranger.status}; buyer ${r.status}; item ${await statusOf(item)}; stock ${await stock()}`);
  });
  await row('ORD-12', 'Buyer cannot cancel after shipping', '409, still SHIPPED', async () => {
    const { orderId, item, stock } = await ordered();
    await ship(orderId);
    const r = await cancel(item);
    return check(r.status === 409 && await statusOf(item) === 'SHIPPED' && await stock() === 8, `${short(r)}; item ${await statusOf(item)}; stock ${await stock()}`);
  });

  const race = async (requests, isRight) => {
    const rounds = 10; const bad = []; const outcomes = {};
    for (let i = 0; i < rounds; i++) {
      const o = await ordered();
      const codes = (await Promise.all(requests(o))).map((r) => r.status);
      const status = await statusOf(o.item); const stock = await o.stock();
      const key = `${codes.join('/')} ${status}`; outcomes[key] = (outcomes[key] || 0) + 1;
      if (codes.some((code) => code >= 500) || !await isRight({ codes, status, stock, item: o.item })) bad.push(`round ${i}: ${key} stock ${stock}`);
    }
    return check(!bad.length, bad.length ? bad.join('; ') : `${rounds}/${rounds} rounds right: ${JSON.stringify(outcomes)} (passing does not prove no race)`);
  };
  await row('ORD-13', 'Buyer cancels while seller ships', 'one wins, stock matches', () => race(
    (o) => [cancel(o.item), ship(o.orderId)],
    ({ codes, status, stock }) => codes.filter((code) => code === 200).length === 1 && codes.includes(409)
      && (codes[0] === 200 ? status === 'CANCELLED' && stock === 10 : status === 'SHIPPED' && stock === 8),
  ));
  await row('ORD-14', 'Same cancel sent twice', 'one 200, one 409, stock returned once', () => race(
    (o) => [cancel(o.item), cancel(o.item)],
    ({ codes, status, stock }) => [...codes].sort().join() === '200,409' && status === 'CANCELLED' && stock === 10,
  ));
  await row('ORD-15', 'Cancel and refund request together', 'never both', () => race(
    (o) => [cancel(o.item), api('POST', '/refunds', { token: b.token, body: refundBody(o.item.id) })],
    async ({ status, stock, item }) => {
      const refunds = await db.refundRequest.count({ where: { orderItemId: item.id } });
      return status === 'CANCELLED' ? refunds === 0 && stock === 10 : refunds === 1 && stock === 8;
    },
  ));
  await row('ORD-16', 'Ship with a refund request on one item', 'that item waits until the refund is rejected', async () => {
    const [kept, asked] = [await product(a, { price: 600 }), await product(a, { price: 600 })];
    const order = await buy(b, [[kept.id, 1], [asked.id, 1]]);
    const lineOf = (p) => db.orderItem.findFirst({ where: { orderId: order.id, productId: p.id } });
    const refund = await api('POST', '/refunds', { token: b.token, body: refundBody((await lineOf(asked)).id) });
    const first = await ship(order.id);
    const between = [(await lineOf(kept)).status, (await lineOf(asked)).status];
    const second = await ship(order.id);
    await api('PATCH', `/refunds/seller/${refund.data.refund?.id}`, { token: a.token, body: { status: 'REJECTED', rejectionReason: 'No' } });
    const third = await ship(order.id);
    const codes = [refund, first, second, third].map((r) => r.status).join();
    return check(codes === '201,200,409,200' && between.join() === 'SHIPPED,PAID' && (await lineOf(asked)).status === 'SHIPPED', `refund, ship x3: ${codes}; after first: ${between}`);
  });
  await row('ORD-17', 'Order from before v1.6', 'seller marks it paid and ships; buyer cannot pay it', async () => {
    const p = await product(a); const o = await buy(b, [[p.id, 1]], { unpaid: true });
    await makeOld(o);
    const payment = await api('POST', `/orders/${o.id}/pay`, { token: b.token, body: how });
    const codes = [];
    for (const status of ['PAID', 'SHIPPED', 'DELIVERED']) codes.push((await api('PUT', `/orders/${o.id}/status`, { token: a.token, body: { status } })).status);
    return check(payment.status === 404 && codes.join() === '200,200,200', `pay ${payment.status}; paid, shipped, delivered: ${codes}`);
  });
  await row('ORD-18', 'Seller acts on an unpaid order', '404, unchanged, not in sales', async () => {
    const p = await product(a); const o = await buy(b, [[p.id, 1]], { unpaid: true });
    const item = await itemOf(o.id, a.user.id);
    const codes = [];
    for (const status of ['PAID', 'SHIPPED']) {
      codes.push((await api('PUT', `/orders/${o.id}/status`, { token: a.token, body: { status } })).status);
      codes.push((await api('PUT', `/orders/sales/${item.id}/status`, { token: a.token, body: { status } })).status);
    }
    const seen = ids((await api('GET', '/orders/sales', { token: a.token })).data).includes(o.id);
    const left = await api('POST', `/orders/${o.id}/cancel`, { token: b.token });
    const stock = (await db.product.findUnique({ where: { id: p.id } })).stock;
    return check(codes.every((code) => code === 404) && !seen && left.data.status === 'CANCELLED' && stock === 10, `${codes}; in sales=${seen}; buyer cancels: ${left.data.status}, stock ${stock}`);
  });
}

// Refunds are sent after the reply, so wait until none is unfinished.
async function refunded(where) {
  for (let i = 0; i < 50; i += 1) {
    const rows = await db.refundTransaction.findMany({ where });
    if (rows.length && rows.every((row) => row.status === 'CONFIRMED')) return rows;
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  return [];
}

async function ref() {
  const s = await seller(); const b = await user();
  const p = await product(s, { price: 600 });
  const o = await buy(b, [[p.id, 2]]);
  const item = await db.orderItem.findFirst({ where: { orderId: o.id } });
  const fresh = async () => { const pp = await product(s, { price: 600 }); const oo = await buy(b, [[pp.id, 2]]); return db.orderItem.findFirst({ where: { orderId: oo.id } }); };
  const reload = (id) => db.orderItem.findUnique({ where: { id } });
  await row('REF-01', 'Submit refund 2 of 2', 'reservation set', async () => {
    const r = await api('POST', '/refunds', { token: b.token, body: refundBody(item.id, { quantity: 2, requestedAmount: '1200.00' }) });
    const it = await reload(item.id);
    return check(r.status === 201 && it.refundReservedQuantity === 2 && it.refundReservedAmountMinor === 120000, `${r.status}, reserved qty=${it.refundReservedQuantity} amount=${it.refundReservedAmountMinor}`);
  });
  await row('REF-02', 'Over-quantity (3 of 2)', '400', async () => {
    const it = await fresh();
    const r = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 3 }) });
    return check(r.status === 400, short(r));
  });
  await row('REF-03', 'Amount above line total', '400', async () => {
    const it = await fresh();
    const r = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 2, requestedAmount: '1300.00' }) });
    return check(r.status === 400, short(r));
  });
  await row('REF-04', 'Two requests exceed quantity', 'second rejected', async () => {
    const it = await fresh();
    const r1 = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 2 }) });
    const r2 = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 1 }) });
    return check(r1.status === 201 && r2.status >= 400, `first ${r1.status}, second ${short(r2)}`);
  });
  let refundId;
  await row('REF-05', 'Partial approval releases remainder', 'reserved 1200 -> 800', async () => {
    refundId = (await db.refundRequest.findFirst({ where: { orderItemId: item.id } })).id;
    const r = await api('PATCH', `/refunds/seller/${refundId}`, { token: s.token, body: { status: 'APPROVED', approvedAmount: '800.00' } });
    const it = await reload(item.id);
    return check(r.status === 200 && it.refundReservedAmountMinor === 80000, `${r.status}, reserved amount=${it.refundReservedAmountMinor}`);
  });
  await row('REF-06', 'Rejection releases everything', 'released', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 2 }) });
    const r = await api('PATCH', `/refunds/seller/${rq.data.refund?.id}`, { token: s.token, body: { status: 'REJECTED', rejectionReason: 'Not eligible' } });
    const after = await reload(it.id);
    return check(r.status === 200 && after.refundReservedQuantity === 0 && after.refundReservedAmountMinor === 0, `${r.status}, reserved qty=${after.refundReservedQuantity} amount=${after.refundReservedAmountMinor}`);
  });
  await row('REF-07', 'Buyer cancels under review', 'released, CANCELLED', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id) });
    await api('PATCH', `/refunds/seller/${rq.data.refund?.id}`, { token: s.token, body: { status: 'UNDER_REVIEW' } });
    const r = await api('PATCH', `/refunds/${rq.data.refund?.id}/cancel`, { token: b.token });
    const after = await reload(it.id); const st = (await db.refundRequest.findUnique({ where: { id: rq.data.refund.id } })).status;
    return check(r.status === 200 && st === 'CANCELLED' && after.refundReservedQuantity === 0, `${r.status}, status=${st}, reserved qty=${after.refundReservedQuantity}`);
  });
  await row('REF-08', 'AWAITING_RETURN keeps reservation', 'no release', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id) });
    const r = await api('PATCH', `/refunds/seller/${rq.data.refund?.id}`, { token: s.token, body: { status: 'AWAITING_RETURN' } });
    const after = await reload(it.id);
    return check(r.status === 200 && after.refundReservedQuantity === 1, `${r.status}, reserved qty=${after.refundReservedQuantity}`);
  });
  await row('REF-09', 'Approved repair, then the seller sends money twice at once', 'no money on approval, then one refund', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { requestedResolution: 'REPAIR' }) });
    const id = rq.data.refund?.id;
    const approved = await api('PATCH', `/refunds/seller/${id}`, { token: s.token, body: { status: 'APPROVED' } });
    const before = await db.refundTransaction.count({ where: { refundRequestId: id } });
    const codes = (await Promise.all([1, 2].map(() => api('POST', `/refunds/seller/${id}/process`, { token: s.token })))).map((r) => r.status).sort();
    const done = await refunded({ refundRequestId: id });
    const request = await db.refundRequest.findUnique({ where: { id } });
    return check(approved.data.refund?.status === 'APPROVED' && before === 0 && codes.join() === '200,409' && done.length === 1 && request.status === 'REFUNDED', `approval sent ${before}; process twice: ${codes}; refunds=${done.length}, request ${request.status}`);
  });
  await row('REF-10', 'Seller sets REFUNDED manually', '400', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id) });
    const r = await api('PATCH', `/refunds/seller/${rq.data.refund?.id}`, { token: s.token, body: { status: 'REFUNDED' } });
    return check(r.status === 400, short(r));
  });
  await row('REF-11', 'Consumed reservation cannot refund again', 'blocked', async () => {
    const done = await refunded({ refundRequestId: refundId });
    const again = await api('POST', `/refunds/seller/${refundId}/process`, { token: s.token });
    const more = await api('POST', '/refunds', { token: b.token, body: refundBody(item.id) });
    return check(done[0]?.amountMinor === 80000 && again.status === 409 && more.status === 409, `sent ${done[0]?.amountMinor} cents; process again ${again.status}; new request ${more.status}`);
  });
  await row('REF-12', 'Buyer approves own refund', '403', async () => {
    const it = await fresh();
    const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id) });
    const r = await api('PATCH', `/refunds/seller/${rq.data.refund?.id}`, { token: b.token, body: { status: 'APPROVED' } });
    return check(r.status === 403, short(r));
  });
  await row('REF-13', 'Concurrent approvals', 'one transition, no double release', async () => {
    let bad = 0; const rounds = 10; const notes = [];
    for (let i = 0; i < rounds; i++) {
      const it = await fresh();
      const rq = await api('POST', '/refunds', { token: b.token, body: refundBody(it.id, { quantity: 2, requestedAmount: '1200.00' }) });
      const rs = await Promise.all([1, 2].map(() => api('PATCH', `/refunds/seller/${rq.data.refund.id}`, { token: s.token, body: { status: 'APPROVED', approvedAmount: '800.00' } })));
      const after = await reload(it.id);
      const ok = rs.filter((r) => r.status === 200).length;
      if (after.refundReservedAmountMinor !== 80000) { bad++; notes.push(`round ${i}: reserved=${after.refundReservedAmountMinor} statuses=${rs.map((r) => r.status)}`); }
      else if (ok !== 1) notes.push(`round ${i}: both returned 200 but reservation correct`);
    }
    return check(bad === 0, bad ? notes.join('; ') : `${rounds}/${rounds} rounds: reservation released once (800 kept)${notes.length ? `; ${notes.length} rounds both 200` : ''} (passing does not prove no race)`);
  });
}

// --- Payments: this process does the timer's work itself, like a second server on the same database. ---
const { runPaymentWork } = require('../src/payments/timer');
const { settle } = require('../src/payments/payments');
const company = require('../src/payments/testProvider');

const ROUNDS = 10;
const HOUR = 60 * 60_000;
const ago = (ms) => new Date(Date.now() - ms);
// Runs `round` ten times. It returns [right, outcome].
async function rounds(round) {
  const outcomes = {}; let bad = 0;
  for (let i = 0; i < ROUNDS; i += 1) {
    const [right, outcome] = await round();
    if (!right) bad += 1;
    const key = `${right ? '' : 'WRONG '}${outcome}`; outcomes[key] = (outcomes[key] || 0) + 1;
  }
  return check(!bad, `${ROUNDS - bad}/${ROUNDS} rounds right: ${JSON.stringify(outcomes)}`);
}
// This process has its own connection to the pretend company, and it can be unreachable too. A lost refund answer is
// only for the server.
async function control(settings) {
  company.control({ unreachable: Boolean(settings.unreachable) });
  const r = await api('POST', '/payments/test/control', { body: settings });
  if (r.status !== 200) throw new Error(`control failed: ${short(r)}`);
}
const paymentsOf = (orderId) => db.payment.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });
const stockOf = async (p) => (await db.product.findUnique({ where: { id: p.id } })).stock;

async function pays() {
  const s = await seller();
  const open = async (stock = 10) => {
    const b = await user(); const p = await product(s, { stock });
    const order = await buy(b, [[p.id, 1]], { unpaid: true });
    const [payment] = await paymentsOf(order.id);
    await fetch(`${API}/payments/${payment.code}`);
    return { b, p, order, payment };
  };
  const press = (payment) => fetch(`${API}/payments/test/${payment.code}`, { method: 'POST', body: new URLSearchParams({ result: 'pay' }) });
  const expire = (order, ms = 1) => db.order.update({ where: { id: order.id }, data: { payBy: ago(ms) } });
  // The buyer has the goods, or no payment, or the money back.
  const fair = async ({ p, order }) => {
    await expire(order, 2 * HOUR);
    await runPaymentWork(); // the last check, an hour after closing
    const { status } = await db.order.findUnique({ where: { id: order.id } });
    let kept = 0;
    for (const payment of await paymentsOf(order.id)) {
      if ((await company.check(payment)).status === 'PAID') {
        if (status === 'CANCELLED') await refunded({ paymentId: payment.id });
        kept += payment.amountMinor - (await company.check(payment)).refundedMinor;
      }
    }
    const stock = await stockOf(p);
    return [status === 'PAID' ? kept === 1000 && stock === 9 : status === 'CANCELLED' && kept === 0 && stock === 10, `${status}, kept ${kept} cents, stock ${stock}`];
  };

  await row('PAY-01', 'Pay an order', 'seller sees it only after payment', async () => {
    const { b, order, payment } = await open();
    const seen = async () => ids((await api('GET', '/orders/sales', { token: s.token })).data).includes(order.id);
    const before = await seen();
    await press(payment);
    const state = await api('GET', `/orders/${order.id}/payment`, { token: b.token });
    return check(!before && state.data.status === 'PAID' && await seen(), `in sales before=${before}; ${state.data.status}; in sales after=${await seen()}`);
  });
  await row('PAY-02', 'Race: payment and time up', 'goods, or nothing paid, or money back', () => rounds(async () => {
    const o = await open();
    await expire(o.order);
    await Promise.all([press(o.payment), runPaymentWork()]);
    return fair(o);
  }));
  await row('PAY-03', 'Race: payment and Cancel order', 'goods, or nothing paid, or money back', () => rounds(async () => {
    const o = await open();
    const later = new Promise((resolve) => { setTimeout(resolve, Math.random() * 12); });
    await Promise.all([later.then(() => press(o.payment)), api('POST', `/orders/${o.order.id}/cancel`, { token: o.b.token })]);
    await api('GET', `/orders/${o.order.id}/payment`, { token: o.b.token });
    return fair(o);
  }));
  await row('PAY-04', 'Race: two buyers, one last item', 'one payment page', () => rounds(async () => {
    const p = await product(s, { stock: 1 }); const buyers = [await user(), await user()];
    for (const x of buyers) await api('POST', '/cart', { token: x.token, body: { productId: p.id, quantity: 1 } });
    const rs = await Promise.all(buyers.map((x) => api('POST', '/orders/checkout', { token: x.token, body: { ...how, shippingAddress: addr } })));
    const pages = rs.filter((r) => r.data.payUrl).length;
    return [pages === 1 && await stockOf(p) === 0, `${rs.map((r) => r.status).sort()}, ${pages} page`];
  }));
  await row('PAY-05', '20 confirmations at once', 'one seller alert', () => rounds(async () => {
    const { b, order, payment } = await open();
    await press(payment);
    await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? settle(payment.id) : api('GET', `/orders/${order.id}/payment`, { token: b.token }))));
    const alerts = await db.notification.count({ where: { recipientId: s.user.id, type: 'NEW_ORDER', resourceId: order.id } });
    const { status } = await db.order.findUnique({ where: { id: order.id } });
    return [status === 'PAID' && alerts === 1, `${status}, ${alerts} alert`];
  }));
  await row('PAY-06', 'Both tries are paid', 'one is refunded', async () => {
    const { b, order, payment } = await open();
    const again = await api('POST', `/orders/${order.id}/pay`, { token: b.token, body: { method: 'CARD', client: 'web' } });
    // As if the first form arrived at the company just after we closed it.
    fs.unlinkSync(path.join(require('os').tmpdir(), 'shopwithme-test-payments', payment.tranId));
    company.act(payment, 'pay');
    await pay(b, order, again.data.payUrl);
    await expire(order, 2 * HOUR);
    await runPaymentWork();
    const back = await refunded({ payment: { orderId: order.id } });
    const { status } = await db.order.findUnique({ where: { id: order.id } });
    return check(status === 'PAID' && back.length === 1 && back[0].paymentId === payment.id && back[0].amountMinor === 1000, `order ${status}; refunds ${back.length}, of the first payment=${back[0]?.paymentId === payment.id}`);
  });
  await row('PAY-07', 'Company unreachable when time is up', 'stock reserved, then solved', async () => {
    const { p, order } = await open();
    await expire(order);
    await control({ unreachable: true });
    try { await runPaymentWork(); } finally {
      var during = [(await db.order.findUnique({ where: { id: order.id } })).status, await stockOf(p)];
      await control({ unreachable: false });
    }
    await runPaymentWork();
    const after = [(await db.order.findUnique({ where: { id: order.id } })).status, await stockOf(p)];
    return check(during.join() === 'PENDING,9' && after.join() === 'CANCELLED,10', `unreachable: ${during}; after: ${after}`);
  });
  await row('PAY-08', 'Five checkouts at once, then a fourth unpaid order', 'one order; fourth refused', async () => {
    const b = await user(); const p = await product(s);
    const add = () => api('POST', '/cart', { token: b.token, body: { productId: p.id, quantity: 1 } });
    const checkout = () => api('POST', '/orders/checkout', { token: b.token, body: { ...how, shippingAddress: addr } });
    await add();
    const first = (await Promise.all([1, 2, 3, 4, 5].map(checkout))).map((r) => r.status).sort();
    const made = await db.order.count({ where: { buyerId: b.user.id } });
    const more = [];
    for (let i = 0; i < 3; i += 1) { await add(); more.push((await checkout()).status); }
    return check(made === 1 && first.filter((code) => code === 201).length === 1 && !first.some((code) => code >= 500) && more.join() === '201,201,409' && await stockOf(p) === 7, `five at once: ${first}; next three: ${more}; stock ${await stockOf(p)}`);
  });

  const paidOrder = async (count = 1) => {
    const b = await user(); const products = [];
    for (let i = 0; i < count; i += 1) products.push(await product(s));
    const order = await buy(b, products.map((p) => [p.id, 1]));
    const [payment] = await paymentsOf(order.id);
    return { b, order, payment, items: await db.orderItem.findMany({ where: { orderId: order.id } }) };
  };
  const cancel = (b, item) => api('PATCH', `/orders/items/${item.id}/cancel`, { token: b.token });
  await row('REF-14', 'Race: a paid item is cancelled twice', 'one refund', () => rounds(async () => {
    const { b, payment, items: [item] } = await paidOrder();
    const codes = (await Promise.all([cancel(b, item), cancel(b, item)])).map((r) => r.status).sort();
    const back = await refunded({ paymentId: payment.id });
    const { refundedMinor } = await company.check(payment);
    return [codes.join() === '200,409' && back.length === 1 && refundedMinor === 1000, `${codes}, ${back.length} refund, ${refundedMinor} cents`];
  }));
  for (const [nextRefund, when] of [['LOST_BEFORE', 'before'], ['LOST_AFTER', 'after']]) {
    await row(`REF-15${when === 'before' ? 'a' : 'b'}`, `Refund answer lost ${when} the money was sent`, 'sent once', async () => {
      const { b, payment, items: [item] } = await paidOrder();
      await control({ nextRefund });
      await cancel(b, item);
      let refund;
      for (let i = 0; i < 50 && refund?.status !== 'SENDING'; i += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 50); });
        refund = await db.refundTransaction.findFirst({ where: { paymentId: payment.id } });
      }
      await new Promise((resolve) => { setTimeout(resolve, 300); });
      const unknown = (await db.refundTransaction.findFirst({ where: { paymentId: payment.id } })).status;
      await db.refundTransaction.update({ where: { id: refund.id }, data: { sentAt: ago(3 * 60_000) } });
      await runPaymentWork(); await runPaymentWork();
      const back = await refunded({ paymentId: payment.id });
      const { refundedMinor } = await company.check(payment);
      return check(unknown === 'SENDING' && back.length === 1 && refundedMinor === 1000, `without answer: ${unknown}; then ${back[0]?.status}, ${refundedMinor} of 1000 cents`);
    });
  }
  await row('REF-16', 'Race: two refunds for one payment', 'both arrive', () => rounds(async () => {
    const { b, payment, items } = await paidOrder(2);
    await Promise.all(items.map((item) => cancel(b, item)));
    for (let i = 0; i < 20 && await db.refundTransaction.count({ where: { paymentId: payment.id, status: { not: 'CONFIRMED' } } }); i += 1) {
      await runPaymentWork();
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
    const back = await db.refundTransaction.findMany({ where: { paymentId: payment.id } });
    const { refundedMinor } = await company.check(payment);
    return [back.length === 2 && back.every((r) => r.status === 'CONFIRMED') && refundedMinor === 2000, `${back.map((r) => r.status)}, ${refundedMinor} cents`];
  }));
}

async function out() {
  const owner = await user('owner');
  await db.user.update({ where: { id: owner.user.id }, data: { isAdmin: true } });
  const khqr = () => {
    const form = new FormData();
    Object.entries({ method: 'KHQR', accountName: 'SCENARIO', currentPassword: 'Passw0rd!23' }).forEach(([name, value]) => form.set(name, value));
    form.set('khqr', new Blob([PNG], { type: 'image/png' }), 'k.png');
    return form;
  };
  // A seller with payout details and one item of $10 that is ready to be paid out.
  const sale = async (s) => {
    const b = await user(); const p = await product(s);
    const order = await buy(b, [[p.id, 1]]);
    await db.orderItem.updateMany({ where: { orderId: order.id }, data: { status: 'DELIVERED', deliveredAt: ago(8 * 24 * HOUR) } });
    return { b, item: await db.orderItem.findFirst({ where: { orderId: order.id } }) };
  };
  const ready = async () => {
    const s = await seller();
    const r = await api('PUT', '/sellers/payout-details', { token: s.token, form: khqr() });
    if (r.status !== 200) throw new Error(`payout details failed: ${short(r)}`);
    return { s, ...await sale(s) };
  };
  // What the owner's page shows for a seller, and recording it.
  const shown = async (s) => (await api('GET', '/admin/payments', { token: owner.token })).data.toPay.find((r) => r.sellerId === s.user.id);
  const payout = ({ sellerId, items, paidOutMinor }) => api('POST', '/admin/payouts', { token: owner.token, body: { sellerId, items, paidOutMinor, reference: 'R1' } });
  const earnings = async (s) => (await api('GET', '/sellers/earnings', { token: s.token })).data;

  await row('OUT-01', 'Race: one payout recorded 5 times', 'saved once', () => rounds(async () => {
    const { s } = await ready(); const page = await shown(s);
    const codes = (await Promise.all([1, 2, 3, 4, 5].map(() => payout(page)))).map((r) => r.status).sort();
    const saved = await db.payout.count({ where: { sellerId: s.user.id } });
    const { readyMinor, paidOutMinor } = await earnings(s);
    return [codes.join() === '201,409,409,409,409' && saved === 1 && readyMinor === 0 && paidOutMinor === 1000, `${codes}, saved ${saved}`];
  }));
  await row('OUT-02', 'Race: a refund and a payout', 'the next payout is right', () => rounds(async () => {
    const { s, b, item } = await ready(); const page = await shown(s);
    const later = new Promise((resolve) => { setTimeout(resolve, Math.random() * 12); });
    const [request, first] = await Promise.all([
      later.then(() => api('POST', '/refunds', { token: b.token, body: refundBody(item.id, { requestedAmount: '4.00' }) })),
      payout(page),
    ]);
    const approved = await api('PATCH', `/refunds/seller/${request.data.refund?.id}`, { token: s.token, body: { status: 'APPROVED' } });
    const back = await refunded({ refundRequestId: request.data.refund?.id });
    await sale(s);
    const row2 = await shown(s);
    const next = row2.readyMinor;
    const second = await payout(row2);
    const { paidOutMinor, readyMinor } = await earnings(s);
    return [approved.status === 200 && back.length === 1 && second.status === 201 && paidOutMinor === 1600 && readyMinor === 0, `first payout ${first.status}, next ${next} cents, total ${paidOutMinor} of 1600`];
  }));
  await row('OUT-03', 'Others use the owner pages or a KHQR picture', '401 or 403, file not public', async () => {
    const { s, b } = await ready(); const other = await seller();
    const routes = [['GET', '/admin/payments'], ['POST', '/admin/payouts'], ['GET', `/admin/sellers/${s.user.id}/khqr`], ['POST', '/admin/refunds/x/retry'], ['POST', '/admin/refunds/x/done'], ['POST', '/admin/payments/x/done']];
    const codes = [];
    for (const token of [undefined, b.token, s.token, other.token]) for (const [method, url] of routes) codes.push((await api(method, url, { token, body: method === 'POST' ? {} : undefined })).status);
    const { khqrKey } = await db.payoutDetails.findUnique({ where: { sellerId: s.user.id } });
    const open = []; for (const url of [`/uploads/${khqrKey}`, `/private-uploads/${khqrKey}`, `/uploads/..%2fprivate-uploads%2f${khqrKey}`]) open.push((await fetch(ORIGIN + url)).status);
    const own = [(await api('GET', '/sellers/payout-details/khqr', { token: s.token })).status, (await api('GET', '/sellers/payout-details/khqr', { token: other.token })).status, (await api('GET', `/admin/sellers/${s.user.id}/khqr`, { token: owner.token })).status];
    return check(codes.slice(0, 6).every((c) => c === 401) && codes.slice(6).every((c) => c === 403) && !open.includes(200) && own.join() === '200,404,200', `nobody ${[...new Set(codes.slice(0, 6))]}; buyer and sellers ${[...new Set(codes.slice(6))]}; public addresses ${open}; own, other seller, owner: ${own}`);
  });
  for (const { khqrKey } of await db.payoutDetails.findMany({ where: { accountName: 'SCENARIO', khqrKey: { not: null } } })) {
    fs.rmSync(path.join(__dirname, '..', 'private-uploads', khqrKey), { force: true });
  }
}

async function war() {
  const s = await seller(); const b = await user();
  const p = await product(s);
  const policy = { enabled: true, type: 'seller', durationValue: 12, durationUnit: 'months', coverage: 'Parts and labour' };
  const set = await api('PUT', `/warranties/seller/products/${p.id}/policy`, { token: s.token, body: policy });
  if (set.status >= 300) console.log('  (warranty policy setup failed:', short(set), ')');
  const o = await buy(b, [[p.id, 1]]);
  const ent = () => db.warrantyEntitlement.findFirst({ where: { orderItem: { orderId: o.id } } });
  await row('WAR-01', 'Coverage snapshot at purchase', 'order keeps original policy', async () => {
    await api('PUT', `/warranties/seller/products/${p.id}/policy`, { token: s.token, body: { ...policy, durationValue: 1, durationUnit: 'days', coverage: 'Changed' } });
    const e = await ent();
    return check(e && e.durationValue === 12 && e.coverage === 'Parts and labour', e ? `entitlement ${e.durationValue} ${e.durationUnit}, coverage="${e.coverage}"` : 'no entitlement created');
  });
  let claimId;
  await row('WAR-02', 'Claim within warranty', 'accepted', async () => {
    const e = await ent();
    const r = await api('POST', `/warranties/entitlements/${e.id}/claims`, { token: b.token, body: { problem: 'Screen flickers' } });
    claimId = r.data.claim?.id;
    return check(r.status === 201, short(r));
  });
  await row('WAR-03', 'Claim after expiry', 'rejected', async () => {
    const p2 = await product(s);
    await api('PUT', `/warranties/seller/products/${p2.id}/policy`, { token: s.token, body: policy });
    const o2 = await buy(b, [[p2.id, 1]]);
    const e = await db.warrantyEntitlement.findFirst({ where: { orderItem: { orderId: o2.id } } });
    await db.warrantyEntitlement.update({ where: { id: e.id }, data: { expiresAt: new Date(Date.now() - 86400000) } });
    const r = await api('POST', `/warranties/entitlements/${e.id}/claims`, { token: b.token, body: { problem: 'Broken' } });
    return check(r.status === 409, short(r));
  });
  await row('WAR-04', 'Claim by another buyer', '403/404', async () => {
    const other = await user(); const e = await ent();
    const r = await api('POST', `/warranties/entitlements/${e.id}/claims`, { token: other.token, body: { problem: 'Mine now' } });
    return check([403, 404].includes(r.status), short(r));
  });
  await row('WAR-05', 'Item without warranty', 'no entitlement, claim rejected', async () => {
    const p3 = await product(s); const o3 = await buy(b, [[p3.id, 1]]);
    const n = await db.warrantyEntitlement.count({ where: { orderItem: { orderId: o3.id } } });
    const mine = ids((await api('GET', '/warranties/mine', { token: b.token })).data);
    return check(n === 0 && !mine.includes(p3.id), `entitlements=${n}; nothing to claim against (claim needs an entitlement id)`);
  });
  if (claimId) await api('PATCH', `/warranties/claims/${claimId}/cancel`, { token: b.token });
}

async function sup() {
  const s = await seller(); const b = await user(); const stranger = await user();
  const p = await product(s); const o = await buy(b, [[p.id, 1]]);
  let ticket;
  await row('SUP-01', 'Buyer opens ticket on own order', '201, seller notified', async () => {
    const r = await api('POST', '/support/tickets', { token: b.token, body: { sellerId: s.user.id, orderId: o.id, subject: 'Where is it?', body: 'Not arrived' } });
    ticket = r.data.ticket;
    const n = await db.notification.count({ where: { recipientId: s.user.id } });
    return check(r.status === 201 && n > 0, `${r.status}, seller notifications=${n}`);
  });
  await row('SUP-02', 'Ticket on someone else\'s order', '404', async () => {
    const r = await api('POST', '/support/tickets', { token: stranger.token, body: { sellerId: s.user.id, orderId: o.id, subject: 'x', body: 'y' } });
    return check(r.status === 404, `${short(r)}${r.status === 400 ? ' (rejected, but 400 not 404)' : ''}`);
  });
  await row('SUP-03', 'Owner sees all store tickets', 'all tickets', async () => {
    const b2 = await user(); const o2 = await buy(b2, [[p.id, 1]]);
    const t2 = await api('POST', '/support/tickets', { token: b2.token, body: { sellerId: s.user.id, orderId: o2.id, subject: 'Second', body: 'Hi' } });
    const r = ids((await api('GET', '/support/seller', { token: s.token })).data);
    return check(r.includes(ticket.id) && r.includes(t2.data.ticket.id), `sees first=${r.includes(ticket.id)}, second=${r.includes(t2.data.ticket.id)}`);
  });
  const staff = await user('staff');
  await api('POST', '/support/seller/staff', { token: s.token, body: { email: staff.email } });
  await row('SUP-04', 'Assigned staff sees assigned ticket', 'visible', async () => {
    await api('PATCH', `/support/seller/${ticket.id}`, { token: s.token, body: { assignedToId: staff.user.id } });
    const r = await api('GET', `/support/tickets/${ticket.id}`, { token: staff.token });
    return check(r.status === 200, `${r.status}`);
  });
  await row('SUP-05', 'Unassigned ticket hidden from staff', '404', async () => {
    const b3 = await user(); const o3 = await buy(b3, [[p.id, 1]]);
    const t = await api('POST', '/support/tickets', { token: b3.token, body: { sellerId: s.user.id, orderId: o3.id, subject: 'Unassigned', body: 'Hi' } });
    const r = await api('GET', `/support/tickets/${t.data.ticket.id}`, { token: staff.token });
    return check(r.status === 404, short(r));
  });
  await row('SUP-10', 'Internal notes hidden from buyer', 'note not in buyer response', async () => {
    const marker = `SECRET-NOTE-${run}`;
    const n = await api('POST', `/support/seller/${ticket.id}/notes`, { token: s.token, body: { body: marker } });
    const buyerView = ids((await api('GET', `/support/tickets/${ticket.id}`, { token: b.token })).data);
    const sellerView = ids((await api('GET', `/support/tickets/${ticket.id}`, { token: s.token })).data);
    const buyerNote = await api('POST', `/support/seller/${ticket.id}/notes`, { token: b.token, body: { body: 'buyer note' } });
    return check(n.status === 201 && !buyerView.includes(marker) && sellerView.includes(marker) && buyerNote.status === 403,
      `note ${n.status}; buyer sees=${buyerView.includes(marker)}, seller sees=${sellerView.includes(marker)}, buyer adding note=${buyerNote.status}`);
  });
  let attachUrl;
  await row('SUP-11', 'Attachment access', 'buyer+seller 200, stranger 404', async () => {
    const f = new FormData(); f.append('files', new Blob([PNG], { type: 'image/png' }), 'photo.png');
    const up = await api('POST', `/support/tickets/${ticket.id}/attachments`, { token: b.token, form: f });
    const att = (await db.supportAttachment.findFirst({ where: { ticketId: ticket.id } }));
    if (!att) return ['ERROR', `upload failed: ${short(up)}`];
    attachUrl = `/support/tickets/${ticket.id}/attachments/${att.id}`;
    const [rb, rs, rx] = await Promise.all([b, s, stranger].map((u) => api('GET', attachUrl, { token: u.token })));
    return check(rb.status === 200 && rs.status === 200 && rx.status === 404, `buyer ${rb.status}, seller ${rs.status}, stranger ${rx.status}`);
  });
  await row('SUP-12', 'Attachment not public', 'no unauthenticated access', async () => {
    const att = await db.supportAttachment.findFirst({ where: { ticketId: ticket.id } });
    const noAuth = await api('GET', attachUrl);
    const guess = await fetch(`${ORIGIN}/uploads/${att.storageKey}`);
    const guess2 = await fetch(`${ORIGIN}/private-uploads/${att.storageKey}`);
    return check(noAuth.status === 401 && guess.status === 404 && guess2.status === 404, `API no token ${noAuth.status}, /uploads/<key> ${guess.status}, /private-uploads/<key> ${guess2.status}`);
  });
  await row('SUP-06', 'Removed staff loses access', '404, assignment cleared', async () => {
    const r = await api('DELETE', `/support/seller/staff/${staff.user.id}`, { token: s.token });
    const g = await api('GET', `/support/tickets/${ticket.id}`, { token: staff.token });
    const t = await db.supportTicket.findUnique({ where: { id: ticket.id } });
    return check(r.status < 300 && g.status === 404 && !t.assignedToId, `remove ${r.status}, staff get ${g.status}, assignedTo=${t.assignedToId}`);
  });
  await row('SUP-07', 'Owner self-assigns', '200', async () => {
    const r = await api('PATCH', `/support/seller/${ticket.id}`, { token: s.token, body: { assignedToId: s.user.id } });
    return check(r.status === 200, short(r));
  });
  await row('SUP-09', 'Reply reopens RESOLVED', 'OPEN, notification', async () => {
    await api('PATCH', `/support/seller/${ticket.id}`, { token: s.token, body: { status: 'RESOLVED' } });
    const before = await db.notification.count({ where: { recipientId: s.user.id } });
    const r = await api('POST', `/support/tickets/${ticket.id}/messages`, { token: b.token, body: { body: 'Still broken' } });
    const t = await db.supportTicket.findUnique({ where: { id: ticket.id } });
    const after = await db.notification.count({ where: { recipientId: s.user.id } });
    return check(r.status === 201 && t.status === 'OPEN' && after > before, `${r.status}, status=${t.status}, new seller notifications=${after - before}`);
  });
  await row('SUP-08', 'CLOSED is terminal', '409', async () => {
    await api('PATCH', `/support/seller/${ticket.id}`, { token: s.token, body: { status: 'CLOSED' } });
    const r = await api('PATCH', `/support/seller/${ticket.id}`, { token: s.token, body: { status: 'OPEN' } });
    const m = await api('POST', `/support/tickets/${ticket.id}/messages`, { token: b.token, body: { body: 'hello?' } });
    return check(r.status === 409 && m.status === 409, `reopen ${r.status}, message ${m.status}`);
  });
}

async function sec() {
  await row('SEC-01', 'IDOR on orders', 'cannot read or act on another buyer\'s order', async () => {
    const s = await seller(); const a = await user(); const bb = await user();
    const p = await product(s); const o = await buy(a, [[p.id, 1]]);
    const list = ids((await api('GET', '/orders/mine', { token: bb.token })).data);
    const it = await db.orderItem.findFirst({ where: { orderId: o.id } });
    const ticket = await api('POST', '/support/tickets', { token: bb.token, body: { sellerId: s.user.id, orderId: o.id, subject: 'x', body: 'y' } });
    const refund = await api('POST', '/refunds', { token: bb.token, body: refundBody(it.id) });
    return check(!list.includes(o.id) && ticket.status >= 400 && refund.status === 404,
      `no order-by-id route; B's list contains A's order=${list.includes(o.id)}, ticket on A's order ${ticket.status}, refund on A's item ${refund.status}`);
  });
  await row('SEC-02', 'IDOR on products', 'see PROD-04', async () => ['NA', 'duplicate of PROD-04/PROD-05']);
  await row('SEC-03', 'Mass assignment', 'fields ignored', async () => {
    const email = `mass-${run}@scenario.test`;
    const r = await api('POST', '/auth/register', { body: { email, password: 'Passw0rd!23', fullName: 'Mass', isSeller: true, role: 'ADMIN' } });
    const u = await db.user.findUnique({ where: { email } });
    const s = await seller(); const victim = await seller();
    const p = await api('POST', '/products', { token: s.token, body: { title: 'm', description: 'd', price: 1, stock: 1, sellerId: victim.user.id, status: 'PUBLISHED', categoryId: anyCategory } });
    const owner = (await db.product.findUnique({ where: { id: (p.data.product || p.data).id } }))?.sellerId;
    const b = await user(); const pp = await product(s);
    await api('POST', '/cart', { token: b.token, body: { productId: pp.id, quantity: 1 } });
    const co = await api('POST', '/orders/checkout', { token: b.token, body: { ...how, shippingAddress: addr, status: 'PAID', total: 0.01, paidAt: new Date() } });
    const ord2 = await db.order.findUnique({ where: { id: co.data.order.id } });
    const ok = r.status === 201 && !u.isSeller && owner === s.user.id && ord2.status === 'PENDING' && Number(ord2.total ?? ord2.totalAmount ?? 10) === 10;
    return check(ok, `register isSeller=${u.isSeller}; product owner is creator=${owner === s.user.id}; order status=${ord2.status}, total=${ord2.total ?? ord2.totalAmount}`);
  });
  await row('SEC-04', 'Script / SQL-like strings', 'stored verbatim, search safe', async () => {
    const s = await seller();
    const title = `<script>alert(1)</script> ' OR 1=1; -- ${run}`;
    const p = await product(s, { title });
    const back = await api('GET', `/products/${p.id}`);
    const search = await api('GET', `/products?q=${encodeURIComponent("' OR 1=1; --")}`);
    const webDanger = require('child_process').execSync('git grep -l dangerouslySetInnerHTML -- apps/web apps/mobile || true', { cwd: path.join(__dirname, '..', '..') }).toString().trim();
    return check((back.data.product?.title ?? back.data.title) === title && search.status === 200 && !webDanger,
      `stored verbatim=${(back.data.product?.title ?? back.data.title) === title}, search ${search.status}, dangerouslySetInnerHTML in UI: ${webDanger || 'none'} (React escapes text)`);
  });
  await row('SEC-05', 'Rate limiting on auth', 'ten 401s, then 429', async () => {
    const u = await user(); const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await api('POST', '/auth/login', { body: { email: u.email, password: 'wrong' } })).status);
    return check(statuses.slice(0, 10).every((s) => s === 401) && statuses[10] === 429, `11 bad logins: ${statuses.join(' ')}`);
  });
  await row('SEC-06', 'Errors leak no secrets', 'no stack, no secret', async () => {
    const secret = (fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^JWT_SECRET="?([^"\n]+)/m) || [])[1] || '@@none@@';
    const s = await seller();
    const probes = [
      await api('GET', '/products/not-a-uuid'), await api('POST', '/auth/login', { body: { email: 1 } }),
      await api('POST', '/products', { token: s.token, body: { title: 'x', description: 'd', price: 1, stock: 1, categoryId: 'nope' } }),
      await api('POST', '/orders/checkout', { token: s.token, body: { ...how, addressId: 'x', shippingAddress: {} } }),
      await api('GET', '/cart', { token: 'garbage' }),
      await (async () => { const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' }); return { status: r.status, data: await r.text() }; })(),
    ];
    const leaks = probes.filter((r) => /at \w+ \(|\\src\\|\/src\/|prisma\.|Invalid `|node_modules/.test(ids(r.data)) || ids(r.data).includes(secret));
    return check(leaks.length === 0, `${probes.map((r) => r.status).join(',')}; leaking responses=${leaks.length}${leaks.length ? `: ${short(leaks[0])}` : ''}`);
  });
  await row('SEC-07', 'Upload path traversal', 'stored under uploads/', async () => {
    const s = await seller();
    const r = await api('POST', '/sellers/images', { token: s.token, form: imageForm([[PNG, '../../evil.png', 'image/png']]) });
    const url = (r.data.images || r.data.urls || [])[0] || '';
    createdUploads.push(url);
    const name = url.split('/').pop();
    const inside = name && fs.existsSync(path.join(__dirname, '..', 'uploads', name));
    const escaped = fs.existsSync(path.join(__dirname, '..', '..', 'evil.png')) || fs.existsSync(path.join(__dirname, '..', 'evil.png'));
    return check(r.status < 300 && inside && !escaped && !url.includes('evil'), `${r.status}, saved as ${name} inside uploads/=${!!inside}, escaped=${escaped}`);
  });
  await row('SEC-08', '.env not committed', 'absent from git', async () => {
    const tracked = require('child_process').execSync('git ls-files', { cwd: path.join(__dirname, '..', '..') }).toString().split('\n').filter((f) => /(^|\/)\.env(\.[^/]*)?$/.test(f) && !/example/.test(f));
    return check(tracked.length === 0, tracked.length ? `tracked: ${tracked.join(', ')}` : 'no .env files tracked; .gitignore covers .env*');
  });
}

// ---------- main ----------
(async () => {
  const [{ current_database: name }] = await db.$queryRaw`select current_database()`;
  if (name !== 'shopwithme_test') throw new Error(`Refusing to run: connected to "${name}", expected shopwithme_test`);
  const health = await fetch(`${ORIGIN}/health`).catch(() => null);
  if (!health?.ok) throw new Error(`Backend not reachable at ${ORIGIN}`);
  const probe = await api('GET', '/products?pageSize=1');
  const devTotal = (await db.product.count({ where: { status: 'PUBLISHED', isActive: true } }));
  if (probe.data.total !== devTotal) throw new Error(`Backend at ${API} is not using shopwithme_test (API total ${probe.data.total} vs test DB ${devTotal})`);
  console.log(`Running against ${API} / db ${name}, run id ${run}\n`);
  for (const section of [auth, sell, prod, img, cart, chk, ord, ref, pays, out, war, sup, sec]) {
    try { await section(); } catch (e) { console.log(`ERROR    section ${section.name} setup: ${e.message}`); results.push({ id: `${section.name}-setup`, verdict: 'ERROR', actual: e.message }); }
  }
  for (const u of createdUploads.filter(Boolean)) {
    const f = path.join(__dirname, '..', 'uploads', u.split('/').pop());
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  for (const a of await db.supportAttachment.findMany({ where: { ticket: { subject: { not: '' } } }, select: { storageKey: true } })) {
    const f = path.join(__dirname, '..', 'private-uploads', a.storageKey);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  const tally = results.reduce((t, r) => ({ ...t, [r.verdict]: (t[r.verdict] || 0) + 1 }), {});
  console.log(`\n${JSON.stringify(tally)}`);
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(results, null, 2));
  await db.$disconnect();
})().catch(async (e) => { console.error(e.message); await db.$disconnect(); process.exit(1); });
