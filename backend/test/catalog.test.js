const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { categoryLabelKey } = require('../../packages/shared/src/i18n');
const km = require('../../packages/shared/src/i18n/km');
const { parseCatalogQuery, searchWhere, KHMER_CATEGORIES } = require('../src/utils/catalogQuery');

const ON_SALE = { status: 'PUBLISHED', isActive: true };
const like = (contains) => ({ contains, mode: 'insensitive' });

// Loads the product controller with a stand-in for Prisma.
function controller(t, prisma) {
  const prismaPath = require.resolve('../src/config/prisma.js');
  const target = require.resolve(path.join('..', 'src', 'controllers', 'productController.js'));
  const before = require.cache[prismaPath];
  require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prisma };
  delete require.cache[target];
  t.after(() => {
    delete require.cache[target];
    if (before) require.cache[prismaPath] = before; else delete require.cache[prismaPath];
  });
  return require(target);
}
function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

test('every word must match, in any field', () => {
  const { groups, orderBy } = parseCatalogQuery({ q: ' red  nike ', sort: 'newest' });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].AND.length, 2);
  for (const [index, word] of ['red', 'nike'].entries()) {
    assert.deepEqual(groups[0].AND[index].OR, [
      { title: like(word) },
      { brand: like(word) },
      { description: like(word) },
      { category: { is: { name: like(word) } } },
      { seller: { is: { sellerProfile: { is: { storeName: like(word) } } } } },
    ]);
  }
  assert.deepEqual(orderBy, [{ createdAt: 'desc' }, { id: 'asc' }]);
});

test('% _ and \\ are ordinary characters', () => {
  const [condition] = searchWhere('100%_\\', (text) => [{ title: text }]);
  assert.deepEqual(condition, { OR: [{ title: like('100\\%\\_\\\\') }] });
});

