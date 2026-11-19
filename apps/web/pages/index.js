import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function EmptyCartIllustration() {
  return (
    <svg className="empty-cart-art" viewBox="0 0 240 150" fill="none" role="img" aria-label="An empty shopping cart">
      <defs>
        <linearGradient id="cart-body-gradient" x1="77" y1="43" x2="160" y2="108" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A8B9FF" />
          <stop offset="1" stopColor="#6D8FFF" />
        </linearGradient>
        <linearGradient id="cart-handle-gradient" x1="69" y1="39" x2="96" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#798EFF" />
          <stop offset="1" stopColor="#438CFF" />
        </linearGradient>
      </defs>
      <ellipse cx="121" cy="129" rx="79" ry="12" fill="#8099FF" fillOpacity=".1" />
      <path d="M82 42H67a7 7 0 0 0 0 14h13l13 51a8 8 0 0 0 8 6h54a8 8 0 0 0 7.7-5.8L176 68H88" stroke="url(#cart-handle-gradient)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m91 68 8 36h55l12-36H91Z" fill="url(#cart-body-gradient)" fillOpacity=".9" />
      <path d="m105 75 4 24m21-24v24m19-24-5 24" stroke="white" strokeOpacity=".52" strokeWidth="4" strokeLinecap="round" />
      <circle cx="105" cy="121" r="8" fill="#5588FF" />
      <circle cx="153" cy="121" r="8" fill="#AAB8DA" />
      <circle cx="105" cy="121" r="3" fill="white" fillOpacity=".65" />
      <circle cx="153" cy="121" r="3" fill="white" fillOpacity=".65" />
      <path d="m185 34 8-8m3 22 11-2m-27-23 1-10" stroke="#7793FF" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export default function Home() {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('popular');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProducts = useCallback(async (searchTerm = '') => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.listProducts(searchTerm ? { q: searchTerm } : {});
      setProducts(data.items || []);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'We could not load products. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const categories = useMemo(() => (
    [...new Set(products.map((product) => product.category?.name).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  ), [products]);

  const visibleProducts = useMemo(() => {
    const filtered = products.filter((product) => category === 'all' || product.category?.name === category);
    if (sort === 'price-low') return [...filtered].sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === 'price-high') return [...filtered].sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === 'newest') return [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return filtered;
  }, [products, category, sort]);

  function handleSearch(event) {
    event.preventDefault();
    setCategory('all');
    loadProducts(query.trim());
  }

  return (
    <div className="marketplace-page">
      <section className="marketplace-hero" aria-labelledby="marketplace-title">
        <div className="hero-bag-mark" aria-hidden="true">
          <svg viewBox="0 0 40 40" fill="none">
            <defs>
              <linearGradient id="hero-bag-gradient" x1="7" y1="5" x2="33" y2="36" gradientUnits="userSpaceOnUse">
                <stop stopColor="#8497FF" />
                <stop offset="1" stopColor="#2785FF" />
              </linearGradient>
            </defs>
            <path d="M12.5 14V11a7.5 7.5 0 0 1 15 0v3" stroke="#5578FF" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M8 14.5h24l2 19H6l2-19Z" fill="url(#hero-bag-gradient)" />
            <path d="M12 18v10" stroke="white" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <h1 id="marketplace-title">Marketplace</h1>
        <p className="hero-subtitle">Discover amazing products at great prices</p>
        <form className="search-bar" role="search" onSubmit={handleSearch}>
          <span className="search-leading-icon"><SearchIcon /></span>
          <input
            aria-label="Search products"
            className="search-input"
            placeholder="Search products..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="search-submit" type="submit" aria-label="Search">
            <SearchIcon />
          </button>
        </form>
      </section>

      <section className="marketplace-panel" aria-label="Marketplace products">
        <div className="marketplace-toolbar">
          <label className="select-shell">
            <span className="toolbar-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
                <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
                <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
                <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
              </svg>
            </span>
            <span className="sr-only">Filter by category</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="all">All Products</option>
              {categories.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <svg className="select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m7 10 5 5 5-5" />
            </svg>
          </label>
          <label className="select-shell sort-shell">
            <span className="toolbar-icon sort-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 4v15m0-15L5 7m3-3 3 3M16 20V5m0 15 3-3m-3 3-3-3" />
              </svg>
            </span>
            <span className="sr-only">Sort products</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="popular">Sort by: Popular</option>
              <option value="newest">Sort by: Newest</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
            </select>
            <svg className="select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m7 10 5 5 5-5" />
            </svg>
          </label>
        </div>

        {error ? (
          <div className="marketplace-message error-message" role="alert">{error}</div>
        ) : loading ? (
          <div className="marketplace-message" role="status">Finding your next favorite thing...</div>
        ) : visibleProducts.length ? (
          <div className="product-grid">
            {visibleProducts.map((product) => (
              <Link key={product.id} href={`/products/${product.id}`} className="product-card">
                <div className="product-image">
                  {product.images?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={product.images[0]} alt={product.title} />
                  ) : (
                    <span className="product-image-placeholder" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="3" y="4" width="18" height="16" rx="3" />
                        <circle cx="9" cy="10" r="1.5" />
                        <path d="m21 15-5-5L5 20" />
                      </svg>
                    </span>
                  )}
                </div>
                <div className="product-copy">
                  {product.category?.name && <span className="product-category">{product.category.name}</span>}
                  <h2>{product.title}</h2>
                  <p className="product-seller">{product.seller?.sellerProfile?.storeName || product.seller?.fullName}</p>
                  <p className="product-price">${Number(product.price).toFixed(2)}</p>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-state" role="status">
            <EmptyCartIllustration />
            <h2>{products.length ? 'No products in this category.' : query.trim() ? 'No products found.' : 'No products yet.'}</h2>
            <p>{products.length || query.trim() ? 'Try another search or browse all products.' : 'Check back later for amazing products!'}</p>
          </div>
        )}
      </section>
    </div>
  );
}
