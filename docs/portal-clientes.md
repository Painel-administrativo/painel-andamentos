> Atualização do plano mensal — a carteira própria e os serviços pagos estão descritos em [Plano mensal](stripe.md). O fluxo abaixo continua disponível para os vínculos compartilhados.

# Portal de acompanhamento e consultoria

O administrador mantém os cadastros de processos e contatos e prepara a curadoria. O cliente possui uma área de acompanhamento, sem poderes de cadastrar, alterar ou excluir processos ou contatos e sem acesso às anotações internas.

## Fluxo da consultoria

1. O cliente cria uma conta individual pelo Google ou por e-mail e senha após confirmar o endereço. O pré-cadastro em **Usuários** é opcional. Para compartilhar processos, abra **Processos e atualizações**.
2. Busque processos na carteira, selecione os desejados e use **Vincular selecionados**. O botão de seleção dos resultados facilita vincular um apelido de escritório inteiro. O vínculo não transfere nem duplica o cadastro.
3. Escreva uma atualização ou use **Preparar prévia** em uma publicação com curadoria salva. A prévia reaproveita o teor, as datas, o prazo e a anotação atual; é necessário revisar o texto e o destinatário antes de **Publicar no portal do cliente**. O que já estava publicado permanece como uma cópia preservada, independentemente de futuras alterações nas anotações internas. A mesma atualização ativa não é duplicada no mesmo dia; uma atualização retirada pode ser publicada novamente.
4. Use **Copiar link de acesso** para enviar o endereço ao cliente. O login Google ou por senha identifica a área privada, sem token público de acesso aos processos.

Os cadastros existentes e seus contatos permanecem com o administrador. Não existe vinculação automática por apelido, transferência automática de dados ou publicação automática de rascunhos. A rotina diária do DJEN continua alimentando a carteira de trabalho; disponibilizar a consulta revisada no portal é uma ação expressa da consultoria. Publicar no portal não envia e-mail/WhatsApp e não marca uma publicação como entregue ou lida.

## Solicitações

O cliente preenche número CNJ, identificação da parte de interesse e observações. Isso cria apenas um pedido pendente, com identificação do cliente determinada no servidor. O administrador pode aprovar, reaproveitando o cadastro existente ou criando um processo na própria carteira, ou recusar e responder ao pedido. A carteira só muda após aprovação. Tribunais fora do suporte atual exigem habilitação antes de criar novos cadastros.

Os processos vinculados, as atualizações explicitamente publicadas e as próprias solicitações são os únicos dados da área do cliente. As listas de atualizações e solicitações têm paginação. A retirada de acesso a um processo oculta também as suas atualizações para aquele cliente, sem excluir o cadastro da consultoria. A retirada de uma publicação preserva seu registro para administração e a oculta da área do cliente.

## Permissões e publicação

Aplicar `scripts/portal-clientes.sql` antes de publicar o código. O novo papel `painel_cliente` não herda as permissões CRUD da carteira; possui apenas leitura dos campos de identificação de processos vinculados e das atualizações publicadas, além de inserção de solicitações próprias pendentes. As políticas RLS comparam explicitamente a identidade validada da sessão à identidade do cliente, incluindo o estado ativo da conta. A API usa uma lista de operações permitidas para clientes e recusa os antigos endpoints de trabalho.

Login, administração de acessos, assinatura de callbacks e automação autenticada são preservados. Não há cobrança ou assinatura implementada nesta mudança. As migrações são aditivas e não movem os cadastros atuais.

## Cadastro por e-mail

Antes de publicar, habilite o provedor de e-mail, a criação de contas e a confirmação obrigatória no Supabase Auth. Confira o SMTP para destinatários externos e permita o retorno HTTPS de AUTH_ORIGIN seguido de /api/auth/confirmar-email, além do retorno do Google. O modelo de confirmação deve usar o link de confirmação do Supabase. Teste com uma caixa postal externa antes de abrir o serviço ao público.

A senha precisa ter entre 10 e 256 caracteres. O usuário confirma o endereço no link recebido e entra com a senha. O retorno do link por si só não cria sessão. O primeiro login validado cria a carteira sem iniciar cobrança. Cadastros existentes e bloqueios são preservados. A rota de cadastro administrativo permanece desativada.

## Importação da carteira própria

Em Carteira, selecione Importar em lote e confira a prévia. Use a primeira aba de XLSX ou XLS ou um CSV com as colunas CNJ e Apelido. Formate a coluna CNJ como texto antes de preencher. Para TXT e DOCX, prefira um CNJ por linha. O formato de texto também aceita CNJ seguido de ponto e vírgula e apelido. Documentos digitalizados sem texto não são reconhecidos. Até 5 MB, 5.000 linhas e 100 colunas por arquivo.

A prévia identifica duplicatas, números inválidos e tribunais não atendidos. Só números e apelidos confirmados são enviados. Uma carteira comporta até 500 processos próprios, inclusive pausados. Vínculos da consultoria ficam fora da contagem. Se faltarem vagas, ajuste a seleção. O servidor rejeita o lote inteiro em caso de excesso e preserva os apelidos já cadastrados. O limite não se aplica ao administrador.
