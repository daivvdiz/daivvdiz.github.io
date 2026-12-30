-- ============================================================
-- LIFE OS · Finanzas: pagos a créditos del fondo de empleados (migración 10)
--
-- SOLO AGREGA una columna vacía a los movimientos. No modifica ni borra datos existentes.
-- Se puede ejecutar más de una vez.
--
-- Cómo aplicarla: Supabase > SQL Editor > New query > pegar > Run.
--
--   transactions.fund_obligation  Obligación del crédito del fondo que paga ese gasto.
--     Los créditos se guardan de nuevo en cada corte mensual (con otro id), así que el
--     vínculo es por la obligación, que es la llave y no cambia de un mes a otro.
-- ============================================================

alter table public.transactions add column if not exists fund_obligation text
  check (length(btrim(fund_obligation)) between 1 and 60);

create index if not exists transactions_user_fund_obligation
  on public.transactions (user_id, fund_obligation) where fund_obligation is not null;

-- Para que la API de Supabase vea la columna de inmediato.
notify pgrst, 'reload schema';