test('long searches are cut to 100 characters and 8 words, and invisible characters split or disappear', () => {
  const words = (q) => searchWhere(q, (text) => [{ title: text }]).map((condition) => condition.OR[0].title.contains);
  assert.deepEqual(words('😀'.repeat(101)), ['😀'.repeat(100)]);
  assert.deepEqual(words('a b c d e f g h i j'), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  assert.deepEqual(words('ទូរស័ព្ទ​ដៃ'), ['ទូរស័ព្ទ', 'ដៃ']); // Khmer often has zero-width spaces between words
  assert.deepEqual(words('a\0b'), ['ab']); // PostgreSQL refuses this character
  for (const q of ['', '  ', undefined, ['a', 'b'], { a: 1 }]) assert.deepEqual(words(q), []);
});

test('a category is found by its Khmer name, and the names match the apps', () => {
  for (const [name, khmer] of Object.entries(KHMER_CATEGORIES)) {
    assert.equal(khmer, km[categoryLabelKey(name)], name);
    const { groups } = parseCatalogQuery({ q: khmer.split(/\s/)[0], sort: 'newest' });
    const inKhmer = groups[0].AND[0].OR.find((condition) => condition.category?.is.name.in);
    assert.ok(inKhmer.category.is.name.in.includes(name), name);
  }
  assert.deepEqual(Object.keys(KHMER_CATEGORIES).sort(), ['Beauty', 'Electronics', 'Fashion', 'Home & Living', 'Other', 'Sports', 'Toys']);
});

test('price limits: min and max include the value, below does not', () => {
  const price = (query) => parseCatalogQuery(query).groups[0].priceAmount;
  assert.deepEqual(price({ minPrice: '25', belowPrice: '100' }), { gte: 25, lt: 100 });
  assert.deepEqual(price({ minPrice: '0', maxPrice: '19.99' }), { gte: 0, lte: 19.99 });
  assert.equal(price({}), undefined);
});

test('sorting', () => {
  const sort = (query) => parseCatalogQuery(query).orderBy[0];
  assert.deepEqual(sort({ sort: 'price-low' }), { priceAmount: 'asc' });
  assert.deepEqual(sort({ q: 'a', sort: 'price-high' }), { priceAmount: 'desc' });
  assert.deepEqual(sort({ sort: 'best' }), { createdAt: 'desc' });
  for (const sorted of ['price-low', 'price-high', 'newest', 'best']) assert.deepEqual(parseCatalogQuery({ sort: sorted }).orderBy[1], { id: 'asc' });
});

test('odd values fall back to the defaults', () => {
  const odd = [
    { q: ['a', 'b'] }, { category: ['a', 'b'] }, { categoryId: { x: '1' } }, { sort: 'toString' }, { sort: ['newest', 'best'] },
    { minPrice: 'abc' }, { maxPrice: '-1' }, { belowPrice: '1e300' }, { minPrice: ['1', '2'] }, { minPrice: '' }, { maxPrice: 'Infinity' },
  ];
  for (const query of odd) {
    assert.deepEqual(parseCatalogQuery(query), { groups: [ON_SALE], orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }, JSON.stringify(query));
  }
  assert.deepEqual(parseCatalogQuery({ category: 'Toys' }).groups, [{ ...ON_SALE, category: { is: { name: 'Toys' } } }]);
  assert.deepEqual(parseCatalogQuery({ categoryId: 'id-1' }).groups, [{ ...ON_SALE, categoryId: 'id-1' }]);
});

// Products 1-3 match by name and 4-7 elsewhere. The second group is the one that excludes name matches.
const byName = ['1', '2', '3'];
const elsewhere = ['4', '5', '6', '7'];
const pick = (where) => (where.NOT ? elsewhere : byName);

test('best match lists name matches first, then the rest, across pages', async (t) => {
  const seen = [];
  const { listProducts } = controller(t, { product: {
    count: async ({ where }) => pick(where).length,
    findMany: async ({ where, skip, take }) => { seen.push(where); return pick(where).slice(skip, skip + take).map((id) => ({ id, images: '[]' })); },
  } });
  const page = async (number) => {
    const res = response();
    await listProducts({ query: { q: 'phone', page: String(number), pageSize: '2' } }, res);
    return [res.body.items.map((item) => item.id), res.body.total];
  };
  assert.deepEqual(await page(1), [['1', '2'], 7]);
  assert.deepEqual(await page(2), [['3', '4'], 7]);
  assert.deepEqual(await page(3), [['5', '6'], 7]);
  assert.deepEqual(await page(4), [['7'], 7]);
  assert.deepEqual(await page(5), [[], 7]);
  const nameMatch = [{ OR: [{ title: like('phone') }] }];
  assert.deepEqual(seen[0], { ...ON_SALE, AND: nameMatch });
  const rest = seen.find((where) => where.NOT);
  assert.deepEqual(rest.NOT, { AND: nameMatch });
  assert.equal(rest.AND.length, 1);
});

test('odd pages and page sizes give whole, bounded numbers', async (t) => {
  let used;
  const { listProducts, listSellerProducts } = controller(t, { product: {
    count: async () => Infinity,
    findMany: async ({ skip, take }) => { used = { skip, take }; return []; },
  } });
  for (const list of [listProducts, listSellerProducts]) {
    for (const query of [{ page: '1e300' }, { page: '-5' }, { page: '2.5', pageSize: '2.5' }, { page: ['1', '2'] }, { pageSize: '9999' }, { pageSize: '-1' }, { categoryId: ['a', 'b'], q: ['a', 'b'] }]) {
      used = null;
      await list({ query, user: { id: 's' } }, response());
      assert.ok(Number.isInteger(used.skip) && used.skip >= 0 && used.skip < 2 ** 31, JSON.stringify([query, used]));
      assert.ok(Number.isInteger(used.take) && used.take >= 1 && used.take <= 50, JSON.stringify([query, used]));
    }
  }
});

test('category counts use the same search and price, whatever category is chosen', async (t) => {
  let where;
  const { listCategories } = controller(t, {
    category: { findMany: async () => [{ id: 'a', name: 'Beauty' }, { id: 'b', name: 'Toys' }] },
    product: { groupBy: async (args) => { where = args.where; return [{ categoryId: 'a', _count: 4 }, { categoryId: null, _count: 2 }]; } },
  });
  const res = response();
  await listCategories({ query: { q: 'phone', minPrice: '25', category: 'Toys' } }, res);
  assert.deepEqual(res.body, { categories: [{ id: 'a', name: 'Beauty', count: 4 }, { id: 'b', name: 'Toys', count: 0 }], total: 6 });
  assert.deepEqual(where, parseCatalogQuery({ q: 'phone', minPrice: '25', sort: 'newest' }).groups[0]);
});

test("the seller's list ignores capitals and sorts prices as numbers", async (t) => {
  let args;
  const { listSellerProducts } = controller(t, { product: { count: async () => 0, findMany: async (given) => { args = given; return []; } } });
  await listSellerProducts({ query: { q: 'Phone', sort: 'price' }, user: { id: 's' } }, response());
  assert.deepEqual(args.where, { sellerId: 's', AND: [{ OR: [{ title: like('Phone') }, { sku: like('Phone') }] }] });
  assert.deepEqual(args.orderBy, [{ priceAmount: 'asc' }, { id: 'asc' }]);
  for (const sort of ['toString', 'constructor', ['price', 'name']]) {
    await listSellerProducts({ query: { sort }, user: { id: 's' } }, response());
    assert.deepEqual(args.orderBy, [{ createdAt: 'desc' }, { id: 'asc' }], String(sort));
  }
});

// --- Saving products ---

const CATEGORY_ERROR = { error: 'Choose a category to publish this product', field: 'categoryId' };
const draft = { title: 'Lamp', description: 'A lamp', price: 5, stock: 1 };

test('publishing needs a category, and a draft does not', async (t) => {
  const saved = [];
  const { createProduct } = controller(t, { product: { create: async ({ data }) => { saved.push(data); return { id: 'p', ...data }; } } });
  const create = async (body) => { const res = response(); await createProduct({ body: { ...draft, ...body }, user: { id: 's' } }, res); return res; };
  for (const body of [{}, { status: 'PUBLISHED', categoryId: '' }, { status: 'PUBLISHED', categoryId: null }]) {
    const res = await create(body);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, CATEGORY_ERROR);
  }
  assert.equal(saved.length, 0);
  assert.equal((await create({ status: 'DRAFT' })).statusCode, 201);
  assert.equal((await create({ status: 'PUBLISHED', categoryId: 'c' })).statusCode, 201);
});

