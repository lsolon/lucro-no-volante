// Direitos do titular (LGPD): baixar e apagar os próprios dados.
import { User, GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, writeBatch, DocumentData } from 'firebase/firestore';
import { db } from '../firebase';
import { LEGAL_VERSION } from './consent';

const SUBCOLLECTIONS = ['entries', 'campaigns', 'privateRides'];

export async function exportMyData(user: User) {
  const data: Record<string, unknown> = { exportadoEm: new Date().toISOString(), email: user.email, nome: user.displayName };
  const one = async (name: string, path: string, id: string) => {
    try {
      const snap = await getDoc(doc(db, path, id));
      data[name] = snap.exists() ? snap.data() : null;
    } catch (err) {
      console.warn(`Sem acesso a ${path}:`, err);
    }
  };
  await one('perfil', 'users', user.uid);
  await one('aceite', 'consent_records', `${user.uid}_${LEGAL_VERSION}`);
  await one('assinatura', 'subscriptions', user.uid);
  if (user.email) await one('testeGratis', 'trials', user.email.toLowerCase());
  for (const sub of SUBCOLLECTIONS) {
    const snap = await getDocs(collection(db, 'users', user.uid, sub));
    data[sub] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'meus-dados-lucronovolante.json' }).click();
  URL.revokeObjectURL(url);
}

export async function deleteMyAccount(user: User) {
  // Confirma a identidade antes de apagar: sem login recente o Firebase recusa excluir a conta.
  await reauthenticateWithPopup(user, new GoogleAuthProvider());

  for (const sub of SUBCOLLECTIONS) {
    const docs = (await getDocs(collection(db, 'users', user.uid, sub))).docs;
    if (sub === 'privateRides') {
      for (const d of docs) {
        const token = (d.data() as DocumentData).token;
        if (token) await deleteDoc(doc(db, 'public_bookings', token)).catch((e) => console.warn(e));
      }
    }
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(doc(db, 'users', user.uid));
  await user.delete();
}
