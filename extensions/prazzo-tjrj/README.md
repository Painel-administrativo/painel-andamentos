# Piloto de download de autos do TJRJ

O cadastro individual feito pelo formulário do PRAZZO, com sucesso, envia o
número CNJ à extensão. A extensão abre uma nova aba, usa o Portal de Serviços
com a sessão já iniciada no Chrome e confere o número antes de abrir o
visualizador e de pedir o PDF integral. O Chrome aplica suas preferências de
download. O piloto não guarda credenciais nem manipula o segundo fator.

**Abrir no portal** pesquisa o número e deixa os detalhes do processo abertos.
**Baixar autos** segue até o PDF integral.

## Teste local

1. No Chrome de teste, abra a página de extensões, habilite o modo do
   desenvolvedor e carregue a pasta `extensions/prazzo-tjrj` sem compactação.
2. Acesse o Portal de Serviços nesse perfil do Chrome e autentique-se normalmente.
3. Execute esta versão do PRAZZO em `http://localhost:5000` (ambiente de teste).
4. Cadastre individualmente um número de teste autorizado do TJRJ. Confira o
   número exibido no visualizador e abra o PDF baixado para confirmar o conteúdo.

Os rótulos dos controles seguem o Portal e o manual do TJRJ. Valide no Portal
autenticado se o formulário, a abertura do visualizador e a caixa de download
expõem esses mesmos rótulos e se a nova janela está associada à aba de origem.
Se a operação parar em algum ponto, a aba permanece disponível para conclusão
manual. O piloto cobre o formulário individual, sem importação em lote.
