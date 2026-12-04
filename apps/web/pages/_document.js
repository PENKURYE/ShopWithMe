import { Html, Head, Main, NextScript } from 'next/document';

// Runs before the page draws so a saved Dark choice never flashes light first.
// Mirrors resolveTheme in @shopwithme/shared and THEME_KEY in lib/PreferencesContext.js.
const themeScript = `(function () {
  try {
    var mode = localStorage.getItem('swm.theme');
    var dark = mode === 'dark' || (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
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
