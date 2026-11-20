import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';

const claimStatuses = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'AWAITING_PRODUCT_RETURN',
  'REPAIR_IN_PROGRESS',
  'REPLACEMENT_PROCESSING',
  'RESOLVED',
];
const warrantyTypeOptions = [
  { value: 'manufacturer', label: 'Manufacturer' },
  { value: 'seller', label: 'Seller' },
  { value: 'extended', label: 'Extended' },
];
const durationUnitOptions = [
  { value: 'days', label: 'Days' },
  { value: 'months', label: 'Months' },
  { value: 'years', label: 'Years' },
];
const claimResolutionOptions = [
  { value: '', label: 'Select resolution' },
  { value: 'REPAIR', label: 'Repair' },
  { value: 'REPLACEMENT', label: 'Replacement' },
  { value: 'REFUND', label: 'Refund (separate approval required)' },
];

function emptyPolicy() {
  return { enabled: false, type: 'seller', durationValue: 12, durationUnit: 'months', coverage: '', exclusions: '' };
}

function displayStatus(status) {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function SellerWarrantiesPage() {
  const [products, setProducts] = useState([]);
  const [claims, setClaims] = useState([]);
  const [policyDrafts, setPolicyDrafts] = useState({});
  const [claimDrafts, setClaimDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [policyResponse, claimResponse] = await Promise.all([
        api.sellerWarrantyPolicies(),
        api.sellerWarrantyClaims(),
      ]);
      const nextProducts = policyResponse.data.products;
      const nextClaims = claimResponse.data.claims;
      setProducts(nextProducts);
      setClaims(nextClaims);
      setPolicyDrafts(Object.fromEntries(nextProducts.map((product) => [product.id, product.warrantyPolicy ? {
        enabled: product.warrantyPolicy.enabled,
        type: product.warrantyPolicy.type.toLowerCase(),
        durationValue: product.warrantyPolicy.durationValue,
        durationUnit: product.warrantyPolicy.durationUnit.toLowerCase(),
        coverage: product.warrantyPolicy.coverage,
        exclusions: product.warrantyPolicy.exclusions || '',
      } : emptyPolicy()])));
      setClaimDrafts(Object.fromEntries(nextClaims.map((claim) => [claim.id, {
        status: claim.status,
        resolution: claim.resolution || '',
        resolutionDetails: claim.resolutionDetails || '',
      }])));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not load warranty management.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function updatePolicy(productId, field, value) {
    setPolicyDrafts((current) => ({ ...current, [productId]: { ...current[productId], [field]: value } }));
  }

  function updateClaimDraft(claimId, field, value) {
    setClaimDrafts((current) => ({ ...current, [claimId]: { ...current[claimId], [field]: value } }));
  }

  async function savePolicy(productId) {
    setSavingId(productId);
    setError('');
    setSuccess('');
    try {
      await api.saveWarrantyPolicy(productId, policyDrafts[productId]);
      setSuccess('Warranty policy saved.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not save this warranty policy.');
    } finally {
      setSavingId('');
    }
  }

  async function saveClaim(claimId) {
    const draft = claimDrafts[claimId];
    setSavingId(claimId);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.updateWarrantyClaim(claimId, draft);
      setClaims((current) => current.map((claim) => claim.id === claimId ? { ...claim, ...data.claim } : claim));
      setSuccess('Claim status updated.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update this claim.');
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title="Warranty management" description="Set product coverage and review buyer claims.">
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      {loading ? <div className="seller-form-skeleton" role="status"><span /><span /><span /></div> : (
        <>
          <section className="seller-panel warranty-policy-panel">
            <div className="seller-panel-heading"><div><h2>Product policies</h2><p>Terms are snapshotted for purchases made while a policy is enabled.</p></div></div>
            {products.length === 0 ? <div className="seller-empty-state"><h2>No products yet</h2><p>Add a product before configuring warranty coverage.</p></div> : (
              <div className="warranty-policy-list">
                {products.map((product) => {
                  const draft = policyDrafts[product.id] || emptyPolicy();
                  return (
                    <article className="warranty-policy-card" key={product.id}>
                      <div className="warranty-policy-title"><h3>{product.title}</h3><span className={`warranty-badge ${draft.enabled ? 'is-active' : 'is-expired'}`}>{draft.enabled ? 'Enabled' : 'Disabled'}</span></div>
                      <div className="warranty-policy-grid">
                        <label className="seller-field">Warranty type
                          <GlassSelect
                            label={`Warranty type for ${product.title}`}
                            icon="category"
                            value={draft.type}
                            options={warrantyTypeOptions}
                            onChange={(value) => updatePolicy(product.id, 'type', value)}
                          />
                        </label>
                        <label className="seller-field">Duration
                          <input type="number" min="1" max="3650" value={draft.durationValue} onChange={(event) => updatePolicy(product.id, 'durationValue', Number(event.target.value))} />
                        </label>
                        <label className="seller-field">Unit
                          <GlassSelect
                            label={`Warranty duration unit for ${product.title}`}
                            value={draft.durationUnit}
                            options={durationUnitOptions}
                            onChange={(value) => updatePolicy(product.id, 'durationUnit', value)}
                          />
                        </label>
                        <label className="warranty-enable"><input type="checkbox" checked={draft.enabled} onChange={(event) => updatePolicy(product.id, 'enabled', event.target.checked)} /> Warranty enabled</label>
                        <label className="seller-field warranty-field-wide">Coverage
                          <textarea rows={3} maxLength={5000} value={draft.coverage} onChange={(event) => updatePolicy(product.id, 'coverage', event.target.value)} required={draft.enabled} />
                        </label>
                        <label className="seller-field warranty-field-wide">Exclusions
                          <textarea rows={2} maxLength={5000} value={draft.exclusions} onChange={(event) => updatePolicy(product.id, 'exclusions', event.target.value)} />
                        </label>
                      </div>
                      <button className="seller-button seller-button--primary" type="button" disabled={savingId === product.id} onClick={() => savePolicy(product.id)}>{savingId === product.id ? 'Saving…' : 'Save policy'}</button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="seller-panel warranty-claims-panel">
            <div className="seller-panel-heading"><div><h2>Warranty claims</h2><p>Review buyer descriptions, terms, and claim progress.</p></div></div>
            {claims.length === 0 ? <div className="seller-empty-state"><h2>No claims yet</h2><p>New buyer claims will appear here.</p></div> : (
              <div className="warranty-claims-list">
                {claims.map((claim) => {
                  const draft = claimDrafts[claim.id] || { status: claim.status, resolution: claim.resolution || '', resolutionDetails: '' };
                  const product = claim.entitlement.product;
                  return (
                    <article className="warranty-claim-card" key={claim.id}>
                      <div className="warranty-claim-heading"><div><p className="commerce-eyebrow">CLAIM #{claim.id.slice(0, 8).toUpperCase()}</p><h3>{product.title}</h3><p>{claim.buyer.fullName} · Order #{claim.entitlement.orderItem.order.id.slice(0, 8).toUpperCase()}</p></div><span className={`warranty-status warranty-status--${claim.status.toLowerCase()}`}>{displayStatus(claim.status)}</span></div>
                      <p className="warranty-problem">{claim.problem}</p>
                      <details className="warranty-terms"><summary>Coverage terms at purchase</summary><p><strong>Coverage:</strong> {claim.entitlement.coverage}</p>{claim.entitlement.exclusions && <p><strong>Exclusions:</strong> {claim.entitlement.exclusions}</p>}</details>
                      <div className="warranty-claim-controls">
                        <label className="seller-field">Status
                          <GlassSelect
                            label={`Status for warranty claim ${claim.id.slice(0, 8)}`}
                            icon="status"
                            value={draft.status}
                            options={claimStatuses.map((status) => ({ value: status, label: displayStatus(status) }))}
                            onChange={(value) => updateClaimDraft(claim.id, 'status', value)}
                          />
                        </label>
                        <label className="seller-field">Resolution
                          <GlassSelect
                            label={`Resolution for warranty claim ${claim.id.slice(0, 8)}`}
                            icon="status"
                            value={draft.resolution}
                            options={claimResolutionOptions}
                            onChange={(value) => updateClaimDraft(claim.id, 'resolution', value)}
                          />
                        </label>
                        <label className="seller-field warranty-field-wide">Resolution details
                          <textarea rows={2} maxLength={3000} value={draft.resolutionDetails} onChange={(event) => updateClaimDraft(claim.id, 'resolutionDetails', event.target.value)} />
                        </label>
                      </div>
                      <div className="warranty-form-actions">
                        <button className="seller-button seller-button--primary" type="button" disabled={savingId === claim.id} onClick={() => saveClaim(claim.id)}>{savingId === claim.id ? 'Saving…' : 'Update claim'}</button>
                        <a className="seller-button seller-button--quiet" href={`/support?ticket=${claim.supportTicketId}`}>Open conversation</a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </SellerShell>
  );
}
