-- Todo el personal ve los horarios de todos (solo turnos y nombres, nada más)
drop policy if exists h_sel on public.horarios;
create policy h_sel on public.horarios for select to authenticated using (public.mi_trabajador_id() is not null);

create or replace function public.equipo()
returns table (id bigint, nombre text, apellidos text, puesto text, zona text)
language sql stable security definer set search_path = public as $$
  select t.id, t.nombre, t.apellidos, t.puesto, t.zona from public.trabajadores t
  where t.activo and public.mi_trabajador_id() is not null order by t.nombre
$$;
revoke execute on function public.equipo() from public, anon;
grant execute on function public.equipo() to authenticated;
