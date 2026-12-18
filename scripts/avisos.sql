-- Acesso exclusivo pelo pool de sistema. Nenhuma exposição na Data API.
create schema avisos;
revoke all on schema avisos from public, anon, authenticated, painel_cliente, painel_usuario;
create table avisos.vapid (
 unico boolean primary key default true check(unico), privada jsonb not null
);
create table avisos.preferencias (
 cliente uuid primary key references public.painel_usuarios(id) on delete cascade,
 email_desde timestamptz, push_desde timestamptz,
 endpoint text unique check(length(endpoint)<=1800),
 publicacoes boolean not null default true, prazos boolean not null default true,
 novas_desde timestamptz not null default now(),
 check ((endpoint is null) = (push_desde is null))
);
create table avisos.envios (
 cliente uuid references avisos.preferencias(cliente) on delete cascade,
 canal text not null, evento text not null,
 estado text not null default 'reservado', instante timestamptz not null default now(),
 tentativas int not null default 1, codigo int,
 primary key(cliente,canal,evento)
);
alter table avisos.vapid enable row level security;
alter table avisos.preferencias enable row level security;
alter table avisos.envios enable row level security;
create index avisos_limpeza on avisos.envios(instante);
