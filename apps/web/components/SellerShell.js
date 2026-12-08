import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useState } from 'react';
import { api } from '../lib/api';
import { loginHref } from '../lib/safeNextPath';
import { usePreferences } from '../lib/PreferencesContext';

const sections = [
  {
    labelKey: 'seller.nav.overview',
    links: [{ href: '/seller/dashboard', labelKey: 'seller.nav.dashboard', icon: '▦' }],
  },
  {
    labelKey: 'seller.nav.catalog',
    links: [
      { href: '/seller/products', labelKey: 'seller.nav.products', icon: '□' },
      { href: '/seller/add-product', labelKey: 'seller.nav.addProduct', icon: '+' },
      { href: '/seller/categories', labelKey: 'seller.nav.categories', icon: '◈' },
      { href: '/seller/inventory', labelKey: 'seller.nav.inventory', icon: '▤' },
    ],
  },
  {
    labelKey: 'seller.nav.business',
    links: [
      { href: '/seller/sales', labelKey: 'seller.nav.sales', icon: '↗' },
      { href: '/seller/orders', labelKey: 'seller.nav.orders', icon: '▣' },
      { href: '/seller/customers', labelKey: 'seller.nav.customers', icon: '◎' },
      { href: '/seller/warranties', labelKey: 'seller.nav.warranties', icon: '◇' },
      { href: '/seller/refunds', labelKey: 'seller.nav.refunds', icon: '↩' },
      { href: '/seller/earnings', labelKey: 'seller.nav.earnings', icon: '$' },
      { href: '/seller/support', labelKey: 'seller.nav.support', icon: '✉' },
    ],
  },
  {
    labelKey: 'seller.nav.store',
    links: [
      { href: '/seller/store', labelKey: 'seller.nav.storeProfile', icon: '⌂' },
      { href: '/seller/settings', labelKey: 'seller.nav.settings', icon: '⚙' },
    ],
  },
];

export default function SellerShell({ children, title, description, action }) {
  const { user, loading } = useAuth();
  const { t } = usePreferences();
  const router = useRouter();
  const [supportAccess, setSupportAccess] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(loginHref(router.asPath));
    else if (!user.isSeller && router.pathname === '/seller/support') {
      api.sellerSupportStaff()
        .then(() => setSupportAccess(true))
        .catch((err) => { if (err?.response?.status !== 401) router.replace('/profile'); }); // 401 goes to login, see AuthContext
    } else if (!user.isSeller) {
      setSupportAccess(false);
      router.replace('/profile');
    }
  }, [loading, user, router, router.pathname]);

  const canAccessSellerCenter = user?.isSeller || supportAccess;
  if (loading || !canAccessSellerCenter) {
    return (
      <div className="seller-loading" role="status" aria-label={t('seller.loading')}>
        <span /><span /><span />
      </div>
    );
  }

  return (
    <div className="seller-layout">
      <aside className="seller-sidebar" aria-label={t('seller.navLabel')}>
        <div className="seller-sidebar-brand">
          <span className="seller-brand-mark">S</span>
          <div><strong>{t('nav.sellerCenter')}</strong><small>{t('seller.manageBusiness')}</small></div>
        </div>
        {(user.isSeller ? sections : sections.filter((section) => section.links.some((link) => link.href === '/seller/support')).map((section) => ({
          ...section,
          links: section.links.filter((link) => link.href === '/seller/support'),
        }))).map((section) => (
          <div className="seller-nav-section" key={section.labelKey}>
            <p>{t(section.labelKey)}</p>
            {section.links.map((link) => {
              const active = router.pathname === link.href
                || (link.href === '/seller/products' && router.pathname.startsWith('/seller/products/'));
              return (
                <Link
                  className={`seller-side-link${active ? ' is-active' : ''}`}
                  href={link.href}
                  key={link.href}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="seller-side-icon" aria-hidden="true">{link.icon}</span>
                  {t(link.labelKey)}
                </Link>
              );
            })}
          </div>
        ))}
        <div className="seller-sidebar-footer">
          <span className="seller-avatar">{user.fullName?.charAt(0)?.toUpperCase() || 'S'}</span>
          <div><strong>{user.fullName}</strong><small>{user.email}</small></div>
        </div>
      </aside>
      <section className="seller-main">
        {(title || action) && (
          <header className="seller-page-heading">
            <div>
              {title && <h1>{title}</h1>}
              {description && <p>{description}</p>}
            </div>
            {action}
          </header>
        )}
        {children}
      </section>
    </div>
  );
}
