# Plano mensal e pedidos de serviço em teste

A assinatura de R$ 49,99 por mês cobre a carteira inteira do usuário. O primeiro cadastro tem 30 dias gratuitos. A recontratação é imediata. A cobrança de um serviço avulso depende de confirmação do cliente para aquele pedido, mesmo durante o período de teste. O emissor pode pedir autenticação adicional. A integração aceita apenas credenciais de teste.

## Configuração

1. Use banco de homologação com as migrações de isolamento, unicidade por proprietário e portal de clientes aplicadas. Confira se o administrador tem o user_id correto. Para a nova instalação use scripts/plano-mensal.sql. O antigo scripts/stripe.sql é exclusivo do piloto por processo. Se o piloto foi usado, encerre antes suas sessões e assinaturas de teste. A migração recusa adesões antigas abertas e preserva o histórico.
2. Aplique scripts/plano-mensal.sql com o usuário do systemPool e publique o código em homologação. Em Usuários, defina os preços de curadoria, petição, GRERJ e cálculo trabalhista. É possível cadastrar novos serviços pelo nome. Suspender retira o preço para novos pedidos. GRERJ corresponde ao serviço oferecido pelo escritório. O painel não recolhe custas judiciais.
3. Na Stripe de teste, crie um destino público HTTPS para /api/stripe/webhook com eventos customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, checkout.session.expired, payment_intent.succeeded e payment_intent.canceled.
4. Configure na Vercel STRIPE_SECRET_KEY (sk_test_…), STRIPE_PUBLIC_KEY (pk_test_…), STRIPE_WEBHOOK_SECRET (whsec_… do destino) e STRIPE_ORIGIN (mesma origem HTTPS de AUTH_ORIGIN, sem barra final). Faça novo deploy. Nunca grave credenciais no GitHub.
5. Autorize duas contas fictícias. Assine com cartão de teste 4242 4242 4242 4242, validade futura e CVC fictício. Confira o webhook, o cadastro do mesmo CNJ nas duas contas e a independência entre os apelidos, pausas e pedidos. Confirme um serviço. Em Usuários, abra a fila de pedidos pagos e entregue o texto ao solicitante. Verifique o recebimento em uma única conta. Simule também autenticação adicional, recusa e cancelamento.
6. Execute npm run check, node --import tsx script/test-stripe.ts, node --import tsx script/test-plano.mjs e node --import tsx script/test-djen-response.ts.

## Operação

O cadastro direto não exige aprovação. O fluxo anterior de vínculos compartilhados permanece separado. A automação diária usa a visão painel_djen_ativos para incluir a carteira do administrador e processos não pausados de clientes ativos com plano ativo ou em teste. O processamento usa o último ID do lote. O agendamento, a janela de três dias, o limite de execução do GitHub Actions e a disponibilidade do DJEN continuam condicionando a cobertura. Monitore falhas e quantidade processada. Não há recuperação automática de todo o intervalo anterior a uma retomada.

Bloquear o login não cancela o contrato. Cancelar a assinatura encerra de imediato o monitoramento da carteira própria e preserva o histórico. A fila contém somente pedidos com pagamento confirmado. A entrega pelo painel é textual. Se o webhook falhar, confira a entrega no painel da Stripe e reenvie o evento. O cartão fica na Stripe. Instruções, CNJ e apelido ficam no aplicativo.
