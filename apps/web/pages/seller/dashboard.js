import { useEffect, useState } from 'react';
import Link from 'next/link';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

const emptyStats = {
  totalProducts: 0,
  publishedProducts: 0,
  pendingProducts: 0,
  totalOrders: 0,
  totalSales: 0,
  lowStockProducts: 0,
};

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value || 0);
}

export default function SellerDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !user?.isSeller) return;
    api.getSellerDashboard()
      .then(({ data }) => setDashboard(data))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load your store overview.'))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  const stats = dashboard?.stats || emptyStats;
  const sales = dashboard?.salesOverview || [];
  const maxRevenue = Math.max(...sales.map((month) => month.revenue), 1);

  return (
    <SellerShell
      title="Dashboard"
      description="Here’s how your store is performing."
      action={<Link className="seller-button seller-button--primary" href="/seller/add-product">＋ Add product</Link>}
    >
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      <div className="seller-stats-grid">
        {[
          ['Total products', stats.totalProducts, 'All listings'],
          ['Published', stats.publishedProducts, 'Live in marketplace'],
          ['Pending', stats.pendingProducts, 'Draft products'],
          ['Total orders', stats.totalOrders, 'Orders with your items'],
          ['Total sales', formatCurrency(stats.totalSales), 'Excluding cancelled'],
          ['Low stock', stats.lowStockProducts, 'Needs your attention'],
        ].map(([label, value, note]) => (
          <article className={`seller-stat-card${label === 'Low stock' && stats.lowStockProducts ? ' seller-stat-card--warning' : ''}`} key={label}>
            <span className="seller-stat-icon" aria-hidden="true">{label === 'Total sales' ? '$' : label === 'Low stock' ? '!' : '↗'}</span>
            <p>{label}</p>
            {loading ? <span className="seller-stat-skeleton" /> : <strong>{value}</strong>}
            <small>{note}</small>
          </article>
        ))}
      </div>

      <div className="seller-dashboard-grid">
        <section className="seller-panel seller-chart-panel">
          <div className="seller-panel-heading"><div><h2>Sales overview</h2><p>Revenue from your order items over the last six months.</p></div><span className="seller-chart-period">6 months</span></div>
          {loading ? <div className="seller-chart-skeleton" role="status" /> : sales.length ? (
            <div className="seller-chart" aria-label="Monthly sales overview">
              {sales.map((month) => (
                <div className="seller-chart-column" key={`${month.month}-${month.revenue}`}>
                  <strong>{formatCurrency(month.revenue)}</strong>
                  <div className="seller-chart-track"><span style={{ height: `${Math.max(4, month.revenue / maxRevenue * 100)}%` }} /></div>
                  <small>{month.month}</small>
                </div>
              ))}
            </div>
          ) : <p className="seller-muted seller-chart-empty">Sales data will appear when customers place orders.</p>}
        </section>

        <section className="seller-panel seller-stock-panel">
          <div className="seller-panel-heading"><div><h2>Low stock</h2><p>Products at or below their threshold.</p></div><Link href="/seller/inventory">View inventory</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.lowStock?.length ? (
            <ul className="seller-low-stock-list">
              {dashboard.lowStock.map((product) => (
                <li key={product.id}>
                  <span><strong>{product.title}</strong><small>Threshold: {product.lowStockThreshold}</small></span>
                  <b>{product.stock} left</b>
                </li>
              ))}
            </ul>
          ) : <p className="seller-small-empty">All tracked products are well stocked.</p>}
        </section>

        <section className="seller-panel seller-recent-panel">
          <div className="seller-panel-heading"><div><h2>Recent orders</h2><p>Latest orders containing your products.</p></div><Link href="/seller/orders">View all</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.recentOrders?.length ? (
            <div className="seller-table-wrap">
              <table className="seller-table seller-table--compact">
                <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>{dashboard.recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>#{order.id.slice(0, 8).toUpperCase()}</td>
                    <td>{order.buyer}</td>
                    <td>{order.itemCount}</td>
                    <td>{formatCurrency(order.amount)}</td>
                    <td><span className={`seller-status-badge seller-status--${order.status.toLowerCase()}`}>{order.status.toLowerCase()}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="seller-small-empty">New orders will show up here.</p>}
        </section>

        <section className="seller-panel seller-best-panel">
          <div className="seller-panel-heading"><div><h2>Best-selling products</h2><p>Based on units ordered.</p></div><Link href="/seller/products">All products</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.bestSelling?.length ? (
            <ul className="seller-best-list">
              {dashboard.bestSelling.map((product, index) => (
                <li key={product.productId}>
                  <span className="seller-best-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span><strong>{product.title}</strong><small>{product.unitsSold} units sold</small></span>
                  <b>{formatCurrency(product.revenue)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="seller-small-empty">Your top products will appear after your first sale.</p>}
        </section>
      </div>
    </SellerShell>
  );
}
