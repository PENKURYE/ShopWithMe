import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api, assetUrl } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

const pageSize = 10;

function ProductThumbnail({ product }) {
  return product.images?.[0]
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className="seller-product-thumb" src={assetUrl(product.images[0])} alt="" />
    : <span className="seller-product-thumb seller-product-thumb--empty" aria-hidden="true">◇</span>;
}

export default function SellerProductsPage() {
  const { t, statusLabel, categoryLabel } = usePreferences();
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
      setError(requestError?.response?.data?.error || t('sellerProducts.loadError'));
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
    if (router.query.saved === 'created') setSuccess(t('sellerProducts.created'));
    if (router.query.saved === 'updated') setSuccess(t('sellerProducts.saved'));
  }, [router.query.saved]);
  useEffect(() => {
    api.listSellerCategories()
      .then(({ data }) => setCategories(data.categories))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('sellerProducts.categoriesError')));
  }, []);

  async function changeStatus(product) {
    const nextStatus = product.status === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED';
    setBusyId(product.id);
    setError('');
    try {
      await api.updateProduct(product.id, { status: nextStatus });
      await loadProducts();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerProducts.statusError'));
    } finally {
      setBusyId('');
    }
  }

  async function deleteProduct(product) {
    if (!window.confirm(t('sellerProducts.deleteConfirm', { title: product.title }))) return;
    setBusyId(product.id);
    setError('');
    try {
      await api.deleteProduct(product.id);
      await loadProducts();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerProducts.deleteError'));
    } finally {
      setBusyId('');
    }
  }

  return (
    <SellerShell
      title={t('sellerProducts.title')}
      description={t('sellerProducts.subtitle')}
      action={<Link className="seller-button seller-button--primary" href="/seller/add-product">{t('dashboard.addProduct')}</Link>}
    >
      <div className="seller-panel seller-products-panel">
        <div className="seller-toolbar">
          <label className="seller-search">
            <span aria-hidden="true">⌕</span>
            <input aria-label={t('sellerProducts.search')} placeholder={t('sellerProducts.searchPlaceholder')} value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
          </label>
          <label className="seller-select-filter">{t('seller.col.category')}
            <GlassSelect
              label={t('seller.col.category')}
              icon="category"
              value={categoryId}
              onChange={(value) => { setPage(1); setCategoryId(value); }}
              options={[
                { value: '', label: t('sellerProducts.allCategories') },
                ...categories.map((category) => ({ value: category.id, label: categoryLabel(category.name) })),
              ]}
            />
          </label>
          <label className="seller-select-filter">{t('seller.col.statusFilter')}
            <GlassSelect
              label={t('seller.col.statusFilter')}
              icon="status"
              value={status}
              onChange={(value) => { setPage(1); setStatus(value); }}
              options={[
                { value: '', label: t('sellerProducts.allStatuses') },
                ...['PUBLISHED', 'DRAFT', 'UNPUBLISHED'].map((value) => ({ value, label: statusLabel(value) })),
              ]}
            />
          </label>
          <label className="seller-select-filter">{t('sellerProducts.sortBy')}
            <GlassSelect
              label={t('sellerProducts.sortBy')}
              icon="sort"
              value={sort}
              onChange={setSort}
              options={[
                ...['createdAt', 'name', 'price', 'stock'].map((value) => ({ value, label: t(`sellerProducts.sort.${value}`) })),
              ]}
            />
          </label>
        </div>
        {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr>
              {['product', 'sku', 'category', 'price', 'stock', 'status', 'created', 'actions'].map((key) => <th key={key}>{t(`seller.col.${key}`)}</th>)}
            </tr></thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="8"><span /></td></tr>)
              ) : products.map((product) => (
                <tr key={product.id}>
                  <td><div className="seller-product-cell"><ProductThumbnail product={product} /><strong>{product.title}</strong></div></td>
                  <td>{product.sku || <span className="seller-muted">—</span>}</td>
                  <td>{product.category?.name ? categoryLabel(product.category.name) : t('productForm.uncategorized')}</td>
                  <td>${Number(product.price).toFixed(2)}</td>
                  <td><span className={product.trackInventory && product.stock <= product.lowStockThreshold ? 'seller-stock-low' : ''}>{product.trackInventory ? product.stock : t('sellerProducts.notTracked')}</span></td>
                  <td><span className={`seller-status-badge seller-status--${product.status.toLowerCase()}`}>{statusLabel(product.status)}</span></td>
                  <td>{new Date(product.createdAt).toLocaleDateString()}</td>
                  <td>
                    <div className="seller-row-actions">
                      {product.status === 'PUBLISHED' && <Link href={`/products/${product.id}`} aria-label={t('sellerProducts.viewLabel', { title: product.title })}>{t('sellerProducts.view')}</Link>}
                      <Link href={`/seller/products/${product.id}`} aria-label={t('sellerProducts.editLabel', { title: product.title })}>{t('common.edit')}</Link>
                      <button type="button" disabled={busyId === product.id} onClick={() => changeStatus(product)}>
                        {t(product.status === 'PUBLISHED' ? 'sellerProducts.unpublish' : 'sellerProducts.publish')}
                      </button>
                      <button className="seller-delete-action" type="button" disabled={busyId === product.id} onClick={() => deleteProduct(product)}>{t('common.delete')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && products.length === 0 && (
            <div className="seller-empty-state">
              <span className="seller-empty-icon">◇</span>
              <h2>{t(query || status || categoryId ? 'sellerProducts.noMatch' : 'sellerProducts.startsHere')}</h2>
              <p>{t(query || status || categoryId ? 'sellerProducts.adjust' : 'sellerProducts.addFirstHint')}</p>
              {!query && !status && !categoryId && <Link className="seller-button seller-button--primary" href="/seller/add-product">{t('sellerProducts.addFirst')}</Link>}
            </div>
          )}
        </div>
        <div className="seller-pagination">
          <span>{total ? t('pagination.showing', { from: (page - 1) * pageSize + 1, to: Math.min(page * pageSize, total), total }) : t('sellerProducts.none')}</span>
          <div>
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>{t('pagination.previous')}</button>
            <span>{t('pagination.page', { page, pages: Math.max(1, Math.ceil(total / pageSize)) })}</span>
            <button type="button" disabled={page >= Math.ceil(total / pageSize) || loading} onClick={() => setPage((current) => current + 1)}>{t('pagination.next')}</button>
          </div>
        </div>
      </div>
    </SellerShell>
  );
}
