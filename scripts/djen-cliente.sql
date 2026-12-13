CREATE TABLE IF NOT EXISTS public.painel_djen_estado (
 processo_id bigint PRIMARY KEY REFERENCES public.processos(id) ON DELETE CASCADE,
 sucesso timestamptz, tentativa timestamptz, falhou boolean,
 manual timestamptz
);
ALTER TABLE public.painel_djen_estado ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_djen_estado FROM PUBLIC, anon, authenticated, painel_usuario, painel_cliente;
