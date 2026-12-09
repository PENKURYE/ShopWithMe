import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import StartupSkeleton from './StartupSkeleton';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import { usePreferences } from '../lib/PreferencesContext';

const icons = {
  marketplace: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6" />
      <circle cx="10" cy="19" r="1.2" />
      <circle cx="18" cy="19" r="1.2" />
    </>
  ),
  orders: (
    <>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v8.5" />
    </>
  ),
  warranty: (
    <>
      <path d="M12 3 19 6v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  refund: (
    <>
      <path d="M4 7h13a4 4 0 0 1 0 8H8" />
      <path d="m8 11-4 4 4 4M20 5v4" />
    </>
  ),
  support: (
    <>
      <path d="M4 5h16v11H9l-5 4V5Z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  bell: (
    <>
      <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </>
  ),
  login: (
    <>
      <path d="M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5" />
      <path d="m10 16 4-4-4-4M14 12H3" />
    </>
  ),
  signup: (
    <>
      <path d="M15 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 3 18.5V20" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M16 11h6" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
    </>
  ),
  product: (
    <>
      <path d="M4 7h16l-1 13H5L4 7Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </>
  ),
  sales: (
    <>
      <path d="M4 19V5M4 19h17" />
      <path d="m7 15 4-4 3 2 6-7" />
    </>
  ),
  switch: (
    <>
      <path d="M7 7h13l-3-3M17 17H4l3 3" />
      <path d="m17 4 3 3-3 3M7 14l-3 3 3 3" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </>
  ),
};

function NavIcon({ name }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export default function Layout({ children }) {
  const router = useRouter();
  const { user, loading, setMode } = useAuth();
  const { t } = usePreferences();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef(null);
  const links = [
    { href: '/', label: t('nav.marketplace'), icon: 'marketplace' },
    { href: '/cart', label: t('nav.cart'), icon: 'cart' },
    { href: '/orders', label: t('nav.orders'), icon: 'orders' },
  ];
  const moreLinks = user ? [
    { href: '/refunds', label: t('nav.refunds'), icon: 'refund' },
    { href: '/warranties', label: t('nav.warranties'), icon: 'warranty' },
    { href: '/support', label: t('nav.support'), icon: 'support' },
    ...(user.isAdmin ? [{ href: '/admin/payments', label: t('nav.ownerPayments'), icon: 'sales' }] : []),
  ] : [];
  const moreIsActive = moreLinks.some(({ href }) => router.pathname === href);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    setMoreOpen(false);
  }, [router.asPath]);

  // shortcut: badge refreshes on page change only; add polling or push if users need live counts.
  useEffect(() => {
    if (!user) return setUnreadCount(0);
    api.myNotifications().then(({ data }) => setUnreadCount(data.unreadCount)).catch(() => {});
  }, [user, router.asPath]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) setMoreOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [moreOpen]);

  return (
    <div className="app-shell">
      <header className="glass-nav">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <defs>
                <linearGradient id="brand-bag-gradient" x1="7" y1="5" x2="33" y2="36" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#8295FF" />
                  <stop offset="1" stopColor="#2785FF" />
                </linearGradient>
              </defs>
              <path d="M12.5 14V11a7.5 7.5 0 0 1 15 0v3" stroke="#7186FF" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M8 14.5h24l2 19H6l2-19Z" fill="url(#brand-bag-gradient)" />
              <path d="M12 18v10" stroke="white" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <span>ShopWithMe</span>
        </Link>
        {/* Brand only until the saved login is checked, so logged-out links don't flash. */}
        {!loading && (
        <nav className="top-nav" aria-label={t('nav.primary')}>
          {links.map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-link${router.pathname === href ? ' is-active' : ''}`}
            >
              <NavIcon name={icon} />
              <span>{label}</span>
            </Link>
          ))}
          {moreLinks.length > 0 && (
            <div className="nav-more" ref={moreMenuRef}>
              <button
                className={`nav-link nav-more-button${moreIsActive ? ' is-active' : ''}`}
                type="button"
                aria-label={t('nav.moreOptions')}
                aria-expanded={moreOpen}
                aria-controls="primary-more-links"
                onClick={() => setMoreOpen((open) => !open)}
              >
                <NavIcon name="menu" />
                <span>{t('nav.more')}</span>
                <svg className="nav-more-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {moreOpen && (
                <div className="nav-more-dropdown" id="primary-more-links" aria-label={t('nav.moreMenu')}>
                  {moreLinks.map(({ href, label, icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className={`nav-link nav-more-link${router.pathname === href ? ' is-active' : ''}`}
                      aria-current={router.pathname === href ? 'page' : undefined}
                      onClick={() => setMoreOpen(false)}
                    >
                      <NavIcon name={icon} />
                      <span>{label}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
          {user?.isSeller && <span className="nav-divider" aria-hidden="true" />}
          {user ? (
            <>
              {user.isSeller && (
                <Link href="/seller/dashboard" className={`nav-link${router.pathname.startsWith('/seller') ? ' is-active' : ''}`}>
                  <NavIcon name="dashboard" />
                  <span>{t('nav.sellerCenter')}</span>
                </Link>
              )}
              {user.isSeller && (
                <button className="nav-link mode-button" type="button" onClick={() => {
                  const nextMode = router.pathname.startsWith('/seller') ? 'buyer' : 'seller';
                  setMode(nextMode);
                  router.push(nextMode === 'seller' ? '/seller/dashboard' : '/');
                }}>
                  <NavIcon name="switch" />
                  <span>{t(router.pathname.startsWith('/seller') ? 'nav.switchToBuyer' : 'nav.switchToSeller')}</span>
                </button>
              )}
              <Link
                href="/notifications"
                className={`nav-link nav-bell nav-account-start${router.pathname === '/notifications' ? ' is-active' : ''}`}
                aria-current={router.pathname === '/notifications' ? 'page' : undefined}
                aria-label={t('nav.notificationsUnread', { count: unreadCount })}
              >
                <NavIcon name="bell" />
                {unreadCount > 0 && <span className="nav-badge" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </Link>
              <Link href="/profile" className={`nav-link${router.pathname === '/profile' ? ' is-active' : ''}`}>
                <NavIcon name="profile" />
                <span>{t('nav.profile')}</span>
              </Link>
            </>
          ) : (
            <>
              <Link href="/auth/login" className={`nav-link nav-account-start${router.pathname === '/auth/login' ? ' is-active' : ''}`}>
                <NavIcon name="login" />
                <span>{t('nav.login')}</span>
              </Link>
              <Link href="/auth/register" className="nav-link signup-link">
                <NavIcon name="signup" />
                <span>{t('nav.signup')}</span>
              </Link>
            </>
          )}
        </nav>
        )}
      </header>
      <main className="site-main">{loading ? <StartupSkeleton /> : children}</main>
    </div>
  );
}
