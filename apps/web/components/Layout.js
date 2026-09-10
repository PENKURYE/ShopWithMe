import Link from 'next/link';
import { useAuth } from '../lib/AuthContext';

export default function Layout({ children }) {
  const { user, mode, setMode, logout } = useAuth();

  return (
    <div>
      <header style={styles.header}>
        <Link href="/" style={styles.logo}>ShopWithMe</Link>
        <nav style={styles.nav}>
          {mode === 'seller' && user?.isSeller ? (
            <>
              <Link href="/seller/dashboard">Dashboard</Link>
              <Link href="/seller/add-product">Add Product</Link>
              <Link href="/seller/sales">Sales</Link>
            </>
          ) : (
            <>
              <Link href="/">Marketplace</Link>
              <Link href="/cart">Cart</Link>
              <Link href="/orders">Orders</Link>
            </>
          )}
          {user ? (
            <>
              <Link href="/profile">Profile</Link>
              {user.isSeller && (
                <button style={styles.modeBtn} onClick={() => setMode(mode === 'buyer' ? 'seller' : 'buyer')}>
                  Switch to {mode === 'buyer' ? 'Seller' : 'Buyer'} mode
                </button>
              )}
              <button style={styles.linkBtn} onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <Link href="/auth/login">Log in</Link>
              <Link href="/auth/register">Sign up</Link>
            </>
          )}
        </nav>
      </header>
      <main style={styles.main}>{children}</main>
    </div>
  );
}

const styles = {
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', borderBottom: '1px solid #eee' },
  logo: { fontWeight: 700, fontSize: 20, textDecoration: 'none', color: '#111' },
  nav: { display: 'flex', gap: 20, alignItems: 'center' },
  modeBtn: { border: '1px solid #111', background: '#111', color: '#fff', borderRadius: 20, padding: '6px 14px', cursor: 'pointer' },
  linkBtn: { border: 'none', background: 'none', color: '#c33', cursor: 'pointer' },
  main: { maxWidth: 960, margin: '0 auto', padding: '32px' },
};
