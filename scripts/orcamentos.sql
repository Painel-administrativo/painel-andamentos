DO $$
DECLARE ambiente text;
BEGIN
 FOREACH ambiente IN ARRAY ARRAY['public','stripe_live'] LOOP
  EXECUTE format('ALTER TABLE %I.painel_servicos ADD COLUMN negociar boolean NOT NULL DEFAULT false CHECK (NOT negociar OR valor IS NULL)',ambiente);
  EXECUTE format($q$UPDATE %I.painel_servicos SET negociar=true WHERE removido_em IS NULL AND valor IS NULL AND lower(trim(nome)) IN ('curadoria por processo','cálculo trabalhista','grerj')$q$,ambiente);
  EXECUTE format($q$CREATE TABLE %1$I.painel_orcamentos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
    processo_id bigint NOT NULL REFERENCES public.processos(id),
    servico uuid NOT NULL REFERENCES %1$I.painel_servicos(id),
    solicitacao bigint NOT NULL UNIQUE REFERENCES public.painel_chat(id),
    proposta bigint UNIQUE REFERENCES public.painel_chat(id),
    valor integer CHECK(valor BETWEEN 100 AND 99999999),
    descricao text, prazo text,
    pedido uuid UNIQUE REFERENCES %1$I.painel_pedidos(id),
    aceito_em timestamptz,
    CHECK ((pedido IS NULL)=(aceito_em IS NULL))
  )$q$,ambiente);
  EXECUTE format('CREATE UNIQUE INDEX orcamento_aberto ON %I.painel_orcamentos(cliente_id,processo_id,servico) WHERE pedido IS NULL',ambiente);
  EXECUTE format('ALTER TABLE %I.painel_orcamentos ENABLE ROW LEVEL SECURITY',ambiente);
  EXECUTE format('REVOKE ALL ON %I.painel_orcamentos FROM PUBLIC,anon,authenticated,painel_cliente,painel_usuario',ambiente);
 END LOOP;
END $$;
