-- Histórico do piloto por processo. Para o plano mensal use plano-mensal.sql.
BEGIN;
CREATE TABLE public.painel_stripe (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 processo_id bigint NOT NULL,
 criado timestamptz NOT NULL DEFAULT now(),
 sessao text UNIQUE, assinatura text UNIQUE,
 estado text NOT NULL DEFAULT 'pendente', proxima timestamptz,
 encerrada boolean NOT NULL DEFAULT false
);
ALTER TABLE public.painel_stripe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_stripe FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
CREATE UNIQUE INDEX stripe_aberta ON public.painel_stripe(cliente_id,processo_id) WHERE NOT encerrada;
-- Preserve histórico. Bloqueie desvinculação durante checkout ou assinatura.
CREATE FUNCTION public.stripe_proteger_vinculo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT FROM public.painel_stripe WHERE cliente_id=OLD.cliente_id AND processo_id=OLD.processo_id AND NOT encerrada)
 THEN RAISE EXCEPTION 'Encerre a assinatura antes de desvincular' USING ERRCODE='P3001'; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER stripe_vinculo BEFORE DELETE ON public.painel_portal_processos
 FOR EACH ROW EXECUTE FUNCTION public.stripe_proteger_vinculo();
COMMIT;
