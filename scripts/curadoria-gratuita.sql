DO $$
DECLARE ambiente text;
BEGIN
 FOREACH ambiente IN ARRAY ARRAY['public','stripe_live'] LOOP
  EXECUTE format($q$CREATE TABLE %I.painel_curadorias_gratis (
    cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
    numero text NOT NULL CHECK (numero ~ '^[0-9]{20}$'),
    vaga smallint NOT NULL CHECK (vaga IN (1,2)),
    mensagem bigint UNIQUE NOT NULL REFERENCES public.painel_chat(id),
    criado timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(cliente_id,numero),
    UNIQUE(cliente_id,vaga)
  )$q$,ambiente);
  EXECUTE format('ALTER TABLE %I.painel_curadorias_gratis ENABLE ROW LEVEL SECURITY',ambiente);
  EXECUTE format('REVOKE ALL ON %I.painel_curadorias_gratis FROM PUBLIC,anon,authenticated,painel_cliente,painel_usuario',ambiente);
 END LOOP;
END $$;
