import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerCategoriesPage() {
  const { t, categoryLabel } = usePreferences();
  const router = useRouter();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listSellerCategories()
      .then(({ data }) => setCategories(data.categories))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('categories.loadError')))
      .finally(() => setLoading(false));
  }, []);

  return (
    <SellerShell title={t('categories.title')} description={t('categories.subtitle')}>
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{t('categories.marketplace')}</h2><p>{t('categories.marketplaceHint')}</p></div><Link href="/seller/products">{t('categories.manageProducts')}</Link></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        {loading ? <div className="seller-inline-skeleton" role="status" /> : categories.length ? (
          <div className="seller-category-grid">
            {categories.map((category) => (
              <article className="seller-category-card" key={category.id}>
                <span className="seller-category-glyph" aria-hidden="true">◈</span>
                <div><h3>{categoryLabel(category.name)}</h3><p>{t('categories.count', { count: category.productCount })}</p></div>
                <Link href={`/seller/products?categoryId=${encodeURIComponent(category.id)}`} aria-label={t('categories.viewIn', { name: categoryLabel(category.name) })}>→</Link>
              </article>
            ))}
          </div>
        ) : <div className="seller-empty-state"><h2>{t('categories.none')}</h2><p>{t('categories.noneHint')}</p></div>}
      </section>
    </SellerShell>
  );
}
