import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';

export default function Home() {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState('');

  async function load(q = '') {
    const { data } = await api.listProducts({ q });
    setProducts(data.items);
  }

  useEffect(() => { load(); }, []);

  return (
    <div>
      <h1>Marketplace</h1>
      <form onSubmit={(e) => { e.preventDefault(); load(query); }} style={{ marginBottom: 24 }}>
        <input
          placeholder="Search products…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: '100%', padding: 10 }}
        />
      </form>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 20 }}>
        {products.map((p) => (
          <Link key={p.id} href={`/products/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 12 }}>
              <div style={{ height: 140, background: '#f5f5f5', borderRadius: 6, marginBottom: 10 }}>
                {p.images?.[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.images[0]} alt={p.title} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6 }} />
                )}
              </div>
              <strong>{p.title}</strong>
              <p style={{ color: '#888', fontSize: 13, margin: '4px 0' }}>
                {p.seller?.sellerProfile?.storeName || p.seller?.fullName}
              </p>
              <p style={{ fontWeight: 700 }}>${Number(p.price).toFixed(2)}</p>
            </div>
          </Link>
        ))}
        {products.length === 0 && <p>No products yet.</p>}
      </div>
    </div>
  );
}
