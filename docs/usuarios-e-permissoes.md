# Clientes, administração e permissões

O modelo atual é de consultoria, descrito em `portal-clientes.md`. O administrador original mantém a carteira de processos, os contatos e a curadoria. Os demais logins possuem um portal de acompanhamento e solicitações, sem área de trabalho para cadastrar ou editar processos.

Na aba **Usuários**, a administração autoriza nome e e-mail. O cliente entra com Google usando o e-mail autorizado. A identidade confirmada é vinculada à autorização. Nenhum convite é enviado automaticamente. Não há cadastro público, pagamento ou assinatura nesta etapa.

Em **Processos e atualizações**, o administrador escolhe os processos que cada cliente pode acompanhar e publica cópias revisadas de suas atualizações. Os antigos assinantes/advogados identificados nos apelidos não são convertidos automaticamente em logins nem recebem acesso por correspondência de nome. Os cadastros existentes continuam na conta administradora.

O bloqueio é verificado a cada requisição e nas regras de leitura do portal. Ele preserva os dados. A conta administradora única não pode ser bloqueada pela interface. O acesso de teste não tem exceção no código; a antiga identidade do Supabase não foi apagada de forma destrutiva.

Requisições autenticadas usam uma transação com SET LOCAL e identidade validada da sessão. O papel `painel_usuario` continua reservado à área de trabalho administrativa; `painel_cliente` é o papel restrito do portal. Nenhum deles possui BYPASSRLS. O servidor limpa o contexto antes de devolver a conexão ao pool. A API também limita expressamente as operações dos clientes. O cache no navegador é separado por identidade e limpo nas trocas de conta.

O calendário oficial, a automação diária e as credenciais de envio ficam sob controle administrativo. O envio integrado Twilio continua reservado ao administrador. Publicar no portal não envia mensagens externas nem certifica leitura.

## Migrações na ordem

1. `scripts/usuarios-isolamento.sql`: preserva os dados legados, identifica a conta administradora e cria a administração de acessos.
2. `scripts/usuarios-politicas.sql`: melhora a avaliação das políticas e separa a escrita do calendário.
3. Após publicar o servidor compatível, `scripts/usuarios-unicidade.sql`: remove índices globais já substituídos por índices por conta.
4. `scripts/portal-clientes.sql`: acrescenta vínculos de acompanhamento, publicações revisadas, solicitações e o papel somente leitura do cliente; publicar em seguida o código do portal.

As tabelas antigas sem RLS foram fechadas ao acesso anônimo. Os testes de produção com alterações temporárias foram revertidos; os dados do administrador foram conferidos. Consulte os testes de autorização, transações e portal no diretório `script`.
