import { usePreferences } from '../lib/PreferencesContext';

// Shown while the saved login is checked: the Marketplace shell with pulsing placeholders.
export default function StartupSkeleton() {
  const { t } = usePreferences();
  return (
    <section className="startup-skeleton" aria-busy="true" aria-live="polite">
      <span className="visually-hidden">{t('common.loading')}</span>
      <div className="startup-skeleton-hero">
        <span className="skeleton skeleton-title" aria-hidden="true" />
        <span className="skeleton skeleton-subtitle" aria-hidden="true" />
        <span className="skeleton skeleton-pill" aria-hidden="true" />
      </div>
      <div className="marketplace-panel">
        <div className="product-grid">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <article className="product-card" key={index} aria-hidden="true">
              <span className="skeleton skeleton-image" />
              <span className="skeleton skeleton-line" style={{ width: '40%' }} />
              <span className="skeleton skeleton-line" style={{ width: '85%' }} />
              <span className="skeleton skeleton-line skeleton-line--last" style={{ width: '30%' }} />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
