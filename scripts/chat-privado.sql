CREATE TABLE IF NOT EXISTS public.painel_chat (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id) ON DELETE RESTRICT,
 administrador boolean NOT NULL,
 envio uuid NOT NULL,
 texto text NOT NULL DEFAULT '' CHECK(length(texto)<=5000),
 nome text, tipo text, arquivo bytea,
 criado timestamptz NOT NULL DEFAULT now(), lido timestamptz,
 UNIQUE(cliente_id,administrador,envio),
 CHECK (texto<>'' OR arquivo IS NOT NULL),
 CHECK ((arquivo IS NULL AND nome IS NULL AND tipo IS NULL) OR
  (arquivo IS NOT NULL AND nome IS NOT NULL AND tipo IS NOT NULL AND octet_length(arquivo) BETWEEN 1 AND 3145728))
);
CREATE INDEX IF NOT EXISTS painel_chat_conversa ON public.painel_chat(cliente_id,id DESC);
CREATE INDEX IF NOT EXISTS painel_chat_pendentes ON public.painel_chat(administrador,cliente_id) WHERE lido IS NULL;
ALTER TABLE public.painel_chat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_chat FROM PUBLIC,anon,authenticated,painel_cliente,painel_usuario;
