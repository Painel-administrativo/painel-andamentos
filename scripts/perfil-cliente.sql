CREATE TABLE public.painel_perfis (
 cliente_id uuid PRIMARY KEY REFERENCES public.painel_usuarios(id) ON DELETE CASCADE,
 nascimento date,
 oab varchar(32),
 cpf varchar(11) CHECK (cpf ~ '^[0-9]{11}$'),
 revisao integer NOT NULL DEFAULT 1
);
ALTER TABLE public.painel_perfis ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_perfis FROM PUBLIC,anon,authenticated,painel_cliente,painel_usuario;
