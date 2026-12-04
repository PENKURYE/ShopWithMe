import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import { api, assetUrl } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

const emptyProfile = {
  storeName: '',
  description: '',
  logoUrl: '',
  bannerUrl: '',
  contactEmail: '',
  contactPhone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  country: '',
  postalCode: '',
};

export default function SellerStorePage() {
  const { t } = usePreferences();
  const [profile, setProfile] = useState(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    api.getMyStore()
      .then(({ data }) => setProfile({ ...emptyProfile, ...data.profile }))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('storeProfile.loadError')))
      .finally(() => setLoading(false));
  }, []);

  function change(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
  }

  async function uploadImage(field, file) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)
      || file.size > 5 * 1024 * 1024) {
      setError(t('storeProfile.badImage'));
      return;
    }
    setUploading(field);
    setError('');
    setSuccess('');
    try {
      const body = new FormData();
      body.append('images', file);
      const { data } = await api.uploadProductImages(body);
      change(field, data.images[0]);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('storeProfile.uploadError'));
    } finally {
      setUploading('');
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.updateStore(profile);
      setProfile({ ...emptyProfile, ...data.profile });
      setSuccess(t('storeProfile.saved'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('storeProfile.saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SellerShell title={t('seller.nav.storeProfile')} description={t('storeProfile.subtitle')}>
      {loading ? <div className="seller-form-skeleton" role="status"><span /><span /><span /></div> : (
        <form className="seller-panel seller-form seller-store-form" onSubmit={saveProfile}>
          <section className="seller-form-section">
            <div className="seller-section-heading"><h2>{t('storeProfile.identity')}</h2><p>{t('storeProfile.identityHint')}</p></div>
            <label className="seller-field"><span className="seller-field-label">{t('store.name')} <span aria-hidden="true">*</span></span>
              <input value={profile.storeName} maxLength={120} onChange={(event) => change('storeName', event.target.value)} required />
            </label>
            <label className="seller-field">{t('storeProfile.description')}
              <textarea rows={4} maxLength={3000} value={profile.description || ''} onChange={(event) => change('description', event.target.value)} />
            </label>
            <div className="seller-field-row">
              {[
                ['logoUrl', t('storeProfile.logo')],
                ['bannerUrl', t('storeProfile.banner')],
              ].map(([field, label]) => (
                <div className="seller-field" key={field}>
                  <span>{label}</span>
                  {profile[field] && (
                    <div className={`seller-store-image-preview${field === 'bannerUrl' ? ' seller-store-image-preview--banner' : ''}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={assetUrl(profile[field])} alt={t('storeProfile.preview', { label })} />
                    </div>
                  )}
                  <input type="url" placeholder={t('storeProfile.pasteUrl')} value={profile[field] || ''} onChange={(event) => change(field, event.target.value)} />
                  <label className="seller-upload-control">
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => uploadImage(field, event.target.files?.[0])} />
                    {uploading === field ? t('storeProfile.uploading') : t('storeProfile.upload', { label })}
                  </label>
                </div>
              ))}
            </div>
          </section>
          <section className="seller-form-section">
            <div className="seller-section-heading"><h2>{t('storeProfile.contactInfo')}</h2><p>{t('storeProfile.contactHint')}</p></div>
            <div className="seller-field-row">
              <label className="seller-field">{t('store.contactEmail')}
                <input type="email" value={profile.contactEmail || ''} onChange={(event) => change('contactEmail', event.target.value)} />
              </label>
              <label className="seller-field">{t('store.contactPhone')}
                <input type="tel" value={profile.contactPhone || ''} onChange={(event) => change('contactPhone', event.target.value)} />
              </label>
            </div>
          </section>
          <section className="seller-form-section">
            <div className="seller-section-heading"><h2>{t('store.address')}</h2><p>{t('storeProfile.addressHint')}</p></div>
            <div className="seller-field-row">
              <label className="seller-field">{t('store.addressLine1')}
                <input value={profile.addressLine1 || ''} onChange={(event) => change('addressLine1', event.target.value)} />
              </label>
              <label className="seller-field">{t('store.addressLine2')}
                <input value={profile.addressLine2 || ''} onChange={(event) => change('addressLine2', event.target.value)} />
              </label>
            </div>
            <div className="seller-field-row seller-address-row">
              <label className="seller-field">{t('address.city')}<input value={profile.city || ''} onChange={(event) => change('city', event.target.value)} /></label>
              <label className="seller-field">{t('address.state')}<input value={profile.state || ''} onChange={(event) => change('state', event.target.value)} /></label>
              <label className="seller-field">{t('address.zip')}<input value={profile.postalCode || ''} onChange={(event) => change('postalCode', event.target.value)} /></label>
              <label className="seller-field">{t('address.country')}<input value={profile.country || ''} onChange={(event) => change('country', event.target.value)} /></label>
            </div>
          </section>
          {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
          {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
          <div className="seller-form-actions"><button className="seller-button seller-button--primary" disabled={saving}>{saving ? t('common.saving') : t('storeProfile.save')}</button></div>
        </form>
      )}
    </SellerShell>
  );
}
