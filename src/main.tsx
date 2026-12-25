import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ConsentGate } from './components/ConsentGate.tsx';
import { CookieBanner } from './components/CookieBanner.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import PublicPassengerBookingView from './components/PublicPassengerBookingView.tsx';
import './index.css';

// Link público do passageiro (/r/{token}): abre sem login e sem tela de aceite do motorista
const publicTokenMatch = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)\/?$/);

createRoot(document.getElementById('root')!).render(
  publicTokenMatch ? (
    <StrictMode>
      <ErrorBoundary>
        <PublicPassengerBookingView token={publicTokenMatch[1]} />
      </ErrorBoundary>
    </StrictMode>
  ) : (
  <StrictMode>
    <ErrorBoundary>
      <ConsentGate>
        <App />
      </ConsentGate>
      <CookieBanner />
    </ErrorBoundary>
  </StrictMode>
  ),
);
