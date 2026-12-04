import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import GlassSelect from '../components/GlassSelect';
import { api, assetUrl } from '../lib/api';
import {
  PRICE_OPTIONS, PRICE_SLIDER_MAX, PRICE_SLIDER_STEP, VIEW_MODES, formatBudget, filterProducts, sortProducts, splitFeatured,
} from '@shopwithme/shared';

const VIEW_STORAGE_KEY = 'swm.view';

const categoryFilters = [
  { value: 'all', label: 'All Products', icon: 'all' },
  { value: 'Electronics', label: 'Electronics', icon: 'electronics' },
  { value: 'Fashion', label: 'Fashion', icon: 'fashion' },
  { value: 'Home & Living', label: 'Home & Living', icon: 'home' },
];

const priceScale = [0, 125, 250, PRICE_SLIDER_MAX];

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function CategoryIcon({ name }) {
  if (name === 'electronics') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8m-4-4v4" />
      </svg>
    );
  }

  if (name === 'fashion') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m16 3 5 3-2.5 5-3-1.5V21h-7V9.5L5.5 11 3 6l5-3 2 2h4l2-2Z" />
      </svg>
    );
  }

  if (name === 'home') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v12h14V9M9 21v-7h6v7" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function ChevronIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 4 4L19 6" />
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

const viewOptions = [
  { value: 'grid', label: 'Grid view' },
  { value: 'featured', label: 'Featured view' },
  { value: 'list', label: 'List view' },
];

function ViewIcon({ name }) {
  if (name === 'featured') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="11" height="16" rx="2" />
        <rect x="16.5" y="4" width="4.5" height="7" rx="1.5" />
        <rect x="16.5" y="13" width="4.5" height="7" rx="1.5" />
      </svg>
    );
  }
  if (name === 'list') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="5" height="5" rx="1.2" />
        <rect x="3" y="14.5" width="5" height="5" rx="1.2" />
        <path d="M11 7h10M11 17h10" />
      </svg>
    );
  }
  return <CategoryIcon name="all" />;
}

