import { useEffect, useState } from 'react';
import Link from 'next/link';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { usePreferences } from '../../lib/PreferencesContext';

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
  const { t, statusLabel } = usePreferences();
  const { user, loading: authLoading } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !user?.isSeller) return;
    api.getSellerDashboard()
      .then(({ data }) => setDashboard(data))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('dashboard.loadError')))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  const stats = dashboard?.stats || emptyStats;
  const sales = dashboard?.salesOverview || [];
  const maxRevenue = Math.max(...sales.map((month) => month.revenue), 1);

  return (
    <SellerShell
      title={t('dashboard.title')}
      description={t('dashboard.subtitle')}
      action={<Link className="seller-button seller-button--primary" href="/seller/add-product">{t('dashboard.addProduct')}</Link>}
    >
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      <div className="seller-stats-grid">
        {[
          ['totalProducts', stats.totalProducts, 'allListings'],
          ['published', stats.publishedProducts, 'live'],
          ['pending', stats.pendingProducts, 'drafts'],
          ['totalOrders', stats.totalOrders, 'ordersWithItems'],
          ['totalSales', formatCurrency(stats.totalSales), 'excludingCancelled'],
          ['lowStock', stats.lowStockProducts, 'attention'],
        ].map(([key, value, noteKey]) => (
          <article className={`seller-stat-card${key === 'lowStock' && stats.lowStockProducts ? ' seller-stat-card--warning' : ''}`} key={key}>
            <span className="seller-stat-icon" aria-hidden="true">{key === 'totalSales' ? '$' : key === 'lowStock' ? '!' : '↗'}</span>
            <p>{t(`dashboard.${key}`)}</p>
            {loading ? <span className="seller-stat-skeleton" /> : <strong>{value}</strong>}
            <small>{t(`dashboard.${noteKey}`)}</small>
          </article>
        ))}
      </div>

      <div className="seller-dashboard-grid">
        <section className="seller-panel seller-chart-panel">
          <div className="seller-panel-heading"><div><h2>{t('dashboard.salesOverview')}</h2><p>{t('dashboard.salesHint')}</p></div><span className="seller-chart-period">{t('dashboard.sixMonths')}</span></div>
          {loading ? <div className="seller-chart-skeleton" role="status" /> : sales.length ? (
            <div className="seller-chart" aria-label={t('dashboard.monthlySales')}>
              {sales.map((month) => (
                <div className="seller-chart-column" key={`${month.month}-${month.revenue}`}>
                  <strong>{formatCurrency(month.revenue)}</strong>
                  <div className="seller-chart-track"><span style={{ height: `${Math.max(4, month.revenue / maxRevenue * 100)}%` }} /></div>
                  <small>{month.month}</small>
                </div>
              ))}
            </div>
          ) : <p className="seller-muted seller-chart-empty">{t('dashboard.salesEmpty')}</p>}
        </section>

        <section className="seller-panel seller-stock-panel">
          <div className="seller-panel-heading"><div><h2>{t('dashboard.lowStock')}</h2><p>{t('dashboard.lowStockHint')}</p></div><Link href="/seller/inventory">{t('dashboard.viewInventory')}</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.lowStock?.length ? (
            <ul className="seller-low-stock-list">
              {dashboard.lowStock.map((product) => (
                <li key={product.id}>
                  <span><strong>{product.title}</strong><small>{t('dashboard.threshold', { count: product.lowStockThreshold })}</small></span>
                  <b>{t('dashboard.left', { count: product.stock })}</b>
                </li>
              ))}
            </ul>
          ) : <p className="seller-small-empty">{t('dashboard.wellStocked')}</p>}
        </section>

        <section className="seller-panel seller-recent-panel">
          <div className="seller-panel-heading"><div><h2>{t('dashboard.recentOrders')}</h2><p>{t('dashboard.recentHint')}</p></div><Link href="/seller/orders">{t('dashboard.viewAll')}</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.recentOrders?.length ? (
            <div className="seller-table-wrap">
              <table className="seller-table seller-table--compact">
                <thead><tr>{['order', 'customer', 'items', 'total', 'status'].map((key) => <th key={key}>{t(`seller.col.${key}`)}</th>)}</tr></thead>
                <tbody>{dashboard.recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>#{order.id.slice(0, 8).toUpperCase()}</td>
                    <td>{order.buyer}</td>
                    <td>{order.itemCount}</td>
                    <td>{formatCurrency(order.amount)}</td>
                    <td><span className={`seller-status-badge seller-status--${order.status.toLowerCase()}`}>{statusLabel(order.status)}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="seller-small-empty">{t('dashboard.newOrders')}</p>}
        </section>

        <section className="seller-panel seller-best-panel">
          <div className="seller-panel-heading"><div><h2>{t('dashboard.bestSelling')}</h2><p>{t('dashboard.bestHint')}</p></div><Link href="/seller/products">{t('dashboard.allProducts')}</Link></div>
          {loading ? <div className="seller-inline-skeleton" /> : dashboard?.bestSelling?.length ? (
            <ul className="seller-best-list">
              {dashboard.bestSelling.map((product, index) => (
                <li key={product.productId}>
                  <span className="seller-best-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span><strong>{product.title}</strong><small>{t('dashboard.unitsSold', { count: product.unitsSold })}</small></span>
                  <b>{formatCurrency(product.revenue)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="seller-small-empty">{t('dashboard.topEmpty')}</p>}
        </section>
      </div>
    </SellerShell>
  );
}
