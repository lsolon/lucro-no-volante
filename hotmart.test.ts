import { test } from "node:test";
import assert from "node:assert/strict";
import { applyHotmartAction, hotmartAccessUntil, isValidHottok, parseHotmartEvent } from "./hotmart.ts";

const DAY = 86400000;
const paid = 1_800_000_000_000;
const body = (event: string, extra: any = {}, plan = "Mensal", tx = "HP1") => ({
  event,
  data: {
    product: { id: 123 },
    buyer: { email: " Motorista@Exemplo.com " },
    purchase: { transaction: tx, approved_date: paid, ...extra },
    subscription: { plan: { name: plan } },
  },
});
const act = (b: any) => parseHotmartEvent(b, "123") as any;

test("token", () => {
  assert.equal(isValidHottok("abc", "abc"), true);
  assert.equal(isValidHottok("abd", "abc"), false);
  assert.equal(isValidHottok(undefined, "abc"), false);
  assert.equal(isValidHottok("", ""), false);
});

test("compra aprovada: mensal, anual e próxima cobrança", () => {
  assert.equal(act(body("PURCHASE_APPROVED")).email, "motorista@exemplo.com");
  assert.equal(act(body("PURCHASE_APPROVED")).expiresAt, paid + 34 * DAY);
  assert.equal(act(body("PURCHASE_APPROVED", {}, "Plano Anual")).expiresAt, paid + 368 * DAY);
  assert.equal(act(body("PURCHASE_APPROVED", { date_next_charge: paid + 30 * DAY })).expiresAt, paid + 33 * DAY);
});

test("ignora outro produto, cancelamento e plano desconhecido", () => {
  assert.equal(parseHotmartEvent(body("PURCHASE_APPROVED"), "999").type, "ignore");
  assert.equal(act(body("SUBSCRIPTION_CANCELLATION")).type, "ignore");
  assert.equal(act(body("PURCHASE_APPROVED", {}, "Outro")).type, "ignore");
});

test("repetição não soma e estorno não volta", () => {
  const approved = act(body("PURCHASE_APPROVED"));
  let t = applyHotmartAction({}, approved);
  t = applyHotmartAction(t, approved);
  assert.equal(hotmartAccessUntil(t), paid + 34 * DAY);
  t = applyHotmartAction(t, act(body("PURCHASE_REFUNDED")));
  t = applyHotmartAction(t, approved);
  assert.equal(hotmartAccessUntil(t), 0);
});

test("estorno de uma renovação mantém as outras compras", () => {
  let t = applyHotmartAction({}, act(body("PURCHASE_APPROVED")));
  t = applyHotmartAction(t, act(body("PURCHASE_APPROVED", { approved_date: paid + 30 * DAY }, "Mensal", "HP2")));
  t = applyHotmartAction(t, act(body("PURCHASE_CHARGEBACK", {}, "Mensal", "HP2")));
  assert.equal(hotmartAccessUntil(t), paid + 34 * DAY);
});
