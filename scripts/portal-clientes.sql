-- Client portal: the consultant retains ownership; clients only read explicit publications.
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='painel_cliente') THEN CREATE ROLE painel_cliente NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; END $$;
GRANT painel_cliente TO postgres;
GRANT USAGE ON SCHEMA public TO painel_cliente;
CREATE TABLE public.painel_portal_processos(
 cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id) ON DELETE RESTRICT,
 processo_id bigint NOT NULL REFERENCES public.processos(id) ON DELETE CASCADE,
 criado_em timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(cliente_id,processo_id)
);
CREATE INDEX painel_portal_processos_processo ON public.painel_portal_processos(processo_id);
CREATE TABLE public.painel_portal_atualizacoes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 processo_id bigint NOT NULL REFERENCES public.processos(id) ON DELETE RESTRICT,
 publicacao_id bigint REFERENCES public.publicacoes(id) ON DELETE SET NULL,
 titulo text NOT NULL CHECK(length(titulo) BETWEEN 3 AND 200),texto text NOT NULL CHECK(length(texto) BETWEEN 10 AND 30000),
 hash text NOT NULL,autor_uid uuid NOT NULL REFERENCES auth.users(id),publicado_em timestamptz NOT NULL DEFAULT now(),retirado_em timestamptz
);
CREATE UNIQUE INDEX painel_portal_atualizacao_ativa ON public.painel_portal_atualizacoes(cliente_id,processo_id,hash) WHERE retirado_em IS NULL;
CREATE INDEX painel_portal_atualizacoes_cliente_data ON public.painel_portal_atualizacoes(cliente_id,publicado_em DESC);
CREATE TABLE public.painel_portal_solicitacoes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),cliente_id uuid NOT NULL REFERENCES public.painel_usuarios(id),
 numero text NOT NULL CHECK(numero ~ '^[0-9]{20}$'),identificacao text NOT NULL DEFAULT '',observacao text NOT NULL DEFAULT '',
 estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN('pendente','aprovada','recusada')),
 decisao text,processo_id bigint REFERENCES public.processos(id) ON DELETE SET NULL,criado_em timestamptz NOT NULL DEFAULT now(),revisado_em timestamptz
);
CREATE UNIQUE INDEX painel_portal_pedido_pendente ON public.painel_portal_solicitacoes(cliente_id,numero) WHERE estado='pendente';
CREATE INDEX painel_portal_solicitacoes_cliente ON public.painel_portal_solicitacoes(cliente_id,criado_em DESC);
ALTER TABLE public.painel_portal_processos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.painel_portal_atualizacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.painel_portal_solicitacoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_portal_processos,public.painel_portal_atualizacoes,public.painel_portal_solicitacoes FROM PUBLIC,anon,authenticated;
GRANT SELECT(id,user_id,ativo) ON public.painel_usuarios TO painel_cliente;
GRANT SELECT(id,user_id,papel,nome,email,ativo) ON public.painel_usuarios TO painel_usuario;
CREATE POLICY painel_portal_identidade ON public.painel_usuarios FOR SELECT TO painel_cliente,painel_usuario USING((SELECT current_setting('app.is_admin',true))='true' OR (user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND ativo));
GRANT SELECT(id,numero,tribunal,apelido) ON public.processos TO painel_cliente;
GRANT SELECT ON public.painel_portal_processos,public.painel_portal_atualizacoes,public.painel_portal_solicitacoes TO painel_cliente;
GRANT INSERT ON public.painel_portal_solicitacoes TO painel_cliente;
GRANT SELECT,INSERT,DELETE ON public.painel_portal_processos TO painel_usuario;
GRANT SELECT,INSERT,UPDATE ON public.painel_portal_atualizacoes TO painel_usuario;
GRANT SELECT,UPDATE ON public.painel_portal_solicitacoes TO painel_usuario;
CREATE POLICY painel_portal_vinculos_cliente ON public.painel_portal_processos FOR SELECT TO painel_cliente USING(EXISTS(SELECT 1 FROM public.painel_usuarios u WHERE u.id=painel_portal_processos.cliente_id AND u.user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND u.ativo));
CREATE POLICY painel_portal_vinculos_admin ON public.painel_portal_processos FOR SELECT TO painel_usuario USING((SELECT current_setting('app.is_admin',true))='true');
CREATE POLICY painel_portal_vincular ON public.painel_portal_processos FOR INSERT TO painel_usuario WITH CHECK((SELECT current_setting('app.is_admin',true))='true' AND EXISTS(SELECT 1 FROM public.processos p WHERE p.id=processo_id AND p.owner_uid=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid) AND EXISTS(SELECT 1 FROM public.painel_usuarios u WHERE u.id=cliente_id AND u.papel='usuario'));
CREATE POLICY painel_portal_desvincular ON public.painel_portal_processos FOR DELETE TO painel_usuario USING((SELECT current_setting('app.is_admin',true))='true');
CREATE POLICY painel_portal_casos_leitura ON public.processos FOR SELECT TO painel_cliente USING(EXISTS(SELECT 1 FROM public.painel_portal_processos v JOIN public.painel_usuarios u ON u.id=v.cliente_id WHERE v.processo_id=processos.id AND u.user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND u.ativo));
CREATE POLICY painel_portal_atualizacoes_cliente ON public.painel_portal_atualizacoes FOR SELECT TO painel_cliente USING(retirado_em IS NULL AND EXISTS(SELECT 1 FROM public.painel_portal_processos v JOIN public.painel_usuarios u ON u.id=v.cliente_id WHERE v.cliente_id=painel_portal_atualizacoes.cliente_id AND v.processo_id=painel_portal_atualizacoes.processo_id AND u.user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND u.ativo));
CREATE POLICY painel_portal_atualizacoes_admin_leitura ON public.painel_portal_atualizacoes FOR SELECT TO painel_usuario USING((SELECT current_setting('app.is_admin',true))='true');
CREATE POLICY painel_portal_atualizacoes_admin_inserir ON public.painel_portal_atualizacoes FOR INSERT TO painel_usuario WITH CHECK((SELECT current_setting('app.is_admin',true))='true' AND autor_uid=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND EXISTS(SELECT 1 FROM public.painel_portal_processos v WHERE v.cliente_id=painel_portal_atualizacoes.cliente_id AND v.processo_id=painel_portal_atualizacoes.processo_id));
CREATE POLICY painel_portal_atualizacoes_admin_atualizar ON public.painel_portal_atualizacoes FOR UPDATE TO painel_usuario USING((SELECT current_setting('app.is_admin',true))='true') WITH CHECK((SELECT current_setting('app.is_admin',true))='true');
CREATE POLICY painel_portal_pedidos_cliente_leitura ON public.painel_portal_solicitacoes FOR SELECT TO painel_cliente USING(EXISTS(SELECT 1 FROM public.painel_usuarios u WHERE u.id=painel_portal_solicitacoes.cliente_id AND u.user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND u.ativo));
CREATE POLICY painel_portal_pedidos_cliente_inserir ON public.painel_portal_solicitacoes FOR INSERT TO painel_cliente WITH CHECK(estado='pendente' AND decisao IS NULL AND processo_id IS NULL AND revisado_em IS NULL AND EXISTS(SELECT 1 FROM public.painel_usuarios u WHERE u.id=painel_portal_solicitacoes.cliente_id AND u.user_id=NULLIF((SELECT current_setting('app.user_id',true)),'')::uuid AND u.ativo));
CREATE POLICY painel_portal_pedidos_admin ON public.painel_portal_solicitacoes FOR ALL TO painel_usuario USING((SELECT current_setting('app.is_admin',true))='true') WITH CHECK((SELECT current_setting('app.is_admin',true))='true');
