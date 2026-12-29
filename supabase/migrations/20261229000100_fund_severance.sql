-- ============================================================
-- LIFE OS · Finanzas: fondo de empleados y cesantías (migración 8)
--
-- SOLO AGREGA tablas y una función nuevas. No modifica ni borra datos existentes
-- (ni movimientos, ni activos, ni deudas, ni registros).
-- Se puede ejecutar más de una vez.
--
-- Cómo aplicarla: Supabase > SQL Editor > New query > pegar > Run.
--
--   fund_statements     un corte mensual del fondo de empleados
--   fund_contributions  Aportes: cada obligación de ahorro en ese corte
--   fund_credits        Créditos vigentes: cada crédito en ese corte
--   severance_balances  Cesantías: saldo por entidad en una fecha (una vez al año)
-- ============================================================

create table if not exists public.fund_statements (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint fund_statements_user_month unique (user_id, month)
);

create table if not exists public.fund_contributions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  statement_id      uuid not null references public.fund_statements(id) on delete cascade,
  position          int not null default 0,
  obligation        text check (length(obligation) <= 60),                 -- Obligación
  description       text not null check (length(btrim(description)) between 1 and 160), -- Descripción obligación
  monthly_payment   numeric(16,2) check (monthly_payment >= 0),            -- Pago mensual
  balance           numeric(16,2) not null check (balance >= 0),           -- Saldo al corte
  pending_payment   numeric(16,2) check (pending_payment >= 0),            -- Pendiente de pago
  due_date          date,                                                  -- Fecha de vencimiento
  next_due_amount   numeric(16,2) check (next_due_amount >= 0),            -- Valor próximo vencimiento
  withdrawal_quota  numeric(16,2) check (withdrawal_quota >= 0),           -- Cupo Retiro Ahorro
  created_at        timestamptz not null default now()
);
create index if not exists fund_contributions_statement on public.fund_contributions (statement_id, position);

create table if not exists public.fund_credits (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users(id) on delete cascade,
  statement_id       uuid not null references public.fund_statements(id) on delete cascade,
  position           int not null default 0,
  obligation         text check (length(obligation) <= 60),                -- Obligación
  description        text not null check (length(btrim(description)) between 1 and 160), -- Descripción obligación
  loan_date          date,                                                 -- Fecha de préstamo
  initial_amount     numeric(16,2) check (initial_amount >= 0),            -- Valor Crédito Inicial
  payoff_balance     numeric(16,2) not null check (payoff_balance >= 0),   -- Saldo para Cancelación Total
  overdue_amount     numeric(16,2) check (overdue_amount >= 0),            -- Valor a cancelar para colocarse al día
  due_date           date,                                                 -- Fecha de Venc.
  installments_left  int check (installments_left >= 0),                   -- Cuotas Pend.
  periodicity        text check (length(periodicity) <= 40),               -- Periodic.
  rate_namv          numeric(7,4) check (rate_namv between 0 and 100),     -- Tasa N.A.M.V. (%)
  created_at         timestamptz not null default now()
);
create index if not exists fund_credits_statement on public.fund_credits (statement_id, position);

create table if not exists public.severance_balances (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  as_of        date not null,
  entity_code  text not null check (length(btrim(entity_code)) between 1 and 40),   -- Código de entidad
  entity_name  text not null check (length(btrim(entity_name)) between 1 and 160),  -- Nombre de la entidad
  balance_uvr  numeric(18,4) check (balance_uvr >= 0),                              -- Saldo de cesantías en UVR
  balance_cop  numeric(16,2) not null check (balance_cop >= 0),                     -- Saldo de cesantías en pesos
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint severance_balances_user_date_entity unique (user_id, as_of, entity_code)
);

do $$
declare t text;
begin
  foreach t in array array['fund_statements', 'fund_contributions', 'fund_credits', 'severance_balances'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
  foreach t in array array['fund_statements', 'severance_balances'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- Guarda un corte completo en una sola transacción: crea o actualiza el mes y
-- reemplaza sus aportes y créditos. Si el mes ya existe en otro corte, falla (23505).
create or replace function public.save_fund_statement(
  p_id uuid, p_month date, p_contributions jsonb, p_credits jsonb
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := p_id;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if jsonb_array_length(p_contributions) + jsonb_array_length(p_credits) = 0 then
    raise exception 'a statement needs at least one line';
  end if;

  if v_id is null then
    insert into fund_statements (user_id, month) values (v_uid, p_month) returning id into v_id;
  else
    update fund_statements set month = p_month where id = v_id and user_id = v_uid;
    if not found then raise exception 'statement not found'; end if;
    delete from fund_contributions where statement_id = v_id and user_id = v_uid;
    delete from fund_credits where statement_id = v_id and user_id = v_uid;
  end if;

  insert into fund_contributions (user_id, statement_id, position, obligation, description, monthly_payment,
                                  balance, pending_payment, due_date, next_due_amount, withdrawal_quota)
  select v_uid, v_id, o, r.obligation, r.description, r.monthly_payment,
         r.balance, r.pending_payment, r.due_date, r.next_due_amount, r.withdrawal_quota
    from jsonb_array_elements(p_contributions) with ordinality as x(e, o),
         jsonb_populate_record(null::fund_contributions, x.e) as r;

  insert into fund_credits (user_id, statement_id, position, obligation, description, loan_date, initial_amount,
                            payoff_balance, overdue_amount, due_date, installments_left, periodicity, rate_namv)
  select v_uid, v_id, o, r.obligation, r.description, r.loan_date, r.initial_amount,
         r.payoff_balance, r.overdue_amount, r.due_date, r.installments_left, r.periodicity, r.rate_namv
    from jsonb_array_elements(p_credits) with ordinality as x(e, o),
         jsonb_populate_record(null::fund_credits, x.e) as r;
  return v_id;
end $$;

revoke all on function public.save_fund_statement(uuid, date, jsonb, jsonb) from public, anon;
grant execute on function public.save_fund_statement(uuid, date, jsonb, jsonb) to authenticated;
