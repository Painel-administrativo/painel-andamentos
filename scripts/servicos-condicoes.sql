-- Aplicar após plano-mensal.sql e novamente após stripe-live.sql.
DO $$
DECLARE ambiente text;
BEGIN
 FOREACH ambiente IN ARRAY ARRAY['public','stripe_live'] LOOP
  IF to_regclass(ambiente||'.painel_servicos') IS NOT NULL THEN
   EXECUTE format('ALTER TABLE %I.painel_servicos
    ADD COLUMN IF NOT EXISTS observacao text NOT NULL DEFAULT '''' CHECK(length(observacao)<=1500)',ambiente);
   EXECUTE format('ALTER TABLE %I.painel_pedidos ADD COLUMN IF NOT EXISTS observacao text NOT NULL DEFAULT ''''',ambiente);
  END IF;
 END LOOP;
END $$;
