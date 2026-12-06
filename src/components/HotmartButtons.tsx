import { useEffect, useState } from 'react';
import { auth } from '../firebase';

type Links = { mensal: string | null; anual: string | null };

function checkoutUrl(base: string) {
  const url = new URL(base);
  const email = auth.currentUser?.email;
  if (email) url.searchParams.set('email', email);
  return url.toString();
}

// Só aparece quando os links de checkout estão configurados no servidor.
export function HotmartButtons() {
  const [links, setLinks] = useState<Links | null>(null);

  useEffect(() => {
    fetch('/api/hotmart/links')
      .then((r) => (r.ok ? r.json() : null))
      .then(setLinks)
      .catch(() => setLinks(null));
  }, []);

  const plans = [
    { label: 'Assinar plano mensal', url: links?.mensal },
    { label: 'Assinar plano anual', url: links?.anual },
  ].filter((p) => p.url);
  if (!plans.length) return null;

  return (
    <div className="flex flex-col gap-2 w-full">
      {plans.map((plan) => (
        <button
          key={plan.label}
          onClick={() => window.open(checkoutUrl(plan.url!), '_blank', 'noopener')}
          className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3 px-6 rounded-xl transition-colors"
        >
          {plan.label} (Hotmart)
        </button>
      ))}
      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
        <strong>Atenção:</strong> o acesso ao app é feito somente com uma conta Google. No pagamento, use
        exatamente o e-mail da sua conta Google
        {auth.currentUser?.email ? (
          <>
            : <strong>{auth.currentUser.email}</strong>
          </>
        ) : null}
        . Com outro e-mail, o acesso não é liberado automaticamente.
      </p>
    </div>
  );
}