// variant: 'grid' (vertical card), 'hero' (Featured find), 'row' (image left), 'list' (compact row, price right).
function ProductCard({ product, variant }) {
  return (
    <Link href={`/products/${product.id}`} className={`product-card product-card--${variant}`}>
      <div className="product-image">
        {variant === 'hero' && <span className="product-featured-pill">Featured find</span>}
        {product.images?.[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(product.images[0])} alt={product.title} />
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
  );
}

function FeaturedProducts({ products }) {
  const { hero, side, rest } = splitFeatured(products);
  return (
    <div className="product-featured">
      <div className={`product-featured-top${side.length ? '' : ' is-single'}`}>
        <ProductCard product={hero} variant="hero" />
        {side.length > 0 && (
          <div className="product-featured-side">
            {side.map((product) => <ProductCard key={product.id} product={product} variant="row" />)}
          </div>
        )}
      </div>
      {rest.length > 0 && (
        <div className="product-featured-rest">
          {rest.map((product) => <ProductCard key={product.id} product={product} variant="row" />)}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('newest');
  const [priceRange, setPriceRange] = useState('any');
  // Applied range filters the grid; the draft follows the slider until "Show N products".
  const [customRange, setCustomRange] = useState({ min: 0, max: PRICE_SLIDER_MAX });
  const [draftRange, setDraftRange] = useState({ min: 0, max: PRICE_SLIDER_MAX });
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [view, setView] = useState('grid');

  // Saved view loads after the first render so server and browser HTML match (no hydration warning).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (VIEW_MODES.includes(saved)) setView(saved);
    } catch {
      // Storage blocked (private mode): keep the default view.
    }
  }, []);

  function changeView(next) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice still applies for this visit.
    }
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [activeCategoryIndex, setActiveCategoryIndex] = useState(0);
  const categoryFilterRef = useRef(null);
  const categoryTriggerRef = useRef(null);
  const categoryOptionRefs = useRef([]);
  const budgetDialogRef = useRef(null);

  // Native modal dialog gives us the backdrop, Esc-to-close, focus trap and focus return for free.
  useEffect(() => {
    const dialog = budgetDialogRef.current;
    if (!dialog) return;
    if (budgetOpen && !dialog.open) dialog.showModal();
    if (!budgetOpen && dialog.open) dialog.close();
  }, [budgetOpen]);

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

  const categoryOptions = useMemo(() => categoryFilters.map((option) => ({
    ...option,
    count: option.value === 'all'
      ? products.length
      : products.filter((product) => product.category?.name === option.value).length,
  })), [products]);
  const selectedCategoryIndex = Math.max(0, categoryOptions.findIndex((option) => option.value === category));
  const selectedCategory = categoryOptions[selectedCategoryIndex];

  useEffect(() => {
    if (!categoryMenuOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!categoryFilterRef.current?.contains(event.target)) setCategoryMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [categoryMenuOpen]);

  useEffect(() => {
    if (categoryMenuOpen) categoryOptionRefs.current[activeCategoryIndex]?.focus();
  }, [categoryMenuOpen, activeCategoryIndex]);

  const visibleProducts = useMemo(() => sortProducts(
    filterProducts(products, { category, price: priceRange, ...customRange }),
    sort,
  ), [products, category, priceRange, customRange, sort]);

  const draftCount = useMemo(
    () => filterProducts(products, { category, price: 'custom', ...draftRange }).length,
    [products, category, draftRange],
  );

  // Each handle is clamped against the other so min never passes max.
  function setDraftMin(value) {
    const min = Math.max(0, Number(value) || 0);
    setDraftRange((range) => ({ ...range, min: Math.min(min, range.max) }));
  }

  function setDraftMax(value) {
    const max = Math.min(PRICE_SLIDER_MAX, Number(value) || 0);
    setDraftRange((range) => ({ ...range, max: Math.max(max, range.min) }));
  }

  // "Custom range" only becomes the active filter on OK; until then the previous range stays applied.
  function handlePriceRangeChange(value) {
    if (value === 'custom') {
      setDraftRange(customRange);
      setBudgetOpen(true);
      return;
    }
    setPriceRange(value);
    setBudgetOpen(false);
  }

  function applyBudget() {
    setCustomRange(draftRange);
    setPriceRange('custom');
    setBudgetOpen(false);
  }

  const priceRangeOptions = PRICE_OPTIONS.map((range) => {
    if (range.value !== 'custom') return range;
    return {
      ...range,
      label: priceRange === 'custom' ? `${formatBudget(customRange.min)} – ${formatBudget(customRange.max)}` : 'Custom range',
    };
  });

  function handleSearch(event) {
    event.preventDefault();
    setCategory('all');
    setPriceRange('any');
    setBudgetOpen(false);
    loadProducts(query.trim());
  }

  function handleCategoryKeyDown(event) {
    if (event.key === 'Escape' && categoryMenuOpen) {
      event.preventDefault();
      setCategoryMenuOpen(false);
      categoryTriggerRef.current?.focus();
      return;
    }

    if (event.key === 'Tab') {
      setCategoryMenuOpen(false);
      return;
    }

    const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (direction) {
      event.preventDefault();
      if (!categoryMenuOpen) {
        setActiveCategoryIndex(event.key === 'ArrowUp' ? categoryOptions.length - 1 : selectedCategoryIndex);
        setCategoryMenuOpen(true);
      } else {
        setActiveCategoryIndex((current) => (
          (current + direction + categoryOptions.length) % categoryOptions.length
        ));
      }
      return;
    }

    if (categoryMenuOpen && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      setActiveCategoryIndex(event.key === 'Home' ? 0 : categoryOptions.length - 1);
    }
  }

  function toggleCategoryMenu() {
    if (categoryMenuOpen) {
      setCategoryMenuOpen(false);
      return;
    }
    setActiveCategoryIndex(selectedCategoryIndex);
    setCategoryMenuOpen(true);
  }

  function selectCategory(value) {
    setCategory(value);
    setCategoryMenuOpen(false);
    categoryTriggerRef.current?.focus();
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
          <div
            className="category-filter"
            ref={categoryFilterRef}
            onKeyDown={handleCategoryKeyDown}
          >
            <button
              ref={categoryTriggerRef}
              className="category-filter-trigger"
              type="button"
              aria-label={`Category filter: ${selectedCategory.label}`}
              aria-haspopup="menu"
              aria-expanded={categoryMenuOpen}
              aria-controls="marketplace-category-menu"
              onClick={toggleCategoryMenu}
            >
              <span className="category-filter-trigger-icon"><CategoryIcon name={selectedCategory.icon} /></span>
              <span className="category-filter-trigger-label">{selectedCategory.label}</span>
              <ChevronIcon className={`category-filter-chevron${categoryMenuOpen ? ' is-open' : ''}`} />
            </button>
            <div
              className={`category-filter-menu${categoryMenuOpen ? ' is-open' : ''}`}
              id="marketplace-category-menu"
              role="menu"
              aria-label="Filter by category"
              aria-hidden={!categoryMenuOpen}
            >
              {categoryOptions.map((option, index) => {
                const isSelected = option.value === category;
                return (
                  <button
                    className={`category-filter-option${isSelected ? ' is-selected' : ''}`}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    tabIndex={categoryMenuOpen && index === activeCategoryIndex ? 0 : -1}
                    ref={(element) => { categoryOptionRefs.current[index] = element; }}
                    key={option.value}
                    onClick={() => selectCategory(option.value)}
                  >
                    <span className="category-filter-option-icon"><CategoryIcon name={option.icon} /></span>
                    <span className="category-filter-option-label">{option.label}</span>
                    <span className="category-filter-option-count">{option.count}</span>
                    <span className="category-filter-option-check"><CheckIcon /></span>
                  </button>
                );
              })}
            </div>
          </div>
          <GlassSelect
            className="marketplace-sort-select marketplace-price-select"
            label="Filter by price"
            icon="price"
            value={priceRange}
            onChange={handlePriceRangeChange}
            options={priceRangeOptions}
          />
          <GlassSelect
            className="marketplace-sort-select"
            label="Sort products"
            icon="sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'newest', label: 'Sort by: Newest' },
              { value: 'price-low', label: 'Price: Low to High' },
              { value: 'price-high', label: 'Price: High to Low' },
            ]}
          />
          <div className="view-switcher" role="radiogroup" aria-label="Product view">
            {viewOptions.map((option) => (
              <label
                key={option.value}
                className={`view-switcher-option${view === option.value ? ' is-selected' : ''}`}
                title={option.label}
              >
                <input
                  className="sr-only"
                  type="radio"
                  name="marketplace-view"
                  value={option.value}
                  checked={view === option.value}
                  onChange={() => changeView(option.value)}
                />
                <ViewIcon name={option.value} />
                <span className="sr-only">{option.label}</span>
              </label>
            ))}
          </div>
        </div>

        <dialog
          ref={budgetDialogRef}
          className="budget-dialog"
          aria-labelledby="budget-panel-title"
          onClose={() => setBudgetOpen(false)}
          // The dialog box has no padding, so a click whose target is the dialog itself landed on the backdrop.
          onClick={(event) => { if (event.target === event.currentTarget) setBudgetOpen(false); }}
        >
          <div className="budget-panel">
            <p className="budget-panel-title" id="budget-panel-title">Set your budget</p>
            <div className="budget-values">
              <span className="budget-value"><span>Min</span><strong>{formatBudget(draftRange.min)}</strong></span>
              <span className="budget-value"><span>Max</span><strong>{formatBudget(draftRange.max)}</strong></span>
            </div>
            <div className="budget-slider">
              <div
                className="budget-slider-fill"
                style={{
                  left: `${(draftRange.min / PRICE_SLIDER_MAX) * 100}%`,
                  right: `${100 - (draftRange.max / PRICE_SLIDER_MAX) * 100}%`,
                }}
              />
              <input
                type="range"
                min="0"
                max={PRICE_SLIDER_MAX}
                step={PRICE_SLIDER_STEP}
                aria-label="Minimum price"
                aria-valuetext={formatBudget(draftRange.min)}
                // When handles overlap near the top end, keep min on top so it can still be dragged left.
                style={{ zIndex: draftRange.min > PRICE_SLIDER_MAX / 2 ? 3 : 2 }}
                value={draftRange.min}
                onChange={(event) => setDraftMin(event.target.value)}
              />
              <input
                type="range"
                min="0"
                max={PRICE_SLIDER_MAX}
                step={PRICE_SLIDER_STEP}
                aria-label="Maximum price"
                aria-valuetext={formatBudget(draftRange.max)}
                value={draftRange.max}
                onChange={(event) => setDraftMax(event.target.value)}
              />
            </div>
            <div className="budget-scale" aria-hidden="true">
              {priceScale.map((value) => {
                const percent = (value / PRICE_SLIDER_MAX) * 100;
                // Shift by the same percent so the ends stay inside the panel and the middle labels center on their tick.
                return <span key={value} style={{ left: `${percent}%`, transform: `translateX(-${percent}%)` }}>{formatBudget(value)}</span>;
              })}
            </div>
            <div className="budget-actions">
              <span className="budget-count" role="status">
                {draftCount} {draftCount === 1 ? 'product' : 'products'} match
              </span>
              <button className="budget-cancel" type="button" onClick={() => setBudgetOpen(false)}>Cancel</button>
              <button className="auth-submit budget-apply" type="button" onClick={applyBudget}>OK</button>
            </div>
          </div>
        </dialog>

        {error ? (
          <div className="marketplace-message error-message" role="alert">{error}</div>
        ) : loading ? (
          <div className="marketplace-message" role="status">Finding your next favorite thing...</div>
        ) : visibleProducts.length ? (
          view === 'featured' ? (
            <FeaturedProducts products={visibleProducts} />
          ) : (
            <div className={view === 'list' ? 'product-list' : 'product-grid'}>
              {visibleProducts.map((product) => (
                <ProductCard key={product.id} product={product} variant={view === 'list' ? 'list' : 'grid'} />
              ))}
            </div>
          )
        ) : (
          <div className="empty-state" role="status">
            <EmptyCartIllustration />
            <h2>{products.length ? 'No products match these filters.' : query.trim() ? 'No products found.' : 'No products yet.'}</h2>
            <p>{products.length || query.trim() ? 'Try another search or browse all products.' : 'Check back later for amazing products!'}</p>
          </div>
        )}
      </section>
    </div>
  );
}
