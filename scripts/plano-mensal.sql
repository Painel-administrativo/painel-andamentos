BEGIN;
-- Compatível com instalações que ainda não aplicaram o piloto por processo.
DO $$ BEGIN
 IF to_regclass('public.painel_stripe') IS NOT NULL THEN
  IF EXISTS(SELECT FROM public.painel_stripe WHERE NOT encerrada) THEN
   RAISE EXCEPTION 'Encerre primeiro as adesões de teste por processo';
  END IF;
 END IF;
 IF to_regclass('public.processos_numero_unique') IS NOT NULL OR to_regclass('public.publicacoes_hash_unique') IS NOT NULL THEN
  RAISE EXCEPTION 'Confira a migração usuarios-unicidade.sql antes de prosseguir';
 END IF;
END $$;
ALTER TABLE public.processos ADD COLUMN djen_pausado boolean NOT NULL DEFAULT false;
CREATE TABLE public.painel_planos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 sessao text UNIQUE, assinatura text UNIQUE, estado text NOT NULL DEFAULT 'pendente',
 proxima timestamptz, encerrada boolean NOT NULL DEFAULT false, criado timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX plano_unico ON public.painel_planos(cliente_id) WHERE NOT encerrada;
CREATE TABLE public.painel_servicos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text UNIQUE NOT NULL,
 valor integer CHECK(valor BETWEEN 100 AND 99999999)
);
INSERT INTO public.painel_servicos(nome) VALUES ('Curadoria por processo'),('Petição'),('GRERJ'),('Cálculo trabalhista');
CREATE TABLE public.painel_pedidos(
 id uuid PRIMARY KEY, cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 processo_id bigint NOT NULL REFERENCES public.processos(id), servico uuid NOT NULL REFERENCES public.painel_servicos(id),
 valor integer NOT NULL CHECK(valor>0), pagamento text UNIQUE, estado text NOT NULL DEFAULT 'pendente',
 criado timestamptz NOT NULL DEFAULT now(), instrucoes text, resposta text, entregue timestamptz
);
CREATE UNIQUE INDEX pedido_aberto ON public.painel_pedidos(cliente_id,processo_id,servico) WHERE entregue IS NULL AND estado<>'cancelado';
ALTER TABLE public.painel_planos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.painel_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.painel_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_planos,public.painel_servicos,public.painel_pedidos FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
-- A rotina de sistema usa a visão. O painel manual continua sob RLS.
CREATE VIEW public.painel_djen_ativos WITH (security_invoker=true) AS
 SELECT p.id,p.numero,p.apelido FROM public.processos p
 JOIN public.painel_usuarios u ON u.user_id=p.owner_uid
 WHERE NOT p.djen_pausado AND u.ativo AND (u.papel='admin' OR EXISTS(
 SELECT 1 FROM public.painel_planos a WHERE a.cliente_id=u.id AND NOT a.encerrada AND a.assinatura IS NOT NULL AND a.proxima>now() AND a.estado IN ('active','trialing')));
REVOKE ALL ON public.painel_djen_ativos FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
COMMIT;
