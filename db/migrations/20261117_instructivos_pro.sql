-- Instructivos: versiones del PDF (con qué cambió), marca de leído y lectura obligatoria por rol.

alter table wiki_docs add column if not exists version integer not null default 1;
alter table wiki_docs add column if not exists lectura_obligatoria boolean not null default false;
-- Roles que tienen que leerlo (vacío = todos los que ven Instructivos).
alter table wiki_docs add column if not exists obligatorio_roles text[];

-- Cada PDF que tuvo el instructivo: el archivo anterior ya no se borra al reemplazarlo.
create table if not exists wiki_versiones (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references wiki_docs(id) on delete cascade,
  version integer not null,
  file_name text,
  file_path text,
  file_size bigint,
  cambios text,
  subido_por uuid,
  subido_por_nombre text,
  created_at timestamptz not null default now(),
  unique (doc_id, version)
);
create index if not exists wiki_versiones_doc_idx on wiki_versiones (doc_id, version desc);

-- Quién lo leyó y qué versión leyó (si sale una nueva, vuelve a quedar pendiente).
create table if not exists wiki_lecturas (
  doc_id uuid not null references wiki_docs(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  version integer not null default 1,
  leido_at timestamptz not null default now(),
  primary key (doc_id, user_id)
);
create index if not exists wiki_lecturas_user_idx on wiki_lecturas (user_id);
