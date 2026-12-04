import '@fontsource/chakra-petch/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Landing from './Landing';
import { initAnalytics } from './analytics';
import './tokens.css';
import './identity.css';
import './styles.css';
import './landing.css';

const CONSOLE_TABS = ['overview', 'approvals', 'logs', 'chain', 'eval', 'scenario'];
const ConsoleApp = lazy(() => import('./App').then((module) => ({ default: module.ConsoleApp })));

/** The landing page is the site root; the console lives at #/console/*. */
function Root() {
  const isConsole = () => {
    const hash = window.location.hash;
    if (hash.startsWith('#/console/')) return true;
    // Bookmarks from before the landing page existed keep working.
    return CONSOLE_TABS.includes(hash.replace(/^#\//, ''));
  };
  const [console, setConsole] = useState(isConsole);
  useEffect(() => {
    if (!isConsole()) {
      void initAnalytics();
    }
    const handler = () => setConsole(isConsole());
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to main content
      </a>
      {console ? (
        <Suspense fallback={<p className="loading">Loading governance console…</p>}>
          <ConsoleApp />
        </Suspense>
      ) : (
        <Landing />
      )}
    </>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
createRoot(container).render(<Root />);
