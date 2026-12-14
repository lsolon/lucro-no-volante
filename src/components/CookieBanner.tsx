import React from 'react';
import { analyticsChoice, chooseAnalytics } from '../lib/analytics';
import { PolicyModal } from './PolicyModal';

export function CookieBanner() {
  const [open, setOpen] = React.useState(() => analyticsChoice() === null);
  const [policy, setPolicy] = React.useState(false);
  if (!open) return null;
  const choose = (c: 'granted' | 'denied') => { chooseAnalytics(c); setOpen(false); };
  const button = 'flex-1 py-2 rounded-xl font-bold border-2 border-blue-600 text-blue-700';
  return (
    <>
      <div role="dialog" aria-label="Cookies" className="fixed bottom-0 inset-x-0 z-[90] p-3">
        <div className="max-w-xl mx-auto bg-white text-slate-700 rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-3 text-sm">
          <p>Podemos usar o Google Analytics para saber como o app é usado? Nada é enviado sem o seu aceite. <button className="underline text-blue-700" onClick={() => setPolicy(true)}>Saiba mais</button></p>
          <div className="flex gap-3">
            <button className={button} onClick={() => choose('denied')}>Recusar</button>
            <button className={button} onClick={() => choose('granted')}>Aceitar</button>
          </div>
        </div>
      </div>
      <PolicyModal isOpen={policy} onClose={() => setPolicy(false)} type="privacy" />
    </>
  );
}
