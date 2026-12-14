import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

// Ao mudar o texto dos termos ou da política, atualize a versão: todos aceitam de novo.
export const LEGAL_VERSION = '2026-12-13';

export interface ConsentInput {
  ageGroup: 'crianca' | 'adolescente' | 'adulto' | '';
  guardianName: string;
  guardianEmail: string;
  guardianOk: boolean;
  terms: boolean;
  marketing: boolean;
}

export const EMPTY_CONSENT: ConsentInput = {
  ageGroup: '', guardianName: '', guardianEmail: '', guardianOk: false, terms: false, marketing: false,
};

export const isMinor = (c: ConsentInput) => c.ageGroup === 'crianca' || c.ageGroup === 'adolescente';

export function consentError(c: ConsentInput): string | null {
  if (!c.ageGroup) return 'Informe a sua idade.';
  if (isMinor(c)) {
    if (!c.guardianName.trim() || !/^\S+@\S+\.\S+$/.test(c.guardianEmail.trim())) return 'Informe o nome e o e-mail do responsável.';
    if (!c.guardianOk) return 'O responsável precisa autorizar.';
  }
  if (!c.terms) return 'É preciso aceitar os Termos de Uso e a Política de Privacidade.';
  return null;
}

export const consentRef = (uid: string) => doc(db, 'consent_records', `${uid}_${LEGAL_VERSION}`);

export const saveConsent = (uid: string, c: ConsentInput) =>
  setDoc(consentRef(uid), {
    userId: uid,
    version: LEGAL_VERSION,
    ageGroup: c.ageGroup,
    guardianName: isMinor(c) ? c.guardianName.trim() : '',
    guardianEmail: isMinor(c) ? c.guardianEmail.trim() : '',
    marketing: c.marketing,
    acceptedAt: serverTimestamp(),
  });

export const hasConsent = async (uid: string) => (await getDoc(consentRef(uid))).exists();

export const getMarketing = async (uid: string) => !!(await getDoc(consentRef(uid))).data()?.marketing;

export const setMarketing = (uid: string, marketing: boolean) =>
  updateDoc(consentRef(uid), { marketing, marketingUpdatedAt: serverTimestamp() });
