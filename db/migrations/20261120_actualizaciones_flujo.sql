-- Oficina → Actualizaciones de sistemas: circuito de trabajo completo.
-- Recibida (pendiente) → Programada → Actualizando (en_curso) → Terminada (subido),
-- con desvíos a con_problemas, revertido o cancelada. Responsable, fechas reales y registro de cada paso.

alter table sistema_actualizaciones drop constraint if exists sistema_actualizaciones_estado_check;
alter table sistema_actualizaciones add constraint sistema_actualizaciones_estado_check
  check (estado in ('pendiente', 'programada', 'en_curso', 'subido', 'con_problemas', 'revertido', 'cancelada'));

alter table sistema_actualizaciones add column if not exists prioridad text not null default 'normal';
alter table sistema_actualizaciones drop constraint if exists sistema_actualizaciones_prioridad_check;
alter table sistema_actualizaciones add constraint sistema_actualizaciones_prioridad_check check (prioridad in ('normal', 'alta', 'urgente'));
alter table sistema_actualizaciones add column if not exists responsable_id uuid references profiles(id) on delete set null;
alter table sistema_actualizaciones add column if not exists responsable_nombre text;
alter table sistema_actualizaciones add column if not exists programada_para timestamptz;
alter table sistema_actualizaciones add column if not exists iniciada_at timestamptz;
alter table sistema_actualizaciones add column if not exists finalizada_at timestamptz;

create index if not exists sistema_actualizaciones_estado_idx on sistema_actualizaciones (estado);

-- Registro de cada paso: quién, qué y cuándo.
create table if not exists sistema_actualizacion_eventos (
  id uuid primary key default gen_random_uuid(),
  actualizacion_id uuid not null references sistema_actualizaciones(id) on delete cascade,
  tipo text not null,
  texto text,
  autor_id uuid references profiles(id) on delete set null,
  autor_nombre text,
  created_at timestamptz not null default now()
);
create index if not exists sistema_actualizacion_eventos_idx on sistema_actualizacion_eventos (actualizacion_id, created_at);

-- Al registrar una actualización, queda el primer paso del registro.
create or replace function sistema_actualizacion_creada() returns trigger language plpgsql as $$
begin
  insert into sistema_actualizacion_eventos (actualizacion_id, tipo, texto, autor_id, autor_nombre)
  values (
    new.id,
    'creada',
    case when new.estado = 'subido' then 'Registrada como ya subida' else 'Recibida del desarrollador' end,
    new.created_by,
    (select full_name from profiles where id = new.created_by)
  );
  return new;
end $$;

drop trigger if exists sistema_actualizacion_creada_trg on sistema_actualizaciones;
create trigger sistema_actualizacion_creada_trg after insert on sistema_actualizaciones
  for each row execute function sistema_actualizacion_creada();
