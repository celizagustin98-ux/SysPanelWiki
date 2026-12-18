-- Avisos que se ven: recordatorios periódicos y notificaciones push (navegador / celular).

-- Recordatorios ya mandados (por clave), para no repetir el mismo aviso.
create table if not exists recordatorios_enviados (
  clave text primary key,
  user_id uuid references app_users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists recordatorios_enviados_fecha_idx on recordatorios_enviados (created_at);
delete from recordatorios_enviados where created_at < now() - interval '120 days';

-- Dispositivos (navegador o celular) donde cada usuario activó las notificaciones push.
create table if not exists push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text,
  created_at timestamptz not null default now(),
  ultimo_ok timestamptz
);
create index if not exists push_suscripciones_user_idx on push_suscripciones (user_id);

-- Cada notificación nueva sale también por push: null = falta enviar.
alter table notificaciones add column if not exists push_at timestamptz;
-- Las que ya existían no se mandan (serían avisos viejos).
update notificaciones set push_at = created_at where push_at is null and created_at < now() - interval '10 minutes';
create index if not exists notificaciones_push_idx on notificaciones (created_at) where push_at is null;
