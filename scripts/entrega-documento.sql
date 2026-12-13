-- Os pedidos já têm RLS e acesso direto revogado. O arquivo fica na mesma linha.
ALTER TABLE public.painel_pedidos
 ADD COLUMN IF NOT EXISTS arquivo_nome text,
 ADD COLUMN IF NOT EXISTS arquivo bytea CHECK(octet_length(arquivo) BETWEEN 1 AND 3145728);
ALTER TABLE IF EXISTS stripe_live.painel_pedidos
 ADD COLUMN IF NOT EXISTS arquivo_nome text,
 ADD COLUMN IF NOT EXISTS arquivo bytea CHECK(octet_length(arquivo) BETWEEN 1 AND 3145728);
