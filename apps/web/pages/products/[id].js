import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

export default function ProductDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!id) return;
    api.getProduct(id).then(({ data }) => setProduct(data.product));
  }, [id]);

  async function addToCart() {
    if (!user) return router.push('/auth/login');
    try {
      await api.addToCart({ productId: id, quantity: 1 });
      setMessage('Added to cart!');
    } catch (err) {
      setMessage(err?.response?.data?.error || 'Could not add to cart');
    }
  }

  if (!product) return <p>Loading…</p>;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
      <div style={{ height: 320, background: '#f5f5f5', borderRadius: 8 }}>
        {product.images?.[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.title} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }} />
        )}
      </div>
      <div>
        <h1>{product.title}</h1>
        <p style={{ color: '#888' }}>
          Sold by {product.seller?.sellerProfile?.storeName || product.seller?.fullName}
        </p>
        <p style={{ fontSize: 24, fontWeight: 700 }}>${Number(product.price).toFixed(2)}</p>
        <p style={{ lineHeight: 1.6 }}>{product.description}</p>
        <button onClick={addToCart} style={{ padding: '12px 24px', marginTop: 16 }}>Add to Cart</button>
        {message && <p style={{ marginTop: 12 }}>{message}</p>}
      </div>
    </div>
  );
}
