import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { CalendarProvider } from './contexts/CalendarContext';
import { UIProvider } from './contexts/UIContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { captureCampaign } from './lib/campaign';
import { initExternalAnalytics } from './lib/externalAnalytics';
import { initInstall } from './lib/install';
import './styles/theme.css';
import './styles/app.css';
import './styles/mobile.css';

function FatalFallback() {
  return (
    <div className="ts-banned-gate">
      <div className="ts-banned-box">
        <h1 className="ts-banned-title">Что-то пошло не так</h1>
        <p className="ts-banned-text">
          Приложение не запустилось. Обновите страницу — обычно это помогает.
        </p>
        <button className="ts-btn-outline" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </div>
    </div>
  );
}

initExternalAnalytics();
initInstall();
captureCampaign();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="root" fallback={() => <FatalFallback />}>
      <HelmetProvider>
        <BrowserRouter>
          <UIProvider>
            <AuthProvider>
              <CalendarProvider>
                <App />
              </CalendarProvider>
            </AuthProvider>
          </UIProvider>
        </BrowserRouter>
      </HelmetProvider>
    </ErrorBoundary>
  </StrictMode>
);
