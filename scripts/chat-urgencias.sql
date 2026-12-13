ALTER TABLE public.painel_chat
  ADD COLUMN urgente boolean NOT NULL DEFAULT false,
  ADD COLUMN confirmado_em timestamptz,
  ADD CONSTRAINT chat_urgencia_cliente CHECK (NOT urgente OR NOT administrador);
CREATE UNIQUE INDEX painel_chat_alerta_aberto
  ON public.painel_chat(cliente_id) WHERE urgente AND confirmado_em IS NULL;
