-- Additive stage: preserves all legacy rows and the existing administrator.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='painel_usuario') THEN CREATE ROLE painel_usuario NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF;
END $$;
GRANT painel_usuario TO postgres;
GRANT USAGE ON SCHEMA public TO painel_usuario;
CREATE TABLE public.painel_usuarios(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
 email text NOT NULL UNIQUE CHECK(email=lower(trim(email))),
 nome text NOT NULL,
 papel text NOT NULL DEFAULT 'usuario' CHECK(papel IN('admin','usuario')),
 ativo boolean NOT NULL DEFAULT false,
 versao integer NOT NULL DEFAULT 0,
 criado_em timestamptz NOT NULL DEFAULT now(),atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX painel_um_admin ON public.painel_usuarios(papel) WHERE papel='admin';
CREATE TABLE public.painel_usuario_auditoria(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ator uuid NOT NULL REFERENCES auth.users(id),email text NOT NULL,acao text NOT NULL CHECK(acao IN('autorizar','liberar','bloquear')),criado_em timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.painel_usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.painel_usuario_auditoria ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.painel_usuarios,public.painel_usuario_auditoria FROM PUBLIC,anon,authenticated,painel_usuario;
DO $$ DECLARE admin_uid uuid; t text; BEGIN
 SELECT id INTO STRICT admin_uid FROM auth.users WHERE lower(email)='cesarfaria.apostilas@gmail.com' AND email_confirmed_at IS NOT NULL;
 INSERT INTO public.painel_usuarios(user_id,email,nome,papel,ativo) VALUES(admin_uid,'cesarfaria.apostilas@gmail.com','Cesar','admin',true);
 FOREACH t IN ARRAY ARRAY['processos','painel_contatos','painel_rel_grupos','painel_djen_logs'] LOOP
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN owner_uid uuid REFERENCES auth.users(id) ON DELETE RESTRICT',t);
  EXECUTE format('UPDATE public.%I SET owner_uid=$1 WHERE owner_uid IS NULL',t) USING admin_uid;
  EXECUTE format('ALTER TABLE public.%I ALTER COLUMN owner_uid SET NOT NULL',t);
  -- Fallback keeps the old admin-only deployment and signed system jobs compatible.
  EXECUTE format('ALTER TABLE public.%I ALTER COLUMN owner_uid SET DEFAULT COALESCE(NULLIF(current_setting(''app.user_id'',true),'''')::uuid,%L::uuid)',t,admin_uid);
  EXECUTE format('CREATE INDEX %I ON public.%I(owner_uid)',t||'_owner_idx',t);
 END LOOP;
END $$;
CREATE UNIQUE INDEX processos_usuario_numero ON public.processos(owner_uid,numero);
CREATE UNIQUE INDEX contatos_usuario_telefone ON public.painel_contatos(owner_uid,telefone);
CREATE UNIQUE INDEX grupos_usuario_nome ON public.painel_rel_grupos(owner_uid,lower(nome));
CREATE UNIQUE INDEX publicacoes_processo_hash ON public.publicacoes(processo_id,hash);
ALTER TABLE public.processos ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.processos TO painel_usuario;
CREATE POLICY painel_isolamento ON public.processos FOR ALL TO painel_usuario USING(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid) WITH CHECK(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid);
ALTER TABLE public.painel_contatos ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_contatos TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_contatos FOR ALL TO painel_usuario USING(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid) WITH CHECK(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid);
ALTER TABLE public.painel_rel_grupos ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_rel_grupos TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_rel_grupos FOR ALL TO painel_usuario USING(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid) WITH CHECK(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid);
ALTER TABLE public.painel_djen_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_djen_logs TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_djen_logs FOR ALL TO painel_usuario USING(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid) WITH CHECK(owner_uid=NULLIF(current_setting('app.user_id',true),'')::uuid);
ALTER TABLE public.snapshots ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.snapshots TO painel_usuario;
CREATE POLICY painel_isolamento ON public.snapshots FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=snapshots.processo_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=snapshots.processo_id));
ALTER TABLE public.publicacoes ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.publicacoes TO painel_usuario;
CREATE POLICY painel_isolamento ON public.publicacoes FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=publicacoes.processo_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=publicacoes.processo_id));
ALTER TABLE public.painel_processo_contatos ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_processo_contatos TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_processo_contatos FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_processo_contatos.processo_id) AND EXISTS(SELECT 1 FROM public.painel_contatos c WHERE c.id=painel_processo_contatos.contato_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_processo_contatos.processo_id) AND EXISTS(SELECT 1 FROM public.painel_contatos c WHERE c.id=painel_processo_contatos.contato_id));
ALTER TABLE public.painel_rel_relatorios ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_rel_relatorios TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_rel_relatorios FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.painel_rel_grupos g WHERE g.id=painel_rel_relatorios.grupo_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.painel_rel_grupos g WHERE g.id=painel_rel_relatorios.grupo_id));
ALTER TABLE public.painel_rel_selecao ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_rel_selecao TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_rel_selecao FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.painel_rel_grupos g WHERE g.id=painel_rel_selecao.grupo_id) AND EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_rel_selecao.processo_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.painel_rel_grupos g WHERE g.id=painel_rel_selecao.grupo_id) AND EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_rel_selecao.processo_id));
ALTER TABLE public.painel_rel_itens ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_rel_itens TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_rel_itens FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.painel_rel_relatorios r WHERE r.id=painel_rel_itens.relatorio_id) AND (processo_id IS NULL OR EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_rel_itens.processo_id))) WITH CHECK(EXISTS(SELECT 1 FROM public.painel_rel_relatorios r WHERE r.id=painel_rel_itens.relatorio_id) AND (processo_id IS NULL OR EXISTS(SELECT 1 FROM public.processos p WHERE p.id=painel_rel_itens.processo_id)));
ALTER TABLE public.painel_prazo_ajustes ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_prazo_ajustes TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_prazo_ajustes FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_prazo_ajustes.publicacao_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_prazo_ajustes.publicacao_id));
ALTER TABLE public.painel_whatsapp_envios ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_whatsapp_envios TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_whatsapp_envios FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_whatsapp_envios.publicacao_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_whatsapp_envios.publicacao_id));
ALTER TABLE public.painel_cal_impactos ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_cal_impactos TO painel_usuario;
CREATE POLICY painel_isolamento ON public.painel_cal_impactos FOR ALL TO painel_usuario USING(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_cal_impactos.publicacao_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.publicacoes p WHERE p.id=painel_cal_impactos.publicacao_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_cal_documentos TO painel_usuario;
CREATE POLICY painel_cal_leitura ON public.painel_cal_documentos FOR SELECT TO painel_usuario USING(true);
CREATE POLICY painel_cal_admin ON public.painel_cal_documentos FOR ALL TO painel_usuario USING(current_setting('app.is_admin',true)='true') WITH CHECK(current_setting('app.is_admin',true)='true');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_cal_propostas TO painel_usuario;
CREATE POLICY painel_cal_leitura ON public.painel_cal_propostas FOR SELECT TO painel_usuario USING(true);
CREATE POLICY painel_cal_admin ON public.painel_cal_propostas FOR ALL TO painel_usuario USING(current_setting('app.is_admin',true)='true') WITH CHECK(current_setting('app.is_admin',true)='true');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_cal_revisoes TO painel_usuario;
CREATE POLICY painel_cal_leitura ON public.painel_cal_revisoes FOR SELECT TO painel_usuario USING(true);
CREATE POLICY painel_cal_admin ON public.painel_cal_revisoes FOR ALL TO painel_usuario USING(current_setting('app.is_admin',true)='true') WITH CHECK(current_setting('app.is_admin',true)='true');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.painel_cal_consultas TO painel_usuario;
CREATE POLICY painel_cal_leitura ON public.painel_cal_consultas FOR SELECT TO painel_usuario USING(true);
CREATE POLICY painel_cal_admin ON public.painel_cal_consultas FOR ALL TO painel_usuario USING(current_setting('app.is_admin',true)='true') WITH CHECK(current_setting('app.is_admin',true)='true');
-- Close anonymous access to legacy tables; the application uses the server only.
DO $$ DECLARE t text; seq text; BEGIN
 FOREACH t IN ARRAY ARRAY['configuracoes','feriados','execucoes','cliente_modelos','usuarios','sessoes'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['processos','snapshots','publicacoes','painel_contatos','painel_djen_logs','painel_rel_grupos','painel_rel_relatorios','painel_rel_itens','painel_whatsapp_envios','painel_prazo_ajustes','painel_cal_documentos','painel_cal_propostas','painel_cal_revisoes','painel_cal_consultas','painel_cal_impactos'] LOOP
  seq:=pg_get_serial_sequence('public.'||t,'id');
  IF seq IS NOT NULL THEN EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE %s TO painel_usuario',seq); END IF;
 END LOOP;
END $$;
GRANT SELECT ON public.feriados TO painel_usuario;
CREATE POLICY painel_feriados_leitura ON public.feriados FOR SELECT TO painel_usuario USING(true);
