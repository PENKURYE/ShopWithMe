import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

export default function ProfilePage() {
  const { user, refreshAfterBecomingSeller } = useAuth();
  const router = useRouter();
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!user) {
    return <section className="seller-panel seller-profile-prompt"><h1>Your profile</h1><p>Please log in to view your account or start a store.</p><Link className="seller-button seller-button--primary" href="/auth/login">Log in</Link></section>;
  }

  async function handleBecomeSeller(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.becomeSeller({ storeName });
      await refreshAfterBecomingSeller(data.token);
      router.push('/seller/dashboard');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not create seller profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="seller-profile-page">
      <header className="seller-page-heading">
        <div><h1>Your profile</h1><p>Manage your ShopWithMe account.</p></div>
      </header>
      <section className="seller-panel seller-account-card">
        <span className="seller-avatar">{user.fullName?.charAt(0)?.toUpperCase() || 'U'}</span>
        <div><h2>{user.fullName}</h2><p>{user.email}</p></div>
      </section>
      {user.isSeller ? (
        <section className="seller-panel seller-become-card">
          <div><h2>Your seller account is ready</h2><p>Manage your listings, orders, and store profile in Seller Center.</p></div>
          <Link className="seller-button seller-button--primary" href="/seller/dashboard">Open Seller Center</Link>
        </section>
      ) : (
        <section className="seller-panel seller-become-card">
          <div><h2>Start selling on ShopWithMe</h2><p>Use your buyer account to create a store and list products.</p></div>
          <form onSubmit={handleBecomeSeller}>
            <label className="seller-field">Store name
              <input value={storeName} onChange={(event) => setStoreName(event.target.value)} maxLength={120} required />
            </label>
            {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
            <button type="submit" className="seller-button seller-button--primary" disabled={submitting}>{submitting ? 'Creating store…' : 'Become a Seller'}</button>
          </form>
        </section>
      )}
    </div>
  );
}
