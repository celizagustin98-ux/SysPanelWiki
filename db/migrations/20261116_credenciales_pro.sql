-- Credenciales: vencimiento explícito, historial de claves anteriores y accesos compartidos por tiempo.

-- Fecha en que vence la cuenta, el certificado o la licencia (además de "rotar cada N días").
alter table credenciales add column if not exists vence_el date;

-- Cada vez que cambia la clave, la anterior queda guardada (cifrada) para poder verla o restaurarla.
create table if not exists credenciales_historial (
  id uuid primary key default gen_random_uuid(),
  credencial_id uuid not null references credenciales(id) on delete cascade,
  secreto_anterior text,
  usuario_anterior text,
  cambiado_por uuid,
  cambiado_por_nombre text,
  created_at timestamptz not null default now()
);
create index if not exists credenciales_historial_cred_idx on credenciales_historial (credencial_id, created_at desc);

-- Compartir una credencial limitada a ciertos roles con una persona puntual, con o sin vencimiento.
create table if not exists credencial_accesos (
  id uuid primary key default gen_random_uuid(),
  credencial_id uuid not null references credenciales(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  hasta timestamptz,
  motivo text,
  creado_por uuid,
  creado_por_nombre text,
  revocado_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists credencial_accesos_user_idx on credencial_accesos (user_id, credencial_id);
create index if not exists credencial_accesos_cred_idx on credencial_accesos (credencial_id);
