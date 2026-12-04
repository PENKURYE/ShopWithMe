import { useEffect, useState } from 'react';
import Link from 'next/link';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerInventoryPage() {
  const { t } = usePreferences();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  async function loadInventory() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.listSellerProducts({ page, pageSize: 10, sort: 'stock' });
      setProducts(data.items);
      setTotal(data.total);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('inventory.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadInventory(); }, [page]);

  async function updateStock(product, stock, input) {
    if (!Number.isInteger(Number(stock)) || Number(stock) < 0) {
      setError(t('inventory.stockInvalid'));
      input.value = String(product.stock);
      return;
    }
    setSavingId(product.id);
    setError('');
    try {
      await api.updateProduct(product.id, { stock: Number(stock) });
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, stock: Number(stock) } : item));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('inventory.updateError'));
      input.value = String(product.stock);
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title={t('inventory.title')} description={t('inventory.subtitle')}>
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{t('inventory.levels')}</h2><p>{t('inventory.levelsHint')}</p></div><Link href="/seller/products">{t('categories.manageProducts')}</Link></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr>{['product', 'sku', 'stockQuantity', 'threshold', 'inventory', 'state'].map((key) => <th key={key}>{t(`seller.col.${key}`)}</th>)}</tr></thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="6"><span /></td></tr>)
                : products.map((product) => (
                  <tr key={product.id}>
                    <td><div className="seller-product-cell"><span className="seller-product-thumb seller-product-thumb--empty">◇</span><strong>{product.title}</strong></div></td>
                    <td>{product.sku || <span className="seller-muted">—</span>}</td>
                    <td>
                      <div className="seller-stock-edit">
                        <input aria-label={t('inventory.stockFor', { title: product.title })} type="number" min="0" step="1" defaultValue={product.stock} onBlur={(event) => {
                          if (Number(event.target.value) !== product.stock) updateStock(product, event.target.value, event.target);
                        }} />
                        {savingId === product.id && <small>{t('common.saving')}</small>}
                      </div>
                    </td>
                    <td>{product.lowStockThreshold}</td>
                    <td>{t(product.trackInventory ? 'inventory.tracked' : 'sellerProducts.notTracked')}</td>
                    <td>{product.trackInventory && product.stock <= product.lowStockThreshold
                      ? <span className="seller-status-badge seller-status--draft">{t('inventory.low')}</span>
                      : <span className="seller-status-badge seller-status--published">{t('inventory.inStock')}</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!loading && products.length === 0 && <div className="seller-empty-state"><h2>{t('inventory.none')}</h2><p>{t('inventory.noneHint')}</p><Link className="seller-button seller-button--primary" href="/seller/add-product">{t('inventory.addProduct')}</Link></div>}
        </div>
        {!loading && total > 0 && (
          <div className="seller-pagination">
            <span>{t('pagination.showing', { from: (page - 1) * 10 + 1, to: Math.min(page * 10, total), total })}</span>
            <div>
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{t('pagination.previous')}</button>
              <span>{t('pagination.page', { page, pages: Math.ceil(total / 10) })}</span>
              <button type="button" disabled={page >= Math.ceil(total / 10)} onClick={() => setPage((current) => current + 1)}>{t('pagination.next')}</button>
            </div>
          </div>
        )}
      </section>
    </SellerShell>
  );
}
