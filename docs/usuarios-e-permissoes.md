# Usuários e permissões

A conta administradora original mantém todos os processos, contatos, vínculos e relatórios existentes. Assinantes/advogados identificados nos apelidos dos processos não são convertidos automaticamente em usuários de login nem recebem esses processos.

Na aba **Usuários**, a administração informa nome e e-mail exato e escolhe **Autorizar acesso**. O usuário acessa a mesma URL e usa **Entrar com Google** com o e-mail autorizado. Isso vincula a identidade confirmada pelo provedor à autorização. Não há envio automático de e-mail, cadastro público, pagamento ou assinatura nesta etapa.

Cada usuário possui processos, publicações, contatos e relatórios separados. Um mesmo número processual ou telefone pode existir em contas diferentes. O cadastro do administrador não muda ao cadastrar o mesmo processo em outra conta. A administração pode bloquear e liberar o acesso sem excluir os dados; a autorização é consultada em cada requisição, incluindo sessões já abertas. A única conta administradora não pode ser bloqueada pela interface.

O banco atribui os registros antigos à identidade original confirmada de Cesar. Requisições de usuário executam com um papel sem BYPASSRLS, em transação, usando identificador validado da sessão; SET LOCAL é limpo no commit/rollback antes da conexão voltar ao pool. Relações entre processos, contatos e relatórios exigem pais visíveis da mesma conta. IDs conhecidos de outra conta não concedem acesso. Contas Google sem autorização, inclusive a antiga conta de teste, não acessam o painel.

O calendário de atos oficiais é compartilhado e mantido pela administração. Impactos nos processos permanecem privados. O remetente Twilio atual é reservado ao administrador; outros usuários utilizam cópia manual para WhatsApp. Credenciais Twilio não são entregues aos usuários. Sessões continuam limitadas a oito horas.

A coleta diária autenticada por token de automação opera no servidor sobre as carteiras, sem tornar esses dados públicos; callbacks de entrega continuam exigindo assinaturas. O log agregado dessa automação fica na conta administradora. Consultas manuais e seus logs ficam na conta que as executou.

## Publicação

1. Aplicar `scripts/usuarios-isolamento.sql` (aditivo e compatível com a versão anterior) e `scripts/usuarios-politicas.sql` (avaliação única dos parâmetros da sessão e políticas de escrita explícitas do calendário).
2. Publicar o backend e o cliente novos; verificar CI, deploy e acesso protegido.
3. Aplicar `scripts/usuarios-unicidade.sql`, removendo os índices únicos globais já substituídos por índices por conta. O servidor novo usa ON CONFLICT sem alvo para publicações e é compatível com as duas etapas.
4. Verificar em transação com rollback leitura/escrita entre contas, vínculos cruzados negados, uso do mesmo CNJ/telefone em contas distintas e preservação dos totais. Conferir os alertas do banco.

As tabelas legadas que estavam sem RLS passam a privadas; feriados são leitura compartilhada para o backend autenticado. A exceção de acesso fixa de teste foi removida do código. A identidade legada no Supabase Auth não é apagada: sem autorização ativa ela não acessa o aplicativo, e isso evita exclusão destrutiva de identidades ou sessões de outros projetos.
