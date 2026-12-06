# LucroNoVolante na Hotmart

## 1. Onde o app roda
O LucroNoVolante roda no **Cloud Run** (publicado pelo AI Studio), não na VPS. O deploy do GitHub para a VPS não afeta o site. As variáveis abaixo devem ser configuradas no AI Studio (Secrets/variáveis de ambiente) ou no serviço do Cloud Run, e depois é preciso republicar.

**Antes de aplicar o patch:** o app no ar é de 23/11 e o último envio ao GitHub é de 14/11. Confirme no AI Studio que o código é o mesmo do repositório (ou sincronize com o GitHub) para não sobrescrever mudanças recentes.

## 2. Produto na Hotmart
1. Produtos > Cadastrar produto > Assinatura, com entrega em plataforma externa.
2. Crie dois planos, com as palavras **Mensal** e **Anual** no nome.
3. Anual: R$ 97,00 (preço atual do app). Mensal: valor a definir.
4. Prazo de garantia: no mínimo 7 dias.
5. Confirme com o suporte que o app é aceito no formato escolhido.

### Texto sugerido
**Nome:** LucroNoVolante: controle financeiro para motoristas de app

**Descrição:** Saiba quanto realmente sobra do seu dia ao volante. Registre ganhos e despesas, acompanhe sua meta, controle a manutenção do carro e veja relatórios simples, direto no celular.

**Para quem é:** motoristas de aplicativo e particulares que querem decidir com números.

**Acesso:** entre em https://lucronovolante.app.br com o mesmo e-mail usado na compra.

## 3. Webhook
- Ferramentas > Webhook, versão 2.0.0.
- URL: `https://lucronovolante.app.br/api/hotmart/webhook`
- Eventos: compra aprovada, compra completa, reembolso e chargeback.
- Copie o **hottok** e o **ID do produto**.

## 4. Variáveis de ambiente (Cloud Run / AI Studio)
`HOTMART_HOTTOK`, `HOTMART_PRODUCT_ID`, `HOTMART_CHECKOUT_MENSAL`, `HOTMART_CHECKOUT_ANUAL` (links completos, com https). `MERCADOPAGO_ACCESS_TOKEN` já está configurado lá e deve continuar.

Publique também o `firestore.rules`: `firebase deploy --only firestore:rules`.

## 5. Testes
- [ ] Teste de webhook da Hotmart responde 200 (token errado responde 401).
- [ ] Confira no payload de teste: `data.product.id`, `data.buyer.email`, `data.purchase.transaction`, `data.purchase.date_next_charge` e `data.subscription.plan.name`.
- [ ] Compra real com conta vencida libera o acesso ("Já paguei, atualizar acesso").
- [ ] Reembolso bloqueia.
- [ ] Pagamento pelo Mercado Pago continua liberando.

## Como funciona
- A compra é ligada ao usuário pelo e-mail.
- Cada cobrança vale até a próxima, com 3 dias de folga.
- Cancelamento não bloqueia na hora: o acesso termina no fim do período pago.

## Limite conhecido
O fim do teste grátis é conferido só no aplicativo (como já era antes). As regras do Firestore não bloqueiam os dados de quem está vencido.
