import { useEffect } from 'react';
import { Noto_Sans_Khmer } from 'next/font/google';
import '../styles/globals.css';
import { AuthProvider } from '../lib/AuthContext';
import { PreferencesProvider } from '../lib/PreferencesContext';
import Layout from '../components/Layout';

// Self-hosted by Next (no request to Google from the browser); used only for Khmer text via :lang(km) in globals.css.
const khmerFont = Noto_Sans_Khmer({ subsets: ['khmer'], weight: ['400', '600', '700'], variable: '--font-khmer', display: 'swap' });

export default function App({ Component, pageProps }) {
  // On <html> so menus and dialogs rendered outside the app root also get the variable.
  useEffect(() => {
    document.documentElement.classList.add(khmerFont.variable);
  }, []);

  return (
    <PreferencesProvider>
      <AuthProvider>
        <Layout>
          <Component {...pageProps} />
        </Layout>
      </AuthProvider>
    </PreferencesProvider>
  );
}
