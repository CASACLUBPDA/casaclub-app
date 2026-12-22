-- La gestoría pasa de ser un rol a ser un permiso extra: Margarita también trabaja en Guardarropa,
-- así que conserva su ficha de trabajadora (turnos, fichaje, nómina) y además consulta lo de todos.
alter table public.trabajadores add column if not exists acceso_gestoria boolean not null default false;
alter table public.trabajadores drop constraint if exists trabajadores_gestoria_sin_vip;
alter table public.trabajadores drop constraint if exists trabajadores_rol_check;
alter table public.trabajadores add constraint trabajadores_rol_check check (rol in ('directora','encargado','trabajador','externo'));

create or replace function public.es_gestoria() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select acceso_gestoria from public.trabajadores where user_id = auth.uid() and activo), false) $$;

create or replace function public.mi_trabajador_id() returns bigint
language sql stable security definer set search_path = public as
$$ select id from public.trabajadores where user_id = auth.uid() and activo $$;

create or replace function public.equipo()
returns table (id bigint, nombre text, apellidos text, puesto text, zona text, rol text)
language sql stable security definer set search_path = public as $$
  select t.id, t.nombre, t.apellidos, t.puesto, t.zona, t.rol from public.trabajadores t
  where (t.activo and public.mi_trabajador_id() is not null) or public.es_gestoria()
  order by t.nombre
$$;
