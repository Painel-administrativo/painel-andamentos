-- O resultado atual já está em snapshots. Guardamos os 14 anteriores na mesma linha,
-- com as mesmas políticas de acesso e o mesmo ciclo de vida do processo.
ALTER TABLE public.snapshots
  ADD COLUMN IF NOT EXISTS consultas_anteriores jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ultimo_sucesso_em timestamptz;
