-- Após servicos-condicoes.sql, inclusive ao habilitar o ambiente real.
ALTER TABLE public.painel_servicos ADD COLUMN IF NOT EXISTS removido_em timestamptz;
ALTER TABLE IF EXISTS stripe_live.painel_servicos ADD COLUMN IF NOT EXISTS removido_em timestamptz;
