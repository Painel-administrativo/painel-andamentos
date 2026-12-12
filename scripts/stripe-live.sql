BEGIN;
CREATE SCHEMA stripe_live;
REVOKE ALL ON SCHEMA stripe_live FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
CREATE TABLE stripe_live.painel_planos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 sessao text UNIQUE, assinatura text UNIQUE, estado text NOT NULL DEFAULT 'pendente',
 proxima timestamptz, encerrada boolean NOT NULL DEFAULT false, criado timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX plano_unico ON stripe_live.painel_planos(cliente_id) WHERE NOT encerrada;
CREATE TABLE stripe_live.painel_servicos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text UNIQUE NOT NULL,
 valor integer CHECK(valor BETWEEN 100 AND 99999999)
);
INSERT INTO stripe_live.painel_servicos(nome) SELECT nome FROM public.painel_servicos;
CREATE TABLE stripe_live.painel_pedidos(
 id uuid PRIMARY KEY, cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 processo_id bigint NOT NULL REFERENCES public.processos(id), servico uuid NOT NULL REFERENCES stripe_live.painel_servicos(id),
 valor integer NOT NULL CHECK(valor>0), pagamento text UNIQUE, estado text NOT NULL DEFAULT 'pendente',
 criado timestamptz NOT NULL DEFAULT now(), instrucoes text, resposta text, entregue timestamptz
);
CREATE UNIQUE INDEX pedido_aberto ON stripe_live.painel_pedidos(cliente_id,processo_id,servico) WHERE entregue IS NULL AND estado<>'cancelado';
ALTER TABLE stripe_live.painel_planos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stripe_live.painel_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stripe_live.painel_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stripe_live.painel_planos,stripe_live.painel_servicos,stripe_live.painel_pedidos FROM PUBLIC,anon,authenticated,painel_usuario,painel_cliente;
COMMIT;
