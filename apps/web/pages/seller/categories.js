import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';

export default function SellerCategoriesPage() {
  const router = useRouter();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listSellerCategories()
      .then(({ data }) => setCategories(data.categories))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load categories.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <SellerShell title="Categories" description="Review marketplace categories and how your catalog is organized.">
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>Marketplace categories</h2><p>Categories are managed marketplace-wide. Assign them to products from the product editor.</p></div><Link href="/seller/products">Manage products</Link></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        {loading ? <div className="seller-inline-skeleton" role="status" /> : categories.length ? (
          <div className="seller-category-grid">
            {categories.map((category) => (
              <article className="seller-category-card" key={category.id}>
                <span className="seller-category-glyph" aria-hidden="true">◈</span>
                <div><h3>{category.name}</h3><p>{category.productCount} products total, including drafts and unpublished listings</p></div>
                <Link href={`/seller/products?categoryId=${encodeURIComponent(category.id)}`} aria-label={`View products in ${category.name}`}>→</Link>
              </article>
            ))}
          </div>
        ) : <div className="seller-empty-state"><h2>No categories available</h2><p>Marketplace categories will appear here when they are configured.</p></div>}
      </section>
    </SellerShell>
  );
}
