# Assinaturas por processo em sandbox

Use um ambiente de homologação com banco separado. A interface permanece oculta sem configuração. O servidor rejeita chaves de produção.

1. Aplique scripts/stripe.sql após scripts/portal-clientes.sql, com o usuário do banco usado por systemPool (postgres).
2. Na Stripe de teste, crie um destino HTTPS público para /api/stripe/webhook com eventos customer.subscription.created, customer.subscription.updated, customer.subscription.deleted e checkout.session.expired. Não use uma prévia protegida por login para o webhook.
3. Na Vercel configure STRIPE_SECRET_KEY (sk_test_…), STRIPE_WEBHOOK_SECRET (whsec_… desse destino) e STRIPE_ORIGIN (mesma origem HTTPS do login, sem barra final). Faça novo deploy. Nunca coloque chaves no GitHub ou no navegador.
4. Com cliente fictício e processo vinculado, assine com cartão de teste 4242 4242 4242 4242, validade futura e CVC fictício. Confira a entrega do evento e o período gratuito. Em Usuários → Processos e atualizações, confira o ciclo e as faturas. Cancele e teste a desvinculação.
5. Execute node --import tsx script/test-stripe.ts para validar parâmetros e assinatura localmente.

Cada adesão cria um Checkout independente, com cartão próprio e 30 dias gratuitos inclusive em nova adesão após cancelamento. O valor de teste é R$ 3 por ciclo de 30 dias. A Stripe administra as renovações. A consulta das 12 últimas faturas está disponível enquanto a adesão estiver aberta. Desativar o login não cancela assinaturas. Cancele antes de remover o vínculo. Caso o checkout fique pendente, confira as entregas no painel Stripe e reenvie eventos com falha. A entrega do webhook atualiza o estado, não o redirecionamento de retorno.

Antes de produção, decidir preço, regras de reativação e de inadimplência e se haverá cartão compartilhado entre processos. Esta versão não habilita dinheiro real.
