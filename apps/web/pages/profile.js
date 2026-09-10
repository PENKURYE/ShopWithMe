import { useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

export default function ProfilePage() {
  const { user, refreshAfterBecomingSeller } = useAuth();
  const router = useRouter();
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!user) return <p>Please log in to view your profile.</p>;

  async function handleBecomeSeller(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.becomeSeller({ storeName });
      await refreshAfterBecomingSeller(data.token);
      router.push('/seller/dashboard');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not create seller profile');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: 420 }}>
      <h1>{user.fullName}</h1>
      <p style={{ color: '#888' }}>{user.email}</p>

      {user.isSeller ? (
        <p>You're already set up as a seller — use the mode switch in the header to jump into Seller mode.</p>
      ) : (
        <div style={{ marginTop: 24 }}>
          <h2 style={{ fontSize: 16 }}>Start selling on ShopWithMe</h2>
          <form onSubmit={handleBecomeSeller} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
            <input placeholder="Your store name" value={storeName} onChange={(e) => setStoreName(e.target.value)} required />
            {error && <p style={{ color: '#c33' }}>{error}</p>}
            <button type="submit" disabled={submitting}>{submitting ? 'Creating…' : 'Become a Seller'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
