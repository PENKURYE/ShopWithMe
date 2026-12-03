import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, assetUrl } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

function formatStatus(status) {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getImages(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function WarrantiesPage() {
  const { user, loading: authLoading } = useAuth();
  const [warranties, setWarranties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claimingId, setClaimingId] = useState('');
  const [problem, setProblem] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    api.myWarranties()
      .then(({ data }) => setWarranties(data.warranties))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load warranties.'))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  async function submitClaim(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.submitWarrantyClaim(claimingId, { problem });
      setWarranties((current) => current.map((warranty) => (
        warranty.id === claimingId
          ? { ...warranty, claims: [data.claim, ...(warranty.claims || [])] }
          : warranty
      )));
      setClaimingId('');
      setProblem('');
      if (evidenceFiles.length) {
        const formData = new FormData();
        evidenceFiles.forEach((file) => formData.append('files', file));
        try {
          await api.uploadSupportAttachments(data.claim.supportTicketId, formData);
        } catch (uploadError) {
          setError(`Claim submitted, but evidence upload failed: ${uploadError?.response?.data?.error || 'please try again in the conversation.'}`);
        }
      }
      setEvidenceFiles([]);
      setSuccess('Your warranty claim was submitted.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not submit your claim.');
    } finally {
      setSaving(false);
    }
  }

  async function cancelClaim(claimId) {
    if (!window.confirm('Cancel this warranty claim?')) return;
    setError('');
    try {
      const { data } = await api.cancelWarrantyClaim(claimId);
      setWarranties((current) => current.map((warranty) => ({
        ...warranty,
        claims: warranty.claims.map((claim) => claim.id === claimId ? data.claim : claim),
      })));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not cancel this claim.');
    }
  }

  if (authLoading || loading) {
    return <div className="commerce-page"><div className="utility-empty-state" role="status">Loading your warranties…</div></div>;
  }

  return (
    <div className="commerce-page warranty-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">◇</span>
        <div><p className="commerce-eyebrow">AFTER-SALES CARE</p><h1>My Warranties</h1><p className="commerce-heading-copy">Coverage and claim updates for your purchases.</p></div>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {success && <p className="order-success-message" role="status">{success}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>Sign in to view your warranties</h2><Link className="utility-action-link" href="/auth/login">Log in</Link></section>
      ) : warranties.length === 0 ? (
        <section className="commerce-panel utility-empty-state"><h2>No warranties yet</h2><p>Eligible warranty coverage will appear here after purchase.</p><Link className="utility-action-link" href="/">Explore Marketplace</Link></section>
      ) : (
        <div className="warranty-list">
          {warranties.map((warranty) => {
            const image = getImages(warranty.product.images)[0];
            const activeClaim = warranty.claims?.find((claim) => !['RESOLVED', 'REJECTED', 'CANCELLED'].includes(claim.status));
            const expired = new Date(warranty.expiresAt) < new Date();
            return (
              <article className="commerce-panel warranty-card" key={warranty.id}>
                <div className="warranty-product">
                  {image ? <img src={assetUrl(image)} alt="" /> : <span aria-hidden="true">◇</span>}
                  <div><p className="commerce-eyebrow">{warranty.type} WARRANTY</p><h2>{warranty.product.title}</h2><p>Order #{warranty.orderItem.order.id.slice(0, 8).toUpperCase()}</p></div>
                  <span className={`warranty-badge ${expired ? 'is-expired' : 'is-active'}`}>{expired ? 'Expired' : 'Active'}</span>
                </div>
                <div className="warranty-dates">
                  <div><span>Purchased</span><strong>{new Date(warranty.orderItem.order.createdAt).toLocaleDateString()}</strong></div>
                  <div><span>Coverage starts</span><strong>{new Date(warranty.startsAt).toLocaleDateString()}</strong></div>
                  <div><span>Expires</span><strong>{new Date(warranty.expiresAt).toLocaleDateString()}</strong></div>
                  <div><span>Duration</span><strong>{warranty.durationValue} {warranty.durationUnit.toLowerCase()}</strong></div>
                </div>
                <details className="warranty-terms">
                  <summary>View warranty terms</summary>
                  <p><strong>Coverage:</strong> {warranty.coverage}</p>
                  {warranty.exclusions && <p><strong>Exclusions:</strong> {warranty.exclusions}</p>}
                </details>
                {warranty.claims?.length > 0 && (
                  <div className="warranty-claim-history">
                    <h3>Claim history</h3>
                    {warranty.claims.map((claim) => (
                      <div className="warranty-claim-row" key={claim.id}>
                        <span className={`warranty-status warranty-status--${claim.status.toLowerCase()}`}>{formatStatus(claim.status)}</span>
                        <span>{new Date(claim.createdAt).toLocaleDateString()}</span>
                        {claim.supportTicketId && <Link href={`/support?ticket=${claim.supportTicketId}`}>Open conversation</Link>}
                        {claim.status === 'SUBMITTED' && <button className="warranty-cancel-button" type="button" onClick={() => cancelClaim(claim.id)}>Cancel</button>}
                      </div>
                    ))}
                  </div>
                )}
                {!expired && !activeClaim && (
                  claimingId === warranty.id ? (
                    <form className="warranty-claim-form" onSubmit={submitClaim}>
                      <label className="seller-field">Describe the issue
                        <textarea value={problem} onChange={(event) => setProblem(event.target.value)} maxLength={5000} rows={4} required />
                      </label>
                      <label className="support-file-picker">Attach images or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => setEvidenceFiles(Array.from(event.target.files || []))} /></label>
                      {evidenceFiles.length > 0 && <span className="support-muted">{evidenceFiles.length} file(s) selected</span>}
                      <div className="warranty-form-actions">
                        <button className="seller-button seller-button--primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit claim'}</button>
                        <button className="seller-button seller-button--quiet" type="button" onClick={() => { setClaimingId(''); setProblem(''); }}>Cancel</button>
                      </div>
                    </form>
                  ) : <button className="seller-button seller-button--primary" type="button" onClick={() => setClaimingId(warranty.id)}>Submit a warranty claim</button>
                )}
                {activeClaim && <p className="warranty-note">You have an active claim for this warranty.</p>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