test('editing: a category is needed to publish or stay published, but an older product without one can change its stock', async (t) => {
  let existing;
  const { updateProduct } = controller(t, { product: {
    findUnique: async () => existing,
    update: async ({ data }) => ({ ...existing, ...data }),
  } });
  const update = async (current, body) => {
    existing = { id: 'p', sellerId: 's', ...draft, price: '5', images: '[]', lowStockThreshold: 5, trackInventory: true, categoryId: null, ...current };
    const res = response();
    await updateProduct({ params: { id: 'p' }, body, user: { id: 's' } }, res);
    return res;
  };
  const refused = [
    [{ status: 'UNPUBLISHED' }, { status: 'PUBLISHED' }],
    [{ status: 'PUBLISHED' }, { title: 'New name', categoryId: null, status: 'PUBLISHED' }],
    [{ status: 'PUBLISHED', categoryId: 'c' }, { categoryId: '' }],
  ];
  for (const [current, body] of refused) {
    const res = await update(current, body);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.deepEqual(res.body, CATEGORY_ERROR);
  }
  const allowed = [
    [{ status: 'PUBLISHED' }, { stock: 9 }],
    [{ status: 'PUBLISHED' }, { status: 'UNPUBLISHED' }],
    [{ status: 'DRAFT' }, { title: 'New name', categoryId: null }],
    [{ status: 'UNPUBLISHED', categoryId: 'c' }, { status: 'PUBLISHED' }],
    [{ status: 'UNPUBLISHED' }, { status: 'PUBLISHED', categoryId: 'c' }],
  ];
  for (const [current, body] of allowed) assert.equal((await update(current, body)).statusCode, 200, JSON.stringify(body));
});

test('a price above the limit is refused', async (t) => {
  const { createProduct } = controller(t, { product: { create: async ({ data }) => data } });
  for (const [price, status] of [[999_999_999_999, 201], [1e12, 400], ['1e300', 400]]) {
    const res = response();
    await createProduct({ body: { ...draft, categoryId: 'c', price }, user: { id: 's' } }, res);
    assert.equal(res.statusCode, status, String(price));
    if (status === 400) assert.equal(res.body.error, 'Selling price is too high');
  }
});

test('Other comes last in the category list', async (t) => {
  const names = ['Beauty', 'Other', 'Toys'];
  const { listCategories } = controller(t, {
    category: { findMany: async () => names.map((name) => ({ id: name, name })) },
    product: { groupBy: async () => [] },
  });
  const res = response();
  await listCategories({ query: {} }, res);
  assert.deepEqual(res.body.categories.map((category) => category.name), ['Beauty', 'Toys', 'Other']);
});
