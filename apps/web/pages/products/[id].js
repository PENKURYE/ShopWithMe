import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api, assetUrl } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

export default function ProductDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user } = useAuth();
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
      .catch((error) => setLoadError(error?.response?.data?.error || 'Product is unavailable.'))
      .finally(() => setLoading(false));
  }, [id]);

  async function addToCart() {
    if (!user) return router.push('/auth/login');
    const parsedQuantity = Number(quantity);
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      setMessage('Choose a quantity of at least 1.');
      return;
    }
    if (product.trackInventory && parsedQuantity > product.stock) {
      setMessage(`Only ${product.stock} available.`);
      return;
    }

    setAdding(true);
    try {
      await api.addToCart({ productId: id, quantity: parsedQuantity });
      setMessage(`${parsedQuantity} ${parsedQuantity === 1 ? 'item' : 'items'} added to cart.`);
    } catch (err) {
      setMessage(err?.response?.data?.error || 'Could not add to cart');
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <p role="status">Loading product…</p>;
  if (loadError || !product) {
    return (
      <div className="commerce-page">
        <section className="commerce-panel utility-empty-state" role="status">
          <h1>Product unavailable</h1>
          <p>{loadError || 'This product is no longer available.'}</p>
          <Link className="utility-action-link" href="/">Browse Marketplace</Link>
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
          <span>No product image</span>
        )}
      </div>
      <div className="product-detail-copy">
        <h1>{product.title}</h1>
        <p className="product-detail-seller">
          Sold by {product.seller?.sellerProfile?.storeName || product.seller?.fullName}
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
                subject: `Question about ${product.title}`,
              },
            }}
          >
            Contact seller
          </Link>
        )}
        <p className="product-detail-price">${Number(product.price).toFixed(2)}</p>
        <p className="product-detail-description">{product.description}</p>
        {product.warrantyPolicy?.enabled && (
          <section className="product-warranty-summary">
            <strong>{product.warrantyPolicy.durationValue} {product.warrantyPolicy.durationUnit.toLowerCase()} {product.warrantyPolicy.type.toLowerCase()} warranty</strong>
            <p>{product.warrantyPolicy.coverage}</p>
            {product.warrantyPolicy.exclusions && <small>Exclusions: {product.warrantyPolicy.exclusions}</small>}
          </section>
        )}
        <section className="product-review-unavailable" aria-label="Product reviews">
          <h2>Reviews</h2>
          <p>Product reviews are not available yet.</p>
        </section>
        {product.trackInventory && (
          <p className="product-stock-note">
            {product.stock > 0 ? `${product.stock} available` : 'Currently out of stock'}
          </p>
        )}
        <div className="product-quantity-field">
          <label htmlFor="product-quantity">Quantity</label>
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
          {adding ? 'Adding…' : 'Add to Cart'}
        </button>
        {message && (
          <p className="product-cart-message" role="status">
            {message} {message.includes('added to cart') && <Link href="/cart">View cart</Link>}
          </p>
        )}
      </div>
    </div>
  );
}
