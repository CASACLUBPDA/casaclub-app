alter table public.horarios add column if not exists posicion text;
drop function if exists public.equipo();
create function public.equipo()
returns table (id bigint, nombre text, apellidos text, puesto text, zona text, rol text)
language sql stable security definer set search_path = public as $$
  select t.id, t.nombre, t.apellidos, t.puesto, t.zona, t.rol from public.trabajadores t
  where t.activo and public.mi_trabajador_id() is not null order by t.nombre
$$;
revoke execute on function public.equipo() from public, anon;
grant execute on function public.equipo() to authenticated;
