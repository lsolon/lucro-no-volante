import React from 'react';
import { auth } from '../firebase';
import { analyticsChoice, chooseAnalytics } from '../lib/analytics';
import { getMarketing, setMarketing } from '../lib/consent';
import { deleteMyAccount, exportMyData } from '../lib/accountData';

export function DataRights({ allowDelete = true }: { allowDelete?: boolean }) {
  const user = auth.currentUser;
  const [marketing, setMarketingState] = React.useState(false);
  const [analytics, setAnalytics] = React.useState(analyticsChoice() === 'granted');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (user) getMarketing(user.uid).then(setMarketingState).catch(() => {});
  }, [user?.uid]);

  if (!user) return null; // modo demonstração

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      console.error(err);
      alert(`${failure} Se o problema continuar, escreva para contato@approutinetech.com.br.`);
    }
    setBusy(false);
  };

  const remove = () => {
    if (!window.confirm('Excluir sua conta apaga todos os seus lançamentos e não pode ser desfeito. Se quiser uma cópia, baixe seus dados antes. Continuar?')) return;
    run(async () => { await deleteMyAccount(user); window.location.reload(); }, 'Não foi possível excluir a conta.');
  };

  return (
    <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3 text-sm text-slate-600 text-left">
      <p className="font-bold text-slate-800">Privacidade e meus dados</p>
      <label className="flex gap-3 items-center">
        <input type="checkbox" checked={marketing} onChange={(e) => { const on = e.target.checked; run(async () => { await setMarketing(user.uid, on); setMarketingState(on); }, 'Não foi possível salvar.'); }} />
        Receber novidades por e-mail
      </label>
      <label className="flex gap-3 items-center">
        <input type="checkbox" checked={analytics} onChange={(e) => { setAnalytics(e.target.checked); chooseAnalytics(e.target.checked ? 'granted' : 'denied'); }} />
        Permitir estatísticas de uso (Google Analytics)
      </label>
      <button onClick={() => run(() => exportMyData(user), 'Não foi possível baixar agora.')} disabled={busy} className="w-full py-3 rounded-xl border border-blue-600 text-blue-700 font-bold disabled:opacity-60">
        {busy ? 'Aguarde...' : 'Baixar meus dados'}
      </button>
      {allowDelete && (
        <button onClick={remove} disabled={busy} className="w-full py-2 text-xs font-bold text-red-600 underline disabled:opacity-60">
          Excluir minha conta
        </button>
      )}
    </div>
  );
}
