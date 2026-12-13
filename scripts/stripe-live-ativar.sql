BEGIN;
-- A rotina de sistema usa a visão. O painel manual continua sob RLS.
CREATE OR REPLACE VIEW public.painel_djen_ativos WITH (security_invoker=true) AS
 SELECT p.id,p.numero,p.apelido FROM public.processos p
 JOIN public.painel_usuarios u ON u.user_id=p.owner_uid
 WHERE NOT p.djen_pausado AND u.ativo AND (u.papel='admin' OR EXISTS(
 SELECT 1 FROM stripe_live.painel_planos a WHERE a.cliente_id=u.id AND NOT a.encerrada AND a.assinatura IS NOT NULL AND a.proxima>now() AND a.estado IN ('active','trialing')));
REVOKE ALL ON public.painel_djen_ativos FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
CREATE VIEW stripe_live.ativado WITH (security_invoker=true) AS SELECT true AS ativo;
COMMIT;
