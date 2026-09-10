import { useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '../../lib/api';

export default function AddProductPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await api.createProduct({ title, description, price: Number(price), stock: Number(stock) || 0 });
      router.push('/seller/dashboard');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not create product');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: 480 }}>
      <h1>List a new product</h1>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input placeholder="Product title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <textarea placeholder="Description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} required />
        <input placeholder="Price (USD)" type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
        <input placeholder="Stock quantity" type="number" value={stock} onChange={(e) => setStock(e.target.value)} />
        {error && <p style={{ color: '#c33' }}>{error}</p>}
        <button type="submit" disabled={submitting}>{submitting ? 'Publishing…' : 'Publish Product'}</button>
      </form>
    </div>
  );
}
