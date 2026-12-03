-- Activos IT: vida útil (para amortización) y baja con fecha y motivo.
alter table inventario add column if not exists vida_util_meses integer;
alter table inventario add column if not exists fecha_baja date;
alter table inventario add column if not exists motivo_baja text;
