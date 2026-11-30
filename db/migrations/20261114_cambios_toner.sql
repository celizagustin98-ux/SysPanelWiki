-- Cambios de tóner en las impresoras y vida de cada código (idempotente).

-- Cada cambio: entra un tóner del depósito (se descuenta solo) y se retira el que estaba (se descarta).
create table if not exists toner_cambios (
  id uuid primary key default gen_random_uuid(),
  fecha timestamptz not null default now(),
  sector text not null,
  activo_id uuid references inventario(id) on delete set null,
  modelo_id uuid not null references toner_modelos(id) on delete restrict,
  unidad_entra_id uuid references toner_unidades(id) on delete set null,
  codigo_entra text,
  unidad_sale_id uuid references toner_unidades(id) on delete set null,
  codigo_sale text,
  -- Cuánto duró el tóner retirado: por su código (si se sabe cuándo se instaló) o desde el cambio anterior en el mismo lugar.
  duracion_dias integer,
  tecnico_id uuid references profiles(id) on delete set null,
  tecnico_nombre text not null,
  observacion text,
  movimiento_id uuid references toner_movimientos(id) on delete set null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists toner_cambios_fecha_idx on toner_cambios (fecha desc);
create index if not exists toner_cambios_sector_idx on toner_cambios (sector, fecha desc);
create index if not exists toner_cambios_activo_idx on toner_cambios (activo_id, fecha desc) where activo_id is not null;
create index if not exists toner_cambios_modelo_idx on toner_cambios (modelo_id, fecha desc);

-- Vida de cada código: en depósito → instalado (dónde y cuándo) → retirado (descartado) o dado de baja.
alter table toner_unidades add column if not exists instalada_at timestamptz;
alter table toner_unidades add column if not exists instalada_sector text;
alter table toner_unidades add column if not exists instalada_activo_id uuid references inventario(id) on delete set null;
alter table toner_unidades add column if not exists retirada_at timestamptz;
alter table toner_unidades add column if not exists baja_motivo text;
create index if not exists toner_unidades_codigo_upper_idx on toner_unidades (upper(codigo));

-- Lo que antes figuraba como "usado" pasa a "instalado", con los datos que ya tenía.
update toner_unidades
   set estado = 'instalada', instalada_at = coalesce(instalada_at, usado_at), instalada_sector = coalesce(instalada_sector, usado_sector)
 where estado = 'usado';

-- Las salidas del depósito que no son un cambio llevan su motivo (otra sede, falla, préstamo, ajuste…).
alter table toner_movimientos add column if not exists motivo text;
