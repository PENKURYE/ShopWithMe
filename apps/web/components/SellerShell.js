import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useState } from 'react';
import { api } from '../lib/api';
import { loginHref } from '../lib/useRequireAuth';

const sections = [
  {
    label: 'Overview',
    links: [{ href: '/seller/dashboard', label: 'Dashboard', icon: '▦' }],
  },
  {
    label: 'Catalog',
    links: [
      { href: '/seller/products', label: 'All Products', icon: '□' },
      { href: '/seller/add-product', label: 'Add New Product', icon: '+' },
      { href: '/seller/categories', label: 'Categories', icon: '◈' },
      { href: '/seller/inventory', label: 'Inventory', icon: '▤' },
    ],
  },
  {
    label: 'Business',
    links: [
      { href: '/seller/sales', label: 'Sales', icon: '↗' },
      { href: '/seller/orders', label: 'Orders', icon: '▣' },
      { href: '/seller/customers', label: 'Customers', icon: '◎' },
      { href: '/seller/warranties', label: 'Warranties', icon: '◇' },
      { href: '/seller/refunds', label: 'Refunds', icon: '↩' },
      { href: '/seller/support', label: 'Customer service', icon: '✉' },
    ],
  },
  {
    label: 'Store',
    links: [
      { href: '/seller/store', label: 'My Store Profile', icon: '⌂' },
      { href: '/seller/settings', label: 'Settings', icon: '⚙' },
    ],
  },
];

export default function SellerShell({ children, title, description, action }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [supportAccess, setSupportAccess] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(loginHref(router.asPath));
    else if (!user.isSeller && router.pathname === '/seller/support') {
      api.sellerSupportStaff()
        .then(() => setSupportAccess(true))
        .catch(() => router.replace('/profile'));
    } else if (!user.isSeller) {
      setSupportAccess(false);
      router.replace('/profile');
    }
  }, [loading, user, router, router.pathname]);

  const canAccessSellerCenter = user?.isSeller || supportAccess;
  if (loading || !canAccessSellerCenter) {
    return (
      <div className="seller-loading" role="status" aria-label="Loading Seller Center">
        <span /><span /><span />
      </div>
    );
  }

  return (
    <div className="seller-layout">
      <aside className="seller-sidebar" aria-label="Seller Center navigation">
        <div className="seller-sidebar-brand">
          <span className="seller-brand-mark">S</span>
          <div><strong>Seller Center</strong><small>Manage your business</small></div>
        </div>
        {(user.isSeller ? sections : sections.filter((section) => section.links.some((link) => link.href === '/seller/support')).map((section) => ({
          ...section,
          links: section.links.filter((link) => link.href === '/seller/support'),
        }))).map((section) => (
          <div className="seller-nav-section" key={section.label}>
            <p>{section.label}</p>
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
                  {link.label}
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
