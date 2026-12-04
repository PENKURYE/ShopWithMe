import '../styles/globals.css';
import { AuthProvider } from '../lib/AuthContext';
import { PreferencesProvider } from '../lib/PreferencesContext';
import Layout from '../components/Layout';

export default function App({ Component, pageProps }) {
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
