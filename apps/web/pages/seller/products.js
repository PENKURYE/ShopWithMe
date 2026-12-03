import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api, assetUrl } from '../../lib/api';

const pageSize = 10;

function ProductThumbnail({ product }) {
  return product.images?.[0]
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className="seller-product-thumb" src={assetUrl(product.images[0])} alt="" />
    : <span className="seller-product-thumb seller-product-thumb--empty" aria-hidden="true">◇</span>;
}

export default function SellerProductsPage() {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.listSellerProducts({
        page,
        pageSize,
        q: query.trim() || undefined,
        status: status || undefined,
        categoryId: categoryId || undefined,
        sort,
      });
      setProducts(data.items);
      setTotal(data.total);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not load products.');
    } finally {
      setLoading(false);
    }
  }, [page, query, status, categoryId, sort]);

  useEffect(() => { loadProducts(); }, [loadProducts]);
  useEffect(() => {
    if (router.isReady && typeof router.query.categoryId === 'string') {
      setCategoryId(router.query.categoryId);
    }
  }, [router.isReady, router.query.categoryId]);
  useEffect(() => {
    if (router.query.saved === 'created') setSuccess('Product created successfully.');
    if (router.query.saved === 'updated') setSuccess('Product changes saved.');
  }, [router.query.saved]);
  useEffect(() => {
    api.listSellerCategories()
      .then(({ data }) => setCategories(data.categories))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load categories.'));
  }, []);

  async function changeStatus(product) {
    const nextStatus = product.status === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED';
    setBusyId(product.id);
    setError('');
    try {
      await api.updateProduct(product.id, { status: nextStatus });
      await loadProducts();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update product status.');
    } finally {
      setBusyId('');
    }
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Delete “${product.title}”? This cannot be undone.`)) return;
    setBusyId(product.id);
    setError('');
    try {
      await api.deleteProduct(product.id);
      await loadProducts();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not delete product.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <SellerShell
      title="Products"
      description="Manage your catalog, pricing, and product visibility."
      action={<Link className="seller-button seller-button--primary" href="/seller/add-product">＋ Add product</Link>}
    >
      <div className="seller-panel seller-products-panel">
        <div className="seller-toolbar">
          <label className="seller-search">
            <span aria-hidden="true">⌕</span>
            <input aria-label="Search products" placeholder="Search products or SKU" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
          </label>
          <label className="seller-select-filter">Category
            <GlassSelect
              label="Category"
              icon="category"
              value={categoryId}
              onChange={(value) => { setPage(1); setCategoryId(value); }}
              options={[
                { value: '', label: 'All categories' },
                ...categories.map((category) => ({ value: category.id, label: category.name })),
              ]}
            />
          </label>
          <label className="seller-select-filter">Status
            <GlassSelect
              label="Status"
              icon="status"
              value={status}
              onChange={(value) => { setPage(1); setStatus(value); }}
              options={[
                { value: '', label: 'All statuses' },
                { value: 'PUBLISHED', label: 'Published' },
                { value: 'DRAFT', label: 'Draft' },
                { value: 'UNPUBLISHED', label: 'Unpublished' },
              ]}
            />
          </label>
          <label className="seller-select-filter">Sort by
            <GlassSelect
              label="Sort by"
              icon="sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'createdAt', label: 'Newest' },
                { value: 'name', label: 'Name' },
                { value: 'price', label: 'Price' },
                { value: 'stock', label: 'Stock' },
              ]}
            />
          </label>
        </div>
        {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr>
              <th>Product</th><th>SKU</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Created</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="8"><span /></td></tr>)
              ) : products.map((product) => (
                <tr key={product.id}>
                  <td><div className="seller-product-cell"><ProductThumbnail product={product} /><strong>{product.title}</strong></div></td>
                  <td>{product.sku || <span className="seller-muted">—</span>}</td>
                  <td>{product.category?.name || 'Uncategorized'}</td>
                  <td>${Number(product.price).toFixed(2)}</td>
                  <td><span className={product.trackInventory && product.stock <= product.lowStockThreshold ? 'seller-stock-low' : ''}>{product.trackInventory ? product.stock : 'Not tracked'}</span></td>
                  <td><span className={`seller-status-badge seller-status--${product.status.toLowerCase()}`}>{product.status.toLowerCase()}</span></td>
                  <td>{new Date(product.createdAt).toLocaleDateString()}</td>
                  <td>
                    <div className="seller-row-actions">
                      {product.status === 'PUBLISHED' && <Link href={`/products/${product.id}`} aria-label={`View ${product.title}`}>View</Link>}
                      <Link href={`/seller/products/${product.id}`} aria-label={`Edit ${product.title}`}>Edit</Link>
                      <button type="button" disabled={busyId === product.id} onClick={() => changeStatus(product)}>
                        {product.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button className="seller-delete-action" type="button" disabled={busyId === product.id} onClick={() => deleteProduct(product)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && products.length === 0 && (
            <div className="seller-empty-state">
              <span className="seller-empty-icon">◇</span>
              <h2>{query || status || categoryId ? 'No matching products' : 'Your catalog starts here'}</h2>
              <p>{query || status || categoryId ? 'Adjust your filters or try another search.' : 'Add your first product and it will appear here.'}</p>
              {!query && !status && !categoryId && <Link className="seller-button seller-button--primary" href="/seller/add-product">Add your first product</Link>}
            </div>
          )}
        </div>
        <div className="seller-pagination">
          <span>{total ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : 'No products'}</span>
          <div>
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button>
            <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span>
            <button type="button" disabled={page >= Math.ceil(total / pageSize) || loading} onClick={() => setPage((current) => current + 1)}>Next</button>
          </div>
        </div>
      </div>
    </SellerShell>
  );
}
