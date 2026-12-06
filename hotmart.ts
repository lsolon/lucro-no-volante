// Regras da integração com a Hotmart (webhook 2.0).
// Funções puras, sem acesso a banco, para poderem ser testadas isoladamente.
import { timingSafeEqual } from "crypto";

const DAY = 24 * 60 * 60 * 1000;
// Folga para a Hotmart tentar de novo uma cobrança recorrente antes de bloquear.
const GRACE = 3 * DAY;

export interface HotmartTransaction {
  status: "active" | "revoked";
  expiresAt: number; // epoch ms
}

export type HotmartTransactions = Record<string, HotmartTransaction>;

export type HotmartAction =
  | { type: "grant"; email: string; transaction: string; expiresAt: number }
  | { type: "revoke"; email: string; transaction: string }
  | { type: "ignore"; reason: string };

export function isValidHottok(received: string | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseHotmartEvent(body: any, productId: string): HotmartAction {
  const event = body?.event;
  const data = body?.data;
  const grant = event === "PURCHASE_APPROVED" || event === "PURCHASE_COMPLETE";
  const revoke = event === "PURCHASE_REFUNDED" || event === "PURCHASE_CHARGEBACK";

  // Cancelamento de assinatura não precisa de ação: o acesso vai até o fim do período já pago.
  if (!grant && !revoke) return { type: "ignore", reason: `evento ${event}` };
  if (String(data?.product?.id) !== productId) return { type: "ignore", reason: "outro produto" };

  const email = String(data?.buyer?.email || "").trim().toLowerCase();
  const transaction = String(data?.purchase?.transaction || "").trim();
  if (!email || email.includes("/") || !transaction) {
    return { type: "ignore", reason: "sem e-mail ou transação" };
  }

  if (revoke) return { type: "revoke", email, transaction };

  const paidAt = Number(data.purchase.approved_date || data.purchase.order_date || body.creation_date);
  const nextCharge = Number(data.purchase.date_next_charge);
  const planName = String(data.subscription?.plan?.name || "").toLowerCase();
  const days = planName.includes("anual") ? 365 : planName.includes("mensal") ? 31 : 0;

  let expiresAt: number;
  if (nextCharge > paidAt) expiresAt = nextCharge + GRACE;
  else if (days && paidAt) expiresAt = paidAt + days * DAY + GRACE;
  else return { type: "ignore", reason: `não foi possível calcular a validade (plano "${planName}")` };

  return { type: "grant", email, transaction, expiresAt };
}

// Aceita eventos repetidos ou fora de ordem. Uma transação estornada nunca volta a valer.
export function applyHotmartAction(
  current: HotmartTransactions,
  action: Exclude<HotmartAction, { type: "ignore" }>
): HotmartTransactions {
  const previous = current[action.transaction];
  if (action.type === "revoke") {
    return { ...current, [action.transaction]: { status: "revoked", expiresAt: 0 } };
  }
  if (previous?.status === "revoked") return current;
  return {
    ...current,
    [action.transaction]: {
      status: "active",
      expiresAt: Math.max(previous?.expiresAt || 0, action.expiresAt),
    },
  };
}

export function hotmartAccessUntil(transactions: HotmartTransactions | undefined): number {
  return Object.values(transactions || {})
    .filter((t) => t.status === "active")
    .reduce((max, t) => Math.max(max, t.expiresAt), 0);
}
