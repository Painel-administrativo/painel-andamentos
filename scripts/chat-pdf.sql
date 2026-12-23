create schema chat_pdf;
revoke all on schema chat_pdf from public, anon, authenticated, painel_cliente, painel_usuario;
create table chat_pdf.documentos (
 id bigint generated always as identity primary key,
 cliente uuid not null references public.painel_usuarios(id) on delete cascade,
 admin boolean not null, envio uuid not null, nome text not null,
 tamanho integer not null check(tamanho between 3145729 and 104857600),
 mensagem bigint unique references public.painel_chat(id) on delete cascade,
 criado timestamptz not null default now(),
 unique(cliente,admin,envio)
);
create unique index chat_pdf_um_pendente on chat_pdf.documentos(cliente,admin) where mensagem is null;
create table chat_pdf.partes (
 documento bigint references chat_pdf.documentos(id) on delete cascade,
 indice integer check(indice between 0 and 49),
 dados bytea not null check(octet_length(dados) between 1 and 2097152),
 primary key(documento,indice)
);
alter table chat_pdf.documentos enable row level security;
alter table chat_pdf.partes enable row level security;
