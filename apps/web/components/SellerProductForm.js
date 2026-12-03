import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { api, assetUrl } from '../lib/api';
import SellerShell from './SellerShell';
import GlassSelect from './GlassSelect';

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
  const [values, setValues] = useState(initialProduct);
  const [images, setImages] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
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
      if (active) setError(requestError?.response?.data?.error || 'Could not load product details.');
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
    if (files.length > availableSlots) setError('A product can have up to 10 images.');
    else if (invalidFiles) setError('Images must be JPG, PNG, WebP or GIF files no larger than 5 MB each.');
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

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (values.originalPrice && Number(values.originalPrice) < Number(values.price)) {
        throw new Error('Original price should be at least the selling price.');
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
      setError(requestError?.response?.data?.error || requestError.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  const discount = values.originalPrice && Number(values.originalPrice) > Number(values.price)
    ? Math.round((1 - Number(values.price) / Number(values.originalPrice)) * 100)
    : 0;

  return (
    <SellerShell
      title={productId ? 'Edit product' : 'Add new product'}
      description="Keep product details clear so customers know exactly what they are buying."
    >
      {loading ? (
        <div className="seller-form-skeleton" role="status"><span /><span /><span /></div>
      ) : (
        <form className="seller-form seller-panel" onSubmit={handleSubmit}>
          <div className="seller-form-grid">
            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>Basic information</h2><p>Tell customers about your product.</p></div>
              <label className="seller-field">
                <span className="seller-field-label">Product name <span aria-hidden="true">*</span></span>
                <input value={values.title} onChange={(event) => change('title', event.target.value)} maxLength={160} required />
              </label>
              <div className="seller-field-row">
                <label className="seller-field">SKU
                  <input value={values.sku} onChange={(event) => change('sku', event.target.value)} maxLength={80} placeholder="Optional unique code" />
                </label>
                <label className="seller-field">Category
                  <GlassSelect
                    label="Category"
                    icon="category"
                    value={values.categoryId}
                    onChange={(value) => change('categoryId', value)}
                    options={[
                      { value: '', label: 'Uncategorized' },
                      ...categories.map((category) => ({ value: category.id, label: category.name })),
                    ]}
                  />
                </label>
              </div>
              <label className="seller-field"><span className="seller-field-label">Brand <span className="seller-optional">Optional</span></span>
                <input value={values.brand} onChange={(event) => change('brand', event.target.value)} maxLength={100} />
              </label>
              <label className="seller-field"><span className="seller-field-label">Description <span aria-hidden="true">*</span></span>
                <textarea value={values.description} onChange={(event) => change('description', event.target.value)} rows={6} maxLength={5000} required />
              </label>
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>Product images</h2><p>Upload up to 10 images. The first image is the primary image.</p></div>
              <div className="seller-image-grid">
                {images.map((image, index) => (
                  <div className={`seller-image-preview${index === 0 ? ' is-primary' : ''}`} key={`${image.url}-${index}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(image.url)} alt={`Product image ${index + 1}`} />
                    {index === 0 && <span>Primary</span>}
                    <div className="seller-image-actions">
                      {index > 0 && <button type="button" onClick={() => setPrimaryImage(index)} aria-label={`Set image ${index + 1} as primary`}>Set primary</button>}
                      <button type="button" onClick={() => removeImage(index)} aria-label={`Remove image ${index + 1}`}>Remove</button>
                    </div>
                  </div>
                ))}
                {images.length < 10 && (
                  <button className="seller-image-upload" type="button" onClick={() => fileInput.current?.click()}>
                    <span aria-hidden="true">＋</span><strong>Add images</strong><small>JPG, PNG, WebP or GIF</small>
                  </button>
                )}
              </div>
              <input ref={fileInput} className="seller-hidden-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={addImages} />
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>Pricing</h2><p>Set the current price and optional original price.</p></div>
              <div className="seller-field-row">
                <label className="seller-field"><span className="seller-field-label">Selling price <span aria-hidden="true">*</span></span>
                  <div className="seller-input-prefix"><span>$</span><input type="number" min="0.01" step="0.01" value={values.price} onChange={(event) => change('price', event.target.value)} required /></div>
                </label>
                <label className="seller-field"><span className="seller-field-label">Original price <span className="seller-optional">Optional</span></span>
                  <div className="seller-input-prefix"><span>$</span><input type="number" min="0.01" step="0.01" value={values.originalPrice} onChange={(event) => change('originalPrice', event.target.value)} /></div>
                </label>
              </div>
              <div className="seller-discount-note">{discount ? `${discount}% discount compared with original price` : 'Add an original price to show a discount.'}</div>
            </section>

            <section className="seller-form-section">
              <div className="seller-section-heading"><h2>Inventory</h2><p>Manage stock and low-stock reminders.</p></div>
              <div className="seller-field-row">
                <label className="seller-field">Stock quantity
                  <input type="number" min="0" step="1" value={values.stock} onChange={(event) => change('stock', event.target.value)} required />
                </label>
                <label className="seller-field">Low stock threshold
                  <input type="number" min="0" step="1" value={values.lowStockThreshold} onChange={(event) => change('lowStockThreshold', event.target.value)} required />
                </label>
              </div>
              <label className="seller-toggle-field">
                <input type="checkbox" checked={values.trackInventory} onChange={(event) => change('trackInventory', event.target.checked)} />
                <span><strong>Track inventory</strong><small>Show low-stock alerts for this product.</small></span>
              </label>
            </section>

            <section className="seller-form-section seller-form-section--wide">
              <div className="seller-section-heading"><h2>Publishing</h2><p>Choose whether this product is available in the marketplace.</p></div>
              <label className="seller-field seller-status-field">Product status
                <GlassSelect
                  label="Product status"
                  icon="status"
                  value={values.status}
                  onChange={(value) => change('status', value)}
                  options={[
                    { value: 'DRAFT', label: 'Draft' },
                    { value: 'PUBLISHED', label: 'Published' },
                    { value: 'UNPUBLISHED', label: 'Unpublished' },
                  ]}
                />
              </label>
            </section>
          </div>
          {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
          <div className="seller-form-actions">
            <button type="button" className="seller-button seller-button--quiet" onClick={() => router.push('/seller/products')}>Cancel</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={saving}>
              {saving ? 'Saving…' : productId ? 'Save changes' : 'Save product'}
            </button>
          </div>
        </form>
      )}
    </SellerShell>
  );
}
