import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { api, assetUrl } from '../lib/api';
import SellerShell from './SellerShell';
import GlassSelect from './GlassSelect';
import { usePreferences } from '../lib/PreferencesContext';

const initialProduct = {
  title: '',
  sku: '',
  categoryId: '',
  brand: '',
  description: '',
  price: '',
  originalPrice: '',
  stock: '0',
  lowStockThreshold: '5',
  trackInventory: true,
  status: 'DRAFT',
};

export default function SellerProductForm({ productId }) {
  const router = useRouter();
  const { t, statusLabel, categoryLabel } = usePreferences();
  const [values, setValues] = useState(initialProduct);
  const [images, setImages] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const fileInput = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.listSellerCategories(),
      productId ? api.getSellerProduct(productId) : Promise.resolve(null),
    ]).then(([categoryResponse, productResponse]) => {
      if (!active) return;
      setCategories(categoryResponse.data.categories || []);
      if (productResponse) {
        const product = productResponse.data.product;
        setValues({
          title: product.title || '',
          sku: product.sku || '',
          categoryId: product.categoryId || '',
          brand: product.brand || '',
          description: product.description || '',
          price: product.price || '',
          originalPrice: product.originalPrice || '',
          stock: String(product.stock ?? 0),
          lowStockThreshold: String(product.lowStockThreshold ?? 5),
          trackInventory: product.trackInventory ?? true,
          status: product.status || 'PUBLISHED',
        });
        setImages((product.images || []).map((url) => ({ url, file: null })));
      }
    }).catch((requestError) => {
      if (active) setError(requestError?.response?.data?.error || t('productForm.loadError'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [productId]);

  function change(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function addImages(event) {
    const files = Array.from(event.target.files || []);
    const availableSlots = Math.max(0, 10 - images.length);
    const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const selectedFiles = files.slice(0, availableSlots);
    const validFiles = selectedFiles.filter((file) => acceptedTypes.includes(file.type) && file.size <= 5 * 1024 * 1024);
    const invalidFiles = selectedFiles.some((file) => !acceptedTypes.includes(file.type) || file.size > 5 * 1024 * 1024);
    if (files.length > availableSlots) setError(t('productForm.maxImages'));
    else if (invalidFiles) setError(t('productForm.badImages'));
    else setError('');
    setImages((current) => [
      ...current,
      ...validFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
    event.target.value = '';
  }

  function removeImage(index) {
    setImages((current) => {
      const removed = current[index];
      if (removed?.file) URL.revokeObjectURL(removed.url);
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  }

  function setPrimaryImage(index) {
    setImages((current) => [current[index], ...current.filter((_, itemIndex) => itemIndex !== index)]);
  }

  function showCategoryError(message) {
    setCategoryError(message);
    document.getElementById('product-category').focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setCategoryError('');
    if (values.status === 'PUBLISHED' && !values.categoryId) {
      setError('');
      showCategoryError(t('productForm.categoryRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (values.originalPrice && Number(values.originalPrice) < Number(values.price)) {
        throw new Error(t('productForm.originalTooLow'));
      }
      let savedImages = images.filter((image) => !image.file).map((image) => image.url);
      const localImages = images.filter((image) => image.file);
      if (localImages.length) {
        const body = new FormData();
        localImages.forEach((image) => body.append('images', image.file));
        const response = await api.uploadProductImages(body);
        const uploaded = response.data.images.map((url) => ({ file: null, url }));
        const merged = images.map((image) => image.file ? uploaded.shift() : image);
        savedImages = merged.map((image) => image.url);
      }
      const payload = {
        ...values,
        price: Number(values.price),
        originalPrice: values.originalPrice ? Number(values.originalPrice) : null,
        stock: Number(values.stock),
        lowStockThreshold: Number(values.lowStockThreshold),
        images: savedImages,
        categoryId: values.categoryId || null,
      };
      if (productId) await api.updateProduct(productId, payload);
      else await api.createProduct(payload);
      router.push(`/seller/products?saved=${productId ? 'updated' : 'created'}`);
    } catch (requestError) {
      const data = requestError?.response?.data;
      if (data?.field === 'categoryId') showCategoryError(data.error);
      else setError(data?.error || requestError.message || t('productForm.saveError'));
    } finally {
      setSaving(false);
    }
  }

  const discount = values.originalPrice && Number(values.originalPrice) > Number(values.price)
    ? Math.round((1 - Number(values.price) / Number(values.originalPrice)) * 100)
    : 0;

  return (
    <SellerShell
      title={t(productId ? 'productForm.editTitle' : 'productForm.addTitle')}
      description={t('productForm.description')}
    >
      {loading ? (
        <div className="seller-form-skeleton" role="status"><span /><span /><span /></div>
      ) : (
        <form className="seller-form seller-panel" onSubmit={handleSubmit}>
          <div className="seller-form-grid">
            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>{t('productForm.basic')}</h2><p>{t('productForm.basicHint')}</p></div>
              <label className="seller-field">
                <span className="seller-field-label">{t('productForm.name')} <span aria-hidden="true">*</span></span>
                <input value={values.title} onChange={(event) => change('title', event.target.value)} maxLength={160} required />
              </label>
              <div className="seller-field-row">
                <label className="seller-field">SKU
                  <input value={values.sku} onChange={(event) => change('sku', event.target.value)} maxLength={80} placeholder={t('productForm.skuPlaceholder')} />
                </label>
                <label className="seller-field">
                  <span className="seller-field-label">{t('productForm.category')} {values.status === 'PUBLISHED' && <span aria-hidden="true">*</span>}</span>
                  <GlassSelect
                    id="product-category"
                    errorId={categoryError ? 'product-category-error' : undefined}
                    label={t('productForm.category')}
                    icon="category"
                    value={values.categoryId}
                    onChange={(value) => { change('categoryId', value); setCategoryError(''); }}
                    options={[
                      { value: '', label: t('productForm.uncategorized') },
                      ...categories.map((category) => ({ value: category.id, label: categoryLabel(category.name) })),
                    ]}
                  />
                  {categoryError && <span className="commerce-error" id="product-category-error" role="alert">{categoryError}</span>}
                </label>
              </div>
              <label className="seller-field"><span className="seller-field-label">{t('productForm.brand')} <span className="seller-optional">{t('common.optionalTag')}</span></span>
                <input value={values.brand} onChange={(event) => change('brand', event.target.value)} maxLength={100} />
              </label>
              <label className="seller-field"><span className="seller-field-label">{t('common.description')} <span aria-hidden="true">*</span></span>
                <textarea value={values.description} onChange={(event) => change('description', event.target.value)} rows={6} maxLength={5000} required />
              </label>
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>{t('productForm.images')}</h2><p>{t('productForm.imagesHint')}</p></div>
              <div className="seller-image-grid">
                {images.map((image, index) => (
                  <div className={`seller-image-preview${index === 0 ? ' is-primary' : ''}`} key={`${image.url}-${index}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(image.url)} alt={t('productForm.imageAlt', { number: index + 1 })} />
                    {index === 0 && <span>{t('productForm.primary')}</span>}
                    <div className="seller-image-actions">
                      {index > 0 && <button type="button" onClick={() => setPrimaryImage(index)} aria-label={t('productForm.setPrimaryLabel', { number: index + 1 })}>{t('productForm.setPrimary')}</button>}
                      <button type="button" onClick={() => removeImage(index)} aria-label={t('productForm.removeImage', { number: index + 1 })}>{t('cart.remove')}</button>
                    </div>
                  </div>
                ))}
                {images.length < 10 && (
                  <button className="seller-image-upload" type="button" onClick={() => fileInput.current?.click()}>
                    <span aria-hidden="true">＋</span><strong>{t('productForm.addImages')}</strong><small>JPG, PNG, WebP or GIF</small>
                  </button>
                )}
              </div>
              <input ref={fileInput} className="seller-hidden-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={addImages} />
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>{t('productForm.pricing')}</h2><p>{t('productForm.pricingHint')}</p></div>
              <div className="seller-field-row">
                <label className="seller-field"><span className="seller-field-label">{t('productForm.price')} <span aria-hidden="true">*</span></span>
                  <div className="seller-input-prefix"><span>$</span><input type="number" min="0.01" step="0.01" value={values.price} onChange={(event) => change('price', event.target.value)} required /></div>
                </label>
                <label className="seller-field"><span className="seller-field-label">{t('productForm.originalPrice')} <span className="seller-optional">{t('common.optionalTag')}</span></span>
                  <div className="seller-input-prefix"><span>$</span><input type="number" min="0.01" step="0.01" value={values.originalPrice} onChange={(event) => change('originalPrice', event.target.value)} /></div>
                </label>
              </div>
              <div className="seller-discount-note">{discount ? t('productForm.discount', { percent: discount }) : t('productForm.discountHint')}</div>
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>{t('productForm.inventory')}</h2><p>{t('productForm.inventoryHint')}</p></div>
              <div className="seller-field-row">
                <label className="seller-field">{t('productForm.stock')}
                  <input type="number" min="0" step="1" value={values.stock} onChange={(event) => change('stock', event.target.value)} required />
                </label>
                <label className="seller-field">{t('productForm.lowStock')}
                  <input type="number" min="0" step="1" value={values.lowStockThreshold} onChange={(event) => change('lowStockThreshold', event.target.value)} required />
                </label>
              </div>
              <label className="seller-toggle-field">
                <input type="checkbox" checked={values.trackInventory} onChange={(event) => change('trackInventory', event.target.checked)} />
                <span><strong>{t('productForm.track')}</strong><small>{t('productForm.trackHint')}</small></span>
              </label>
            </section>

            <section className="seller-form-section seller-form-section--wide">
              <div className="seller-section-heading"><h2>{t('productForm.publishing')}</h2><p>{t('productForm.publishingHint')}</p></div>
              <label className="seller-field seller-status-field">{t('productForm.status')}
                <GlassSelect
                  label={t('productForm.status')}
                  icon="status"
                  value={values.status}
                  onChange={(value) => change('status', value)}
                  options={['DRAFT', 'PUBLISHED', 'UNPUBLISHED'].map((value) => ({ value, label: statusLabel(value) }))}
                />
              </label>
            </section>
          </div>
          {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
          <div className="seller-form-actions">
            <button type="button" className="seller-button seller-button--quiet" onClick={() => router.push('/seller/products')}>{t('common.cancel')}</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={saving}>
              {saving ? t('common.saving') : t(productId ? 'productForm.saveChanges' : 'productForm.save')}
            </button>
          </div>
        </form>
      )}
    </SellerShell>
  );
}
