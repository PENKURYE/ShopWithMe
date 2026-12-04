import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api, assetUrl } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { usePreferences } from '../../lib/PreferencesContext';

export default function ProductDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user } = useAuth();
  const { t } = usePreferences();
  const [addedToCart, setAddedToCart] = useState(false);
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setLoadError('');
    api.getProduct(id)
      .then(({ data }) => setProduct(data.product))
      .catch((error) => setLoadError(error?.response?.data?.error || t('product.unavailable')))
      .finally(() => setLoading(false));
  }, [id]);

  async function addToCart() {
    if (!user) return router.push('/auth/login');
    const parsedQuantity = Number(quantity);
    setAddedToCart(false);
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      setMessage(t('quantity.min'));
      return;
    }
    if (product.trackInventory && parsedQuantity > product.stock) {
      setMessage(t('quantity.max', { count: product.stock }));
      return;
    }

    setAdding(true);
    try {
      await api.addToCart({ productId: id, quantity: parsedQuantity });
      setMessage(t('product.added', { count: parsedQuantity }));
      setAddedToCart(true);
    } catch (err) {
      setMessage(err?.response?.data?.error || t('product.addFailed'));
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <p role="status">{t('product.loading')}</p>;
  if (loadError || !product) {
    return (
      <div className="commerce-page">
        <section className="commerce-panel utility-empty-state" role="status">
          <h1>{t('product.unavailableTitle')}</h1>
          <p>{loadError || t('product.noLongerAvailable')}</p>
          <Link className="utility-action-link" href="/">{t('product.browseMarketplace')}</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="product-detail-page">
      <div className="product-detail-image">
        {product.images?.[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(product.images[0])} alt={product.title} />
        ) : (
          <span>{t('product.noImage')}</span>
        )}
      </div>
      <div className="product-detail-copy">
        <h1>{product.title}</h1>
        <p className="product-detail-seller">
          {t('product.soldBy', { name: product.seller?.sellerProfile?.storeName || product.seller?.fullName })}
        </p>
        {product.seller?.id && (
          <Link
            className="product-contact-seller"
            href={{
              pathname: '/support',
              query: {
                compose: '1',
                sellerId: product.seller.id,
                productId: product.id,
                subject: t('product.questionAbout', { title: product.title }),
              },
            }}
          >
            {t('product.contactSeller')}
          </Link>
        )}
        <p className="product-detail-price">${Number(product.price).toFixed(2)}</p>
        <p className="product-detail-description">{product.description}</p>
        {product.warrantyPolicy?.enabled && (
          <section className="product-warranty-summary">
            <strong>{t('product.warrantySummary', {
              count: product.warrantyPolicy.durationValue,
              unit: t(`warranty.unit.${product.warrantyPolicy.durationUnit.toLowerCase()}`),
              type: t(`warranty.type.${product.warrantyPolicy.type.toLowerCase()}`),
            })}</strong>
            <p>{product.warrantyPolicy.coverage}</p>
            {product.warrantyPolicy.exclusions && <small>{t('product.exclusions', { text: product.warrantyPolicy.exclusions })}</small>}
          </section>
        )}
        <section className="product-review-unavailable" aria-label={t('product.reviewsLabel')}>
          <h2>{t('product.reviews')}</h2>
          <p>{t('product.reviewsUnavailable')}</p>
        </section>
        {product.trackInventory && (
          <p className="product-stock-note">
            {product.stock > 0 ? t('product.inStock', { count: product.stock }) : t('product.outOfStock')}
          </p>
        )}
        <div className="product-quantity-field">
          <label htmlFor="product-quantity">{t('product.quantity')}</label>
          <input
            id="product-quantity"
            type="number"
            min="1"
            max={product.trackInventory ? product.stock : undefined}
            step="1"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
        <button
          className="commerce-primary-button"
          type="button"
          onClick={addToCart}
          disabled={adding || (product.trackInventory && product.stock < 1)}
        >
          {adding ? t('product.adding') : t('product.addToCart')}
        </button>
        {message && (
          <p className="product-cart-message" role="status">
            {message} {addedToCart && <Link href="/cart">{t('product.viewCart')}</Link>}
          </p>
        )}
      </div>
    </div>
  );
}
