import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { authFetch } from './api';

const cacheKey = (uid: string) => `lnv_access_${uid}`;

function readCache(uid: string): number {
  try {
    return Number(localStorage.getItem(cacheKey(uid))) || 0;
  } catch {
    return 0;
  }
}

// Consulta no servidor se há assinatura válida. O último resultado fica salvo
// para o assinante não ser bloqueado quando estiver sem internet.
export function useSubscription(user: User | null) {
  const [result, setResult] = useState<{ uid: string; until: number; checked: boolean } | null>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    let until = readCache(uid);
    try {
      const response = await authFetch('/api/access', { signal: AbortSignal.timeout(8000) });
      if (response.ok) {
        const data = await response.json();
        until = data.expiresAt || 0;
        try {
          localStorage.setItem(cacheKey(uid), String(until));
        } catch {}
      }
    } catch (e) {
      console.warn('[Assinatura] Consulta indisponível:', e);
    }
    setResult({ uid, until, checked: true });
  }, [user]);

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [refresh]);

  const current = user && result?.uid === user.uid ? result : null;
  const until = current?.until ?? (user ? readCache(user.uid) : 0);

  return { isSubscriber: until > Date.now(), isChecking: !!user && !current?.checked, refresh };
}
