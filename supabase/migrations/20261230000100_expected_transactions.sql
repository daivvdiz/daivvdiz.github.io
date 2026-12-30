-- ============================================================
-- LIFE OS · Finanzas: expectativas por mes (migración 11)
--
-- SOLO AGREGA una tabla nueva. Ejecutarla no cambia ningún movimiento.
-- Se puede ejecutar más de una vez.
--
-- Cómo aplicarla: Supabase > SQL Editor > New query > pegar > Run.
-- ============================================================

-- Igual que "transactions", pero sin día: "month" es siempre el primer día del mes.
create table if not exists public.expected_transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month             date not null check (extract(day from month) = 1),
  type              text not null check (type in ('income','expense','transfer')),
  description       text not null check (length(btrim(description)) between 1 and 200),
  amount            numeric(14,2) not null check (amount > 0),
  category_id       uuid references public.financial_categories(id) on delete set null,
  payment_method    text check (length(payment_method) <= 60),
  notes             text,
  savings_goal_id   uuid references public.savings_goals(id) on delete set null,
  liability_id      uuid references public.liabilities(id) on delete set null,
  -- Obligación del crédito del fondo de empleados que se espera pagar (la llave que usan los pagos).
  fund_obligation   text check (length(btrim(fund_obligation)) between 1 and 60),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists expected_transactions_user_month on public.expected_transactions (user_id, month desc);

alter table public.expected_transactions enable row level security;
drop policy if exists "own rows" on public.expected_transactions;
create policy "own rows" on public.expected_transactions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists set_updated_at on public.expected_transactions;
create trigger set_updated_at before update on public.expected_transactions
  for each row execute function public.set_updated_at();

-- Para que la API de Supabase vea la tabla de inmediato.
notify pgrst, 'reload schema';
