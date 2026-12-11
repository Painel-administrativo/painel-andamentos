# Atualização de andamentos e relatório semanal

Em Relatórios por escritório, selecione o escritório e o período e use **Preparar relatório a partir do último salvo**. O sistema abre o rascunho existente ou cria uma nova versão copiando integralmente o último relatório conferido. A cópia preserva a ordem e as observações; as datas e os andamentos antigos devem ser revisados pelo usuário.

O texto reaproveitado pode ser editado e salvo imediatamente, mesmo durante a coleta. Use **Continuar consultas** para buscar os andamentos. As atualizações da fonte aparecem em uma área de apoio recolhida, abaixo da edição. A confirmação continua exigindo coleta concluída e revisão expressa; o relatório conferido original permanece imutável.

A atualização de andamentos consulta os processos sequencialmente em lotes de até três, com intervalos entre pedidos e lotes. Relatórios consultam um processo por lote. HTTP 429, falha de conexão e indisponibilidade temporária pausam a sequência, em vez de varrer o restante da carteira como erro. O processo bloqueado permanece no ponto de retomada. O navegador respeita a espera mínima de 60 segundos ou o Retry-After informado pela fonte. Um bloqueio local de instância também reduz novas chamadas ao mesmo servidor enquanto a fonte está indisponível; não é um limitador distribuído entre todas as instâncias.

Uma pausa não certifica ausência de novos andamentos. Os dados anteriormente gravados são preservados; a disponibilidade e a atualização da base DataJud continuam dependendo do CNJ.

Se a fonte continuar indisponível, o responsável pode finalizar a versão com consultas pendentes mediante reconhecimento explícito. Essas consultas passam a inconclusivas, sem alterar as referências anteriores, e o texto final recebe aviso de cobertura incompleta. Nenhuma pendência é tratada como consulta bem-sucedida.
