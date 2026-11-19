import { useEffect, useState } from 'react';
import Link from 'next/link';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';

export default function SellerInventoryPage() {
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
      setError(requestError?.response?.data?.error || 'Could not load inventory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadInventory(); }, [page]);

  async function updateStock(product, stock, input) {
    if (!Number.isInteger(Number(stock)) || Number(stock) < 0) {
      setError('Stock must be a non-negative whole number.');
      input.value = String(product.stock);
      return;
    }
    setSavingId(product.id);
    setError('');
    try {
      await api.updateProduct(product.id, { stock: Number(stock) });
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, stock: Number(stock) } : item));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update stock.');
      input.value = String(product.stock);
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title="Inventory" description="Keep stock levels accurate and resolve low-stock alerts.">
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>Stock levels</h2><p>Update quantities for your products. Inventory alerts use each product’s threshold.</p></div><Link href="/seller/products">Manage products</Link></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr><th>Product</th><th>SKU</th><th>Stock quantity</th><th>Threshold</th><th>Inventory</th><th>State</th></tr></thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="6"><span /></td></tr>)
                : products.map((product) => (
                  <tr key={product.id}>
                    <td><div className="seller-product-cell"><span className="seller-product-thumb seller-product-thumb--empty">◇</span><strong>{product.title}</strong></div></td>
                    <td>{product.sku || <span className="seller-muted">—</span>}</td>
                    <td>
                      <div className="seller-stock-edit">
                        <input aria-label={`Stock for ${product.title}`} type="number" min="0" step="1" defaultValue={product.stock} onBlur={(event) => {
                          if (Number(event.target.value) !== product.stock) updateStock(product, event.target.value, event.target);
                        }} />
                        {savingId === product.id && <small>Saving…</small>}
                      </div>
                    </td>
                    <td>{product.lowStockThreshold}</td>
                    <td>{product.trackInventory ? 'Tracked' : 'Not tracked'}</td>
                    <td>{product.trackInventory && product.stock <= product.lowStockThreshold
                      ? <span className="seller-status-badge seller-status--draft">Low stock</span>
                      : <span className="seller-status-badge seller-status--published">In stock</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!loading && products.length === 0 && <div className="seller-empty-state"><h2>No inventory yet</h2><p>Add products to start managing stock.</p><Link className="seller-button seller-button--primary" href="/seller/add-product">Add a product</Link></div>}
        </div>
        {!loading && total > 0 && (
          <div className="seller-pagination">
            <span>Showing {(page - 1) * 10 + 1}–{Math.min(page * 10, total)} of {total}</span>
            <div>
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
              <span>Page {page} of {Math.ceil(total / 10)}</span>
              <button type="button" disabled={page >= Math.ceil(total / 10)} onClick={() => setPage((current) => current + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>
    </SellerShell>
  );
}
