-- ============================================================
-- LIFE OS · Finanzas: unir descripciones en el diccionario (migración 12)
--
-- Permite cambiar una descripción por otra que ya está en el diccionario
-- ("Cartera+" por "Cartera"). Agrega una columna y una función, y actualiza dos
-- funciones del diccionario. Ejecutarla no cambia ningún movimiento.
-- Requiere 20261229000200_transaction_dictionary.sql. Se puede ejecutar más de una vez.
--
-- Cómo aplicarla: Supabase > SQL Editor > New query > pegar > Run.
-- ============================================================

-- Claves de las descripciones unidas a esta entrada, hasta que "Update" renombre sus movimientos.
alter table public.transaction_dictionary add column if not exists merged_keys text[] not null default '{}';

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
     and tx_key(t.description) = any (array[e.key, tx_key(e.source_description)] || e.merged_keys)
   where t.user_id = auth.uid()
   order by t.id, (tx_key(t.description) = e.key) desc, e.created_at, e.id
$$;

-- Une una entrada (p_id) o una descripción sin entrada (p_source) a la entrada p_target.
-- Los movimientos no cambian hasta pulsar "Update".
create or replace function public.merge_tx_dictionary_entry(
  p_target uuid, p_id uuid, p_source text, p_description text, p_category_id uuid, p_payment_method text
) returns void
language plpgsql security invoker
set search_path = public
as $$
declare
  v_target transaction_dictionary;
  v_old transaction_dictionary;
  v_keys text[];
begin
  select * into v_target from transaction_dictionary where id = p_target and user_id = auth.uid() for update;
  if not found or p_target = p_id then raise exception 'entry not found'; end if;

  v_keys := v_target.merged_keys || tx_key(p_source);
  if p_id is not null then
    delete from transaction_dictionary
     where id = p_id and user_id = auth.uid() and type = v_target.type returning * into v_old;
    if not found then raise exception 'entry not found'; end if;
    v_keys := v_keys || v_old.key || tx_key(v_old.source_description) || v_old.merged_keys;
  end if;

  update transaction_dictionary
     set description = p_description, category_id = p_category_id, payment_method = p_payment_method,
         merged_keys = array(select distinct k from unnest(v_keys) k where k is not null)
   where id = p_target;
end $$;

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

  update transaction_dictionary set source_description = description, merged_keys = '{}'
   where user_id = auth.uid() and (source_description is distinct from description or merged_keys <> '{}');
  return n;
end $$;

revoke all on function public.merge_tx_dictionary_entry(uuid, uuid, text, text, uuid, text) from public, anon;
grant execute on function public.merge_tx_dictionary_entry(uuid, uuid, text, text, uuid, text) to authenticated;

-- Para que la API de Supabase vea los cambios de inmediato.
notify pgrst, 'reload schema';
