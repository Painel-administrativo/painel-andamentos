ALTER TABLE public.painel_perfis
  ADD COLUMN whatsapp varchar(15) CHECK (whatsapp ~ '^[1-9][0-9]{7,14}$');
