-- Run only after the compatible server (targetless ON CONFLICT) is deployed.
DROP INDEX public.processos_numero_unique;
ALTER TABLE public.publicacoes DROP CONSTRAINT publicacoes_hash_unique;
ALTER TABLE public.painel_contatos DROP CONSTRAINT painel_contatos_telefone_key;
DROP INDEX public.painel_rel_grupo_nome;
