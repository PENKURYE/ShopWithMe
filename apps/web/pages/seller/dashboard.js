import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

export default function SellerDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);

  useEffect(() => {
    if (loading) return;
    if (!user?.isSeller) return router.push('/');
    api.getMyStore().then(({ data }) => {
      setStore(data.profile);
      setProducts(data.products);
    });
  }, [loading, user, router]);

  return (
    <div>
      <h1>{store?.storeName || 'Your Store'}</h1>
      <p style={{ color: '#888' }}>{products.length} product(s) listed</p>
      {products.map((p) => (
        <div key={p.id} style={{ border: '1px solid #eee', borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <strong>{p.title}</strong>
          <p>${Number(p.price).toFixed(2)} · Stock: {p.stock}</p>
        </div>
      ))}
      {products.length === 0 && <p>No products yet — add your first one!</p>}
    </div>
  );
}
