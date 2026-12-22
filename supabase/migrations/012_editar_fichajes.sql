-- Solo Marina y Marta pueden añadir, corregir o borrar fichajes de cualquier trabajador.
alter table public.trabajadores add column if not exists edita_fichajes boolean not null default false;
update public.trabajadores set edita_fichajes = true where id in (1, 34);

create or replace function public.puede_editar_fichajes() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select edita_fichajes and activo from trabajadores where user_id = auth.uid() limit 1), false)
$$;

drop policy if exists f_all on public.fichajes;
create policy f_ins on public.fichajes for insert to authenticated with check (public.puede_editar_fichajes());
create policy f_upd on public.fichajes for update to authenticated using (public.puede_editar_fichajes()) with check (public.puede_editar_fichajes());
create policy f_del on public.fichajes for delete to authenticated using (public.puede_editar_fichajes());

-- Solo quien ya tiene el permiso puede darlo o quitarlo.
create or replace function public.proteger_edita_fichajes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.edita_fichajes is distinct from coalesce(case when tg_op = 'UPDATE' then old.edita_fichajes end, false)
     and not public.puede_editar_fichajes() then
    raise exception 'Solo Marina o Marta pueden cambiar este permiso';
  end if;
  return new;
end $$;
drop trigger if exists t_proteger_edita_fichajes on public.trabajadores;
create trigger t_proteger_edita_fichajes before insert or update on public.trabajadores for each row execute function public.proteger_edita_fichajes();

-- Ver fichajes: cada uno los suyos; dirección (y la gestoría, política f_sel_gestoria) los de todos.
drop policy if exists f_sel on public.fichajes;
create policy f_sel on public.fichajes for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_admin() or public.puede_editar_fichajes());
