// Turns the query string of the product lists into Prisma conditions.
const ON_SALE = { status: 'PUBLISHED', isActive: true };
const MAX_PRICE = 999_999_999_999; // Product.priceAmount can't hold absurdly large numbers
const NEWEST = [{ createdAt: 'desc' }, { id: 'asc' }]; // id last in every sort, so pages never overlap
const SORTS = new Map([
  ['newest', NEWEST],
  ['price-low', [{ priceAmount: 'asc' }, { id: 'asc' }]],
  ['price-high', [{ priceAmount: 'desc' }, { id: 'asc' }]],
]);
// So a search in Khmer finds a category. Same names as packages/shared/src/i18n/km.js; test/catalog.test.js checks that they match.
const KHMER_CATEGORIES = {
  Beauty: 'សម្រស់',
  Electronics: 'គ្រឿងអេឡិចត្រូនិក',
  Fashion: 'ម៉ូដ',
  'Home & Living': 'គេហដ្ឋាន និងការរស់នៅ',
  Sports: 'កីឡា',
  Toys: 'ប្រដាប់ក្មេងលេង',
  Other: 'ផ្សេងៗ',
};

// A value sent twice arrives as an array and counts as not sent. PostgreSQL refuses \0 in text.
const text = (value) => (typeof value === 'string' ? value.replaceAll('\0', '').trim() : '');

function price(value) {
  const amount = Number(text(value) || NaN);
  return amount >= 0 && amount <= MAX_PRICE ? amount : undefined;
}

// One condition per word. `fields` gets the filter for a word, and the word, and returns the places where it may match.
function searchWhere(q, fields) {
  const words = [...text(q)].slice(0, 100).join('').split(/[\s\u200B]+/).filter(Boolean).slice(0, 8);
  return words.map((word) => ({
    // Without the backslash, % and _ match anything.
    OR: fields({ contains: word.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' }, word),
  }));
}

function publicFields(match, word) {
  const inKhmer = Object.keys(KHMER_CATEGORIES).filter((name) => KHMER_CATEGORIES[name].includes(word));
  return [
    { title: match },
    { brand: match },
    { description: match },
    { category: { is: { name: match } } },
    { seller: { is: { sellerProfile: { is: { storeName: match } } } } },
    ...(inKhmer.length ? [{ category: { is: { name: { in: inKhmer } } } }] : []),
  ];
}

// Listing the groups one after the other gives every result once, in order.
function parseCatalogQuery(query) {
  const limits = Object.entries({ gte: price(query.minPrice), lte: price(query.maxPrice), lt: price(query.belowPrice) })
    .filter(([, amount]) => amount !== undefined);
  const category = text(query.category);
  const categoryId = text(query.categoryId);
  const anywhere = searchWhere(query.q, publicFields);
  const filters = {
    ...ON_SALE,
    ...(category ? { category: { is: { name: category } } } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(limits.length ? { priceAmount: Object.fromEntries(limits) } : {}),
  };
  const all = anywhere.length ? { ...filters, AND: anywhere } : filters;
  if (!anywhere.length || SORTS.has(query.sort)) return { groups: [all], orderBy: SORTS.get(query.sort) || NEWEST };
  // Best match: products with every word in the name, then the rest.
  const inName = searchWhere(query.q, (match) => [{ title: match }]);
  return { groups: [{ ...filters, AND: inName }, { ...all, NOT: { AND: inName } }], orderBy: NEWEST };
}

function paging(query, defaultSize) {
  const whole = (value, fallback, max) => Math.min(max, Math.max(1, Math.floor(Number(text(value))) || fallback));
  const page = whole(query.page, 1, 1_000_000);
  const pageSize = whole(query.pageSize, defaultSize, 50);
  return { page, pageSize, skip: (page - 1) * pageSize };
}

// Categories by name, with Other at the end.
function otherLast(categories) {
  return [...categories].sort((a, b) => (a.name === 'Other') - (b.name === 'Other'));
}

module.exports = { KHMER_CATEGORIES, MAX_PRICE, text, searchWhere, parseCatalogQuery, paging, otherLast };
