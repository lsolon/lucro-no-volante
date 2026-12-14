// Google Analytics só é carregado depois do aceite. Sem aceite, nada é enviado ao Google.
import ReactGA from 'react-ga4';

const KEY = 'lucro_analytics';
const ID = import.meta.env.VITE_GA_ID || 'G-H0GPB9JDNC';
let loaded = false;

export const analyticsChoice = () => localStorage.getItem(KEY) as 'granted' | 'denied' | null;

export function trackPage(page: string, title?: string) {
  if (analyticsChoice() !== 'granted') return;
  if (!loaded) {
    loaded = true;
    ReactGA.initialize(ID, { gtagOptions: { allow_google_signals: false } });
  }
  ReactGA.send({ hitType: 'pageview', page, title });
}

export function chooseAnalytics(choice: 'granted' | 'denied') {
  localStorage.setItem(KEY, choice);
  if (choice === 'granted') return trackPage(window.location.pathname);
  // Recusou depois de ter aceitado: apaga os cookies e recarrega sem o rastreador.
  if (loaded) {
    document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter((n) => n.startsWith('_ga')).forEach((n) => {
      for (const domain of ['', `; domain=.${location.hostname}`]) document.cookie = `${n}=; max-age=0; path=/${domain}`;
    });
    location.reload();
  }
}
