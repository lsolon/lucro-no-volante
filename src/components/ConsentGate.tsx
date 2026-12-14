// Sem o aceite da versão atual, o app não é montado: nada é gravado sobre a pessoa.
import React from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { ConsentInput, EMPTY_CONSENT, consentError, hasConsent, isMinor, saveConsent } from '../lib/consent';
import { PolicyModal } from './PolicyModal';

const field = 'w-full bg-slate-50 border border-slate-300 rounded-xl py-3 px-4 text-slate-900';
const link = 'underline text-blue-700';

function Check({ on, toggle, children }: { on: boolean; toggle: () => void; children: React.ReactNode }) {
  return (
    <label className="flex gap-3 items-start text-sm text-slate-600 cursor-pointer">
      <input type="checkbox" checked={on} onChange={toggle} className="mt-0.5 w-5 h-5 shrink-0" />
      <span>{children}</span>
    </label>
  );
}

function ConsentForm({ onSubmit, onCancel }: { onSubmit: (c: ConsentInput) => Promise<void>; onCancel: () => void }) {
  const [value, setValue] = React.useState(EMPTY_CONSENT);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [policy, setPolicy] = React.useState<'terms' | 'privacy' | null>(null);
  const set = (patch: Partial<ConsentInput>) => setValue((v) => ({ ...v, ...patch }));
  const open = (type: 'terms' | 'privacy') => (e: React.MouseEvent) => { e.preventDefault(); setPolicy(type); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = consentError(value);
    if (problem) return setError(problem);
    setError('');
    setSaving(true);
    try {
      await onSubmit(value);
    } catch (err) {
      console.error(err);
      setError('Não foi possível registrar o aceite. Tente novamente.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 pb-40">
      <form onSubmit={submit} className="w-full max-w-md bg-white rounded-3xl p-6 border border-slate-200 shadow-xl flex flex-col gap-4">
        <h1 className="text-2xl font-black text-slate-900 text-center">Antes de continuar</h1>
        {error && <p role="alert" className="text-sm font-bold text-red-600 text-center">{error}</p>}
        <select aria-label="Sua idade" value={value.ageGroup} className={field}
          onChange={(e) => set({ ageGroup: e.target.value as ConsentInput['ageGroup'], guardianOk: false })}>
          <option value="">Sua idade</option>
          <option value="crianca">Menos de 12 anos</option>
          <option value="adolescente">De 12 a 17 anos</option>
          <option value="adulto">18 anos ou mais</option>
        </select>
        {isMinor(value) && (
          <div className="flex flex-col gap-3 rounded-2xl border border-blue-300 p-3">
            <p className="text-sm font-bold text-blue-700">Chame seu pai, mãe ou responsável para preencher esta parte.</p>
            <input className={field} placeholder="Nome do responsável" value={value.guardianName} onChange={(e) => set({ guardianName: e.target.value })} />
            <input className={field} type="email" placeholder="E-mail do responsável" value={value.guardianEmail} onChange={(e) => set({ guardianEmail: e.target.value })} />
            <Check on={value.guardianOk} toggle={() => set({ guardianOk: !value.guardianOk })}>
              Sou o responsável e autorizo o cadastro e o tratamento dos dados deste menor.
            </Check>
          </div>
        )}
        <Check on={value.terms} toggle={() => set({ terms: !value.terms })}>
          Li e aceito os <button type="button" className={link} onClick={open('terms')}>Termos de Uso</button> e a{' '}
          <button type="button" className={link} onClick={open('privacy')}>Política de Privacidade</button>.
        </Check>
        <Check on={value.marketing} toggle={() => set({ marketing: !value.marketing })}>
          (Opcional) {isMinor(value) ? 'O responsável quer' : 'Quero'} receber novidades por e-mail.
        </Check>
        <button disabled={saving} className="bg-blue-600 text-white font-bold py-3 rounded-2xl disabled:opacity-60">
          {saving ? 'Salvando...' : 'Aceitar e continuar'}
        </button>
        <button type="button" onClick={onCancel} className="text-sm underline text-slate-500">Sair sem aceitar</button>
      </form>
      <PolicyModal isOpen={!!policy} onClose={() => setPolicy(null)} type={policy || 'privacy'} />
    </div>
  );
}

export function ConsentGate({ children }: { children: React.ReactNode }) {
  const [uid, setUid] = React.useState<string | null>(null);
  const [state, setState] = React.useState<'checking' | 'open' | 'ask' | 'error'>('checking');

  const check = React.useCallback(async (id: string) => {
    setState('checking');
    try {
      setState((await hasConsent(id)) ? 'open' : 'ask');
    } catch (err) {
      console.error('Falha ao conferir o aceite:', err);
      setState('error');
    }
  }, []);

  React.useEffect(() => onAuthStateChanged(auth, (user) => {
    setUid(user?.uid ?? null);
    if (user) check(user.uid);
    else setState('open');
  }), [check]);

  if (state === 'open') return <>{children}</>;
  if (state === 'ask' && uid) {
    return <ConsentForm onCancel={() => signOut(auth)} onSubmit={async (c) => { await saveConsent(uid, c); setState('open'); }} />;
  }
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-6 text-center text-slate-600">
      {state === 'error' && uid ? (
        <>
          <p>Não foi possível carregar sua conta. Confira a internet.</p>
          <button onClick={() => check(uid)} className="bg-blue-600 text-white font-bold py-3 px-6 rounded-2xl">Tentar de novo</button>
          <button onClick={() => signOut(auth)} className="text-sm underline">Sair</button>
        </>
      ) : (
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      )}
    </div>
  );
}
