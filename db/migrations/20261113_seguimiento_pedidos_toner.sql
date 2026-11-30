-- Seguimiento de pedidos de tóner: estados, fechas, recepciones parciales e historial (idempotente).
alter table toner_pedidos add column if not exists fecha_estimada date;
alter table toner_pedidos add column if not exists nro_orden text;
alter table toner_pedidos add column if not exists confirmado_at timestamptz;
alter table toner_pedidos add column if not exists cancelado_at timestamptz;
alter table toner_pedidos add column if not exists motivo_cancelacion text;
create index if not exists toner_pedidos_estado_idx on toner_pedidos (estado, created_at desc);

-- Historial de cada pedido: creado, enviado, confirmado, recepciones (con remito), notas, cancelación.
create table if not exists toner_pedido_eventos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references toner_pedidos(id) on delete cascade,
  tipo text not null,
  texto text not null,
  autor_nombre text,
  created_at timestamptz not null default now()
);
create index if not exists toner_pedido_eventos_pedido_idx on toner_pedido_eventos (pedido_id, created_at);

-- El alta queda registrada sola, venga de donde venga (pedido manual o sugerido por consumo).
create or replace function toner_pedido_evento_alta() returns trigger language plpgsql as $$
begin
  insert into toner_pedido_eventos (pedido_id, tipo, texto, autor_nombre, created_at)
  values (new.id, 'creado', 'Pedido creado' || case when new.notas is not null and new.notas <> '' then ': ' || new.notas else '' end, new.created_by_nombre, new.created_at);
  return new;
end;
$$;
drop trigger if exists toner_pedido_alta on toner_pedidos;
create trigger toner_pedido_alta after insert on toner_pedidos for each row execute function toner_pedido_evento_alta();

-- Pedidos viejos: se arma un historial mínimo con las fechas que ya tenían.
insert into toner_pedido_eventos (pedido_id, tipo, texto, autor_nombre, created_at)
select p.id, 'creado', 'Pedido creado', p.created_by_nombre, p.created_at from toner_pedidos p
 where not exists (select 1 from toner_pedido_eventos e where e.pedido_id = p.id);
insert into toner_pedido_eventos (pedido_id, tipo, texto, created_at)
select p.id, 'enviado', 'Enviado al proveedor', p.enviado_at from toner_pedidos p
 where p.enviado_at is not null and not exists (select 1 from toner_pedido_eventos e where e.pedido_id = p.id and e.tipo = 'enviado');
insert into toner_pedido_eventos (pedido_id, tipo, texto, created_at)
select p.id, 'recibido', 'Recibido', p.recibido_at from toner_pedidos p
 where p.recibido_at is not null and not exists (select 1 from toner_pedido_eventos e where e.pedido_id = p.id and e.tipo = 'recibido');

-- Remitos y facturas del pedido como adjuntos.
alter table adjuntos drop constraint if exists adjuntos_entidad_check;
alter table adjuntos add constraint adjuntos_entidad_check check (entidad in ('activo', 'ticket', 'actualizacion', 'toner_pedido'));
