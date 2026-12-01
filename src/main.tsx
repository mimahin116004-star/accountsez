import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __AEZ_MOUNTED__?: boolean;
    __aezResetAppCacheKeepLogin?: (shouldReload?: boolean) => Promise<void>;
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    if (sessionStorage.getItem('aez_preload_recovered') !== '1') {
      sessionStorage.setItem('aez_preload_recovered', '1');
      if (window.__aezResetAppCacheKeepLogin) {
        void window.__aezResetAppCacheKeepLogin(true);
      } else {
        window.location.reload();
      }
    }
  } catch {
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

window.__AEZ_MOUNTED__ = true;
try {
  sessionStorage.removeItem('aez_cache_reset_attempted');
  sessionStorage.removeItem('aez_preload_recovered');
} catch {
  // ignore storage restrictions
}
