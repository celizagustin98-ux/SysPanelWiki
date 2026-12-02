-- Solicitudes de tareas por QR: cada lugar (consultorio, sector) tiene un QR que abre un formulario
-- sin login. Las solicitudes llegan a Tickets → Solicitudes, separadas de los tickets internos,
-- y se aceptan (se crea el ticket) o se rechazan con motivo. Quien la envió sigue el estado con un código.

create table if not exists solicitud_lugares (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  sector text not null,
  planta text,
  -- Va en la dirección del QR: corto y difícil de adivinar.
  codigo text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  activo boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);

create sequence if not exists solicitud_numero_seq start 1;

create table if not exists solicitudes (
  id uuid primary key default gen_random_uuid(),
  numero integer not null default nextval('solicitud_numero_seq'),
  lugar_id uuid references solicitud_lugares(id) on delete set null,
  lugar_nombre text,
  sector text,
  nombre text not null,
  interno text,
  descripcion text not null,
  urgente boolean not null default false,
  estado text not null default 'nueva' check (estado in ('nueva', 'aceptada', 'rechazada')),
  motivo text,
  tarea_id uuid references tareas(id) on delete set null,
  -- Código para que quien la envió vea en qué está (sin datos personales en la dirección).
  seguimiento text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  atendida_por uuid,
  atendida_por_nombre text,
  atendida_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists solicitudes_estado_idx on solicitudes (estado, created_at desc);
create index if not exists solicitudes_lugar_idx on solicitudes (lugar_id);
