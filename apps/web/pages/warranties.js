import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, assetUrl } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { usePreferences } from '../lib/PreferencesContext';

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
  const { t, statusLabel } = usePreferences();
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
      .catch((requestError) => setError(requestError?.response?.data?.error || t('warranties.loadError')))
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
          setError(t('warranties.uploadFailed', { reason: uploadError?.response?.data?.error || t('support.retryInConversation') }));
        }
      }
      setEvidenceFiles([]);
      setSuccess(t('warranties.submitted'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('warranties.submitError'));
    } finally {
      setSaving(false);
    }
  }

  async function cancelClaim(claimId) {
    if (!window.confirm(t('warranties.cancelConfirm'))) return;
    setError('');
    try {
      const { data } = await api.cancelWarrantyClaim(claimId);
      setWarranties((current) => current.map((warranty) => ({
        ...warranty,
        claims: warranty.claims.map((claim) => claim.id === claimId ? data.claim : claim),
      })));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('warranties.cancelError'));
    }
  }

  if (authLoading || loading) {
    return <div className="commerce-page"><div className="utility-empty-state" role="status">{t('warranties.loading')}</div></div>;
  }

  return (
    <div className="commerce-page warranty-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">◇</span>
        <div><p className="commerce-eyebrow">{t('warranties.eyebrow')}</p><h1>{t('warranties.title')}</h1><p className="commerce-heading-copy">{t('warranties.subtitle')}</p></div>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {success && <p className="order-success-message" role="status">{success}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>{t('warranties.signIn')}</h2><Link className="utility-action-link" href="/auth/login">{t('nav.login')}</Link></section>
      ) : warranties.length === 0 ? (
        <section className="commerce-panel utility-empty-state"><h2>{t('warranties.none')}</h2><p>{t('warranties.noneHint')}</p><Link className="utility-action-link" href="/">{t('orders.explore')}</Link></section>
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
                  <div><p className="commerce-eyebrow">{t('warranties.typeHeading', { type: t(`warranty.type.${warranty.type.toLowerCase()}`) })}</p><h2>{warranty.product.title}</h2><p>{t('warranties.order', { id: warranty.orderItem.order.id.slice(0, 8).toUpperCase() })}</p></div>
                  <span className={`warranty-badge ${expired ? 'is-expired' : 'is-active'}`}>{statusLabel(expired ? 'EXPIRED' : 'ACTIVE')}</span>
                </div>
                <div className="warranty-dates">
                  <div><span>{t('warranties.purchased')}</span><strong>{new Date(warranty.orderItem.order.createdAt).toLocaleDateString()}</strong></div>
                  <div><span>{t('warranties.starts')}</span><strong>{new Date(warranty.startsAt).toLocaleDateString()}</strong></div>
                  <div><span>{t('warranties.expires')}</span><strong>{new Date(warranty.expiresAt).toLocaleDateString()}</strong></div>
                  <div><span>{t('warranties.duration')}</span><strong>{t('warranties.durationValue', { count: warranty.durationValue, unit: t(`warranty.unit.${warranty.durationUnit.toLowerCase()}`) })}</strong></div>
                </div>
                <details className="warranty-terms">
                  <summary>{t('warranties.viewTerms')}</summary>
                  <p><strong>{t('warranties.coverage')}</strong> {warranty.coverage}</p>
                  {warranty.exclusions && <p><strong>{t('warranties.exclusions')}</strong> {warranty.exclusions}</p>}
                </details>
                {warranty.claims?.length > 0 && (
                  <div className="warranty-claim-history">
                    <h3>{t('warranties.claimHistory')}</h3>
                    {warranty.claims.map((claim) => (
                      <div className="warranty-claim-row" key={claim.id}>
                        <span className={`warranty-status warranty-status--${claim.status.toLowerCase()}`}>{statusLabel(claim.status)}</span>
                        <span>{new Date(claim.createdAt).toLocaleDateString()}</span>
                        {claim.supportTicketId && <Link href={`/support?ticket=${claim.supportTicketId}`}>{t('support.openConversation')}</Link>}
                        {claim.status === 'SUBMITTED' && <button className="warranty-cancel-button" type="button" onClick={() => cancelClaim(claim.id)}>{t('common.cancel')}</button>}
                      </div>
                    ))}
                  </div>
                )}
                {!expired && !activeClaim && (
                  claimingId === warranty.id ? (
                    <form className="warranty-claim-form" onSubmit={submitClaim}>
                      <label className="seller-field">{t('warranties.describe')}
                        <textarea value={problem} onChange={(event) => setProblem(event.target.value)} maxLength={5000} rows={4} required />
                      </label>
                      <label className="support-file-picker">{t('support.attach')}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => setEvidenceFiles(Array.from(event.target.files || []))} /></label>
                      {evidenceFiles.length > 0 && <span className="support-muted">{t('support.filesSelected', { count: evidenceFiles.length })}</span>}
                      <div className="warranty-form-actions">
                        <button className="seller-button seller-button--primary" disabled={saving}>{saving ? t('common.submitting') : t('warranties.submitClaim')}</button>
                        <button className="seller-button seller-button--quiet" type="button" onClick={() => { setClaimingId(''); setProblem(''); }}>{t('common.cancel')}</button>
                      </div>
                    </form>
                  ) : <button className="seller-button seller-button--primary" type="button" onClick={() => setClaimingId(warranty.id)}>{t('warranties.startClaim')}</button>
                )}
                {activeClaim && <p className="warranty-note">{t('warranties.activeClaim')}</p>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
