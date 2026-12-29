-- ============================================================
-- LIFE OS · Finanzas: diccionario de transacciones (migración 9)
--
-- SOLO AGREGA una tabla y funciones nuevas. Ejecutarla no cambia ningún movimiento:
-- los movimientos solo cambian al pulsar "Update" en Finances > Dictionary.
-- Se puede ejecutar más de una vez.
--
-- Cómo aplicarla: Supabase > SQL Editor > New query > pegar > Run.
-- ============================================================

-- Clave para comparar descripciones: ignora mayúsculas, tildes y espacios de más ("ñ" sí distingue).
create or replace function public.tx_key(p text)
returns text language sql immutable parallel safe
set search_path = pg_catalog
as $$
  select btrim(regexp_replace(translate(lower(normalize(p, NFC)), 'áéíóúüÁÉÍÓÚÜ', 'aeiouuaeiouu'), '\s+', ' ', 'g'))
$$;

create table if not exists public.transaction_dictionary (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type                text not null check (type in ('income','expense')),
  description         text not null check (length(btrim(description)) between 1 and 200),
  key                 text generated always as (public.tx_key(description)) stored,
  -- Descripción que tienen hoy los movimientos. Si se cambia el nombre en el diccionario,
  -- permite encontrarlos hasta que "Update" los renombre.
  source_description  text,
  category_id         uuid references public.financial_categories(id) on delete set null,
  payment_method      text check (length(payment_method) <= 60),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint transaction_dictionary_user_key unique (user_id, type, key)
);

alter table public.transaction_dictionary enable row level security;
drop policy if exists "own rows" on public.transaction_dictionary;
create policy "own rows" on public.transaction_dictionary for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists set_updated_at on public.transaction_dictionary;
create trigger set_updated_at before update on public.transaction_dictionary
  for each row execute function public.set_updated_at();

-- Movimientos que corresponden a una entrada y qué les cambiaría "Update".
-- Una categoría o medio de pago vacíos en el diccionario nunca borran los del movimiento.
create or replace function public.tx_dictionary_matches()
returns table (tx_id uuid, entry_id uuid, description_changes boolean, category_changes boolean, payment_changes boolean)
language sql stable security invoker
set search_path = public
as $$
  select distinct on (t.id) t.id, e.id,
         t.description is distinct from e.description,
         e.category_id is not null and t.category_id is distinct from e.category_id,
         e.payment_method is not null and t.payment_method is distinct from e.payment_method
    from transactions t
    join transaction_dictionary e
      on e.user_id = t.user_id and e.type = t.type
     and tx_key(t.description) in (e.key, tx_key(e.source_description))
   where t.user_id = auth.uid()
   order by t.id, (tx_key(t.description) = e.key) desc, e.created_at, e.id
$$;

-- Uso de cada entrada y lista de descripciones distintas de todo el historial.
create or replace function public.tx_dictionary_overview()
returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with m as materialized (select * from tx_dictionary_matches()),
  usage as (
    select entry_id, count(*) as uses,
           count(*) filter (where description_changes or category_changes or payment_changes) as pending,
           count(*) filter (where description_changes) as descriptions,
           count(*) filter (where category_changes) as categories,
           count(*) filter (where payment_changes) as payments
      from m group by entry_id
  ),
  groups as (
    -- Los valores que se muestran son los del movimiento más reciente que los tenga.
    select t.type, tx_key(t.description) as key,
           (array_agg(t.description order by t.occurred_on desc, t.created_at desc))[1] as description,
           count(*) as uses, max(t.occurred_on) as last_on,
           count(distinct t.description) as spellings,
           (array_agg(t.category_id order by t.occurred_on desc, t.created_at desc) filter (where t.category_id is not null))[1] as category_id,
           (array_agg(t.payment_method order by t.occurred_on desc, t.created_at desc) filter (where t.payment_method is not null))[1] as payment_method,
           count(distinct coalesce(t.category_id::text, '')) > 1 as mixed_category,
           count(distinct coalesce(t.payment_method, '')) > 1 as mixed_payment,
           min(m.entry_id::text) as entry_id
      from transactions t left join m on m.tx_id = t.id
     where t.user_id = auth.uid() and t.type in ('income','expense')
     group by t.type, tx_key(t.description)
  )
  select jsonb_build_object(
    'usage', coalesce((select jsonb_agg(to_jsonb(u)) from usage u), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(to_jsonb(g) order by g.uses desc, g.last_on desc, g.key) from groups g), '[]'::jsonb)
  )
$$;

-- Botón "Update": aplica todo el diccionario en una sola transacción y devuelve cuántos
-- movimientos cambió. Solo toca descripción, categoría y medio de pago.
create or replace function public.apply_tx_dictionary()
returns integer
language plpgsql security invoker
set search_path = public
as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  update transactions t
     set description = e.description,
         category_id = coalesce(e.category_id, t.category_id),
         payment_method = coalesce(e.payment_method, t.payment_method)
    from tx_dictionary_matches() m
    join transaction_dictionary e on e.id = m.entry_id
   where t.id = m.tx_id and t.user_id = auth.uid()
     and (m.description_changes or m.category_changes or m.payment_changes);
  get diagnostics n = row_count;

  update transaction_dictionary set source_description = description
   where user_id = auth.uid() and source_description is distinct from description;
  return n;
end $$;

revoke all on function public.tx_dictionary_matches() from public, anon;
revoke all on function public.tx_dictionary_overview() from public, anon;
revoke all on function public.apply_tx_dictionary() from public, anon;
grant execute on function public.tx_dictionary_matches() to authenticated;
grant execute on function public.tx_dictionary_overview() to authenticated;
grant execute on function public.apply_tx_dictionary() to authenticated;
