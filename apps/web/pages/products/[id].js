import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

export default function ProductDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.getProduct(id).then(({ data }) => setProduct(data.product));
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

  if (!product) return <p>Loading…</p>;

  return (
    <div className="product-detail-page">
      <div className="product-detail-image">
        {product.images?.[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.title} />
        ) : (
          <span>No product image</span>
        )}
      </div>
      <div className="product-detail-copy">
        <h1>{product.title}</h1>
        <p className="product-detail-seller">
          Sold by {product.seller?.sellerProfile?.storeName || product.seller?.fullName}
        </p>
        <p className="product-detail-price">${Number(product.price).toFixed(2)}</p>
        <p className="product-detail-description">{product.description}</p>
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
