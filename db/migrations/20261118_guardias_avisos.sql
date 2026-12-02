-- Guardias: cada empleado de la planilla puede vincularse a su usuario del sistema (para avisarle por la campana y Telegram).
alter table guardia_operarios add column if not exists user_id uuid references profiles(id) on delete set null;
