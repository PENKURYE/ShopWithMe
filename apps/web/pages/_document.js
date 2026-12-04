import { Html, Head, Main, NextScript } from 'next/document';

// Runs before the page draws so a saved Dark choice never flashes light first, and <html lang> is right for fonts.
// Mirrors resolveTheme / pickLocale in @shopwithme/shared and the keys in lib/PreferencesContext.js.
const themeScript = `(function () {
  try {
    var mode = localStorage.getItem('swm.theme');
    var dark = mode === 'dark' || (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var locale = localStorage.getItem('swm.locale');
    if (locale !== 'en' && locale !== 'km') {
      locale = (navigator.languages || []).some(function (tag) { return String(tag).toLowerCase().indexOf('km') === 0; }) ? 'km' : 'en';
    }
    document.documentElement.lang = locale;
  } catch (error) {}
})();`;

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
