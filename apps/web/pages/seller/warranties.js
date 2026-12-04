import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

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
const warrantyTypes = ['manufacturer', 'seller', 'extended'];
const durationUnits = ['days', 'months', 'years'];
const claimResolutions = ['REPAIR', 'REPLACEMENT', 'REFUND'];

function emptyPolicy() {
  return { enabled: false, type: 'seller', durationValue: 12, durationUnit: 'months', coverage: '', exclusions: '' };
}

export default function SellerWarrantiesPage() {
  const { t, statusLabel: displayStatus } = usePreferences();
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
      setError(requestError?.response?.data?.error || t('sellerWarranties.loadError'));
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
      setSuccess(t('sellerWarranties.policySaved'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerWarranties.policyError'));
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
      setSuccess(t('sellerWarranties.claimUpdated'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerWarranties.claimError'));
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title={t('sellerWarranties.title')} description={t('sellerWarranties.subtitle')}>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      {loading ? <div className="seller-form-skeleton" role="status"><span /><span /><span /></div> : (
        <>
          <section className="seller-panel warranty-policy-panel">
            <div className="seller-panel-heading"><div><h2>{t('sellerWarranties.policies')}</h2><p>{t('sellerWarranties.policiesHint')}</p></div></div>
            {products.length === 0 ? <div className="seller-empty-state"><h2>{t('sellerWarranties.noProducts')}</h2><p>{t('sellerWarranties.noProductsHint')}</p></div> : (
              <div className="warranty-policy-list">
                {products.map((product) => {
                  const draft = policyDrafts[product.id] || emptyPolicy();
                  return (
                    <article className="warranty-policy-card" key={product.id}>
                      <div className="warranty-policy-title"><h3>{product.title}</h3><span className={`warranty-badge ${draft.enabled ? 'is-active' : 'is-expired'}`}>{t(draft.enabled ? 'sellerWarranties.enabled' : 'sellerWarranties.disabled')}</span></div>
                      <div className="warranty-policy-grid">
                        <label className="seller-field">{t('sellerWarranties.type')}
                          <GlassSelect
                            label={t('sellerWarranties.typeFor', { title: product.title })}
                            icon="category"
                            value={draft.type}
                            options={warrantyTypes.map((value) => ({ value, label: t(`warranty.typeOption.${value}`) }))}
                            onChange={(value) => updatePolicy(product.id, 'type', value)}
                          />
                        </label>
                        <label className="seller-field">{t('sellerWarranties.duration')}
                          <input type="number" min="1" max="3650" value={draft.durationValue} onChange={(event) => updatePolicy(product.id, 'durationValue', Number(event.target.value))} />
                        </label>
                        <label className="seller-field">{t('sellerWarranties.unit')}
                          <GlassSelect
                            label={t('sellerWarranties.unitFor', { title: product.title })}
                            value={draft.durationUnit}
                            options={durationUnits.map((value) => ({ value, label: t(`warranty.unitOption.${value}`) }))}
                            onChange={(value) => updatePolicy(product.id, 'durationUnit', value)}
                          />
                        </label>
                        <label className="warranty-enable"><input type="checkbox" checked={draft.enabled} onChange={(event) => updatePolicy(product.id, 'enabled', event.target.checked)} /> {t('sellerWarranties.enable')}</label>
                        <label className="seller-field warranty-field-wide">{t('sellerWarranties.coverage')}
                          <textarea rows={3} maxLength={5000} value={draft.coverage} onChange={(event) => updatePolicy(product.id, 'coverage', event.target.value)} required={draft.enabled} />
                        </label>
                        <label className="seller-field warranty-field-wide">{t('sellerWarranties.exclusions')}
                          <textarea rows={2} maxLength={5000} value={draft.exclusions} onChange={(event) => updatePolicy(product.id, 'exclusions', event.target.value)} />
                        </label>
                      </div>
                      <button className="seller-button seller-button--primary" type="button" disabled={savingId === product.id} onClick={() => savePolicy(product.id)}>{savingId === product.id ? t('common.saving') : t('sellerWarranties.savePolicy')}</button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="seller-panel warranty-claims-panel">
            <div className="seller-panel-heading"><div><h2>{t('sellerWarranties.claims')}</h2><p>{t('sellerWarranties.claimsHint')}</p></div></div>
            {claims.length === 0 ? <div className="seller-empty-state"><h2>{t('sellerWarranties.noClaims')}</h2><p>{t('sellerWarranties.noClaimsHint')}</p></div> : (
              <div className="warranty-claims-list">
                {claims.map((claim) => {
                  const draft = claimDrafts[claim.id] || { status: claim.status, resolution: claim.resolution || '', resolutionDetails: '' };
                  const product = claim.entitlement.product;
                  return (
                    <article className="warranty-claim-card" key={claim.id}>
                      <div className="warranty-claim-heading"><div><p className="commerce-eyebrow">{t('sellerWarranties.claimNumber', { id: claim.id.slice(0, 8).toUpperCase() })}</p><h3>{product.title}</h3><p>{t('sellerWarranties.claimMeta', { buyer: claim.buyer.fullName, id: claim.entitlement.orderItem.order.id.slice(0, 8).toUpperCase() })}</p></div><span className={`warranty-status warranty-status--${claim.status.toLowerCase()}`}>{displayStatus(claim.status)}</span></div>
                      <p className="warranty-problem">{claim.problem}</p>
                      <details className="warranty-terms"><summary>{t('sellerWarranties.termsAtPurchase')}</summary><p><strong>{t('warranties.coverage')}</strong> {claim.entitlement.coverage}</p>{claim.entitlement.exclusions && <p><strong>{t('warranties.exclusions')}</strong> {claim.entitlement.exclusions}</p>}</details>
                      <div className="warranty-claim-controls">
                        <label className="seller-field">{t('seller.col.statusFilter')}
                          <GlassSelect
                            label={t('sellerWarranties.statusFor', { id: claim.id.slice(0, 8) })}
                            icon="status"
                            value={draft.status}
                            options={claimStatuses.map((status) => ({ value: status, label: displayStatus(status) }))}
                            onChange={(value) => updateClaimDraft(claim.id, 'status', value)}
                          />
                        </label>
                        <label className="seller-field">{t('sellerWarranties.resolution')}
                          <GlassSelect
                            label={t('sellerWarranties.resolutionFor', { id: claim.id.slice(0, 8) })}
                            icon="status"
                            value={draft.resolution}
                            options={[{ value: '', label: t('claim.resolution.select') }, ...claimResolutions.map((value) => ({ value, label: t(`claim.resolution.${value}`) }))]}
                            onChange={(value) => updateClaimDraft(claim.id, 'resolution', value)}
                          />
                        </label>
                        <label className="seller-field warranty-field-wide">{t('sellerWarranties.resolutionDetails')}
                          <textarea rows={2} maxLength={3000} value={draft.resolutionDetails} onChange={(event) => updateClaimDraft(claim.id, 'resolutionDetails', event.target.value)} />
                        </label>
                      </div>
                      <div className="warranty-form-actions">
                        <button className="seller-button seller-button--primary" type="button" disabled={savingId === claim.id} onClick={() => saveClaim(claim.id)}>{savingId === claim.id ? t('common.saving') : t('sellerWarranties.updateClaim')}</button>
                        <a className="seller-button seller-button--quiet" href={`/support?ticket=${claim.supportTicketId}`}>{t('support.openConversation')}</a>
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
