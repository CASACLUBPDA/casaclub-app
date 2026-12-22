-- 5) Cambios de turno entre trabajadores: propone uno, acepta el compañero, aprueba dirección
create table if not exists public.cambios_turno (
  id bigint generated always as identity primary key,
  horario_id bigint not null references public.horarios(id) on delete cascade,      -- turno de quien pide
  solicitante_id bigint not null references public.trabajadores(id) on delete cascade,
  companero_id bigint not null references public.trabajadores(id) on delete cascade,
  horario_companero_id bigint references public.horarios(id) on delete cascade,     -- null = el compañero solo cubre, sin dar turno a cambio
  estado text not null default 'companero' check (estado in ('companero', 'direccion', 'aprobado', 'rechazado', 'cancelado')),
  nota text, respuesta text,
  resuelto_por bigint references public.trabajadores(id) on delete set null,
  created_at timestamptz not null default now(), resuelto_en timestamptz
);
alter table public.cambios_turno enable row level security;
create policy ct_sel on public.cambios_turno for select to authenticated using (solicitante_id = public.mi_trabajador_id() or companero_id = public.mi_trabajador_id() or public.es_gestor());

create or replace function public.cambio_proponer(p_horario bigint, p_companero bigint, p_horario_companero bigint default null, p_nota text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare yo bigint := public.mi_trabajador_id(); r bigint;
begin
  if not exists (select 1 from horarios where id = p_horario and trabajador_id = yo and publicado and fecha >= (now() at time zone 'Europe/Madrid')::date) then raise exception 'Solo puedes cambiar tus turnos publicados que aún no han pasado'; end if;
  if p_companero = yo or not exists (select 1 from trabajadores where id = p_companero and activo and rol <> 'externo') then raise exception 'Elige un compañero'; end if;
  if p_horario_companero is not null and not exists (select 1 from horarios where id = p_horario_companero and trabajador_id = p_companero and publicado) then raise exception 'Ese turno no es del compañero'; end if;
  if exists (select 1 from cambios_turno where horario_id = p_horario and estado in ('companero', 'direccion')) then raise exception 'Ya hay un cambio pendiente para ese turno'; end if;
  insert into cambios_turno(horario_id, solicitante_id, companero_id, horario_companero_id, nota) values (p_horario, yo, p_companero, p_horario_companero, nullif(trim(coalesce(p_nota, '')), '')) returning id into r;
  return r;
end $$;

create or replace function public.cambio_responder(p_id bigint, p_acepta boolean, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c cambios_turno; yo bigint := public.mi_trabajador_id();
begin
  select * into c from cambios_turno where id = p_id for update;
  if c.id is null then raise exception 'No existe'; end if;
  if c.estado = 'companero' and c.companero_id = yo then
    update cambios_turno set estado = case when p_acepta then 'direccion' else 'rechazado' end, respuesta = nullif(trim(coalesce(p_nota, '')), ''), resuelto_en = case when p_acepta then null else now() end where id = p_id;
  elsif c.estado in ('companero', 'direccion') and c.solicitante_id = yo and not p_acepta then
    update cambios_turno set estado = 'cancelado', resuelto_en = now() where id = p_id;
  elsif c.estado = 'direccion' and public.puede_editar_fichajes() then
    if p_acepta then
      update horarios set trabajador_id = c.companero_id where id = c.horario_id;
      if c.horario_companero_id is not null then update horarios set trabajador_id = c.solicitante_id where id = c.horario_companero_id; end if;
    end if;
    update cambios_turno set estado = case when p_acepta then 'aprobado' else 'rechazado' end, respuesta = coalesce(nullif(trim(coalesce(p_nota, '')), ''), respuesta), resuelto_por = yo, resuelto_en = now() where id = p_id;
  else
    raise exception 'No puedes responder a este cambio';
  end if;
end $$;

-- 6) Solicitud de ausencias (no hay vacaciones: son fijos discontinuos). Bajas y justificantes médicos no se aprueban.
alter table public.ausencias add column if not exists estado text check (estado in ('pendiente', 'aprobada', 'rechazada'));
alter table public.ausencias add column if not exists respuesta text;
alter table public.ausencias add column if not exists resuelto_por bigint references public.trabajadores(id) on delete set null;
alter table public.ausencias add column if not exists resuelto_en timestamptz;
update public.ausencias set estado = 'aprobada' where tipo = 'ausencia' and estado is null;

create or replace function public.ausencia_estado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.estado := case when new.tipo <> 'ausencia' then null when public.puede_editar_fichajes() then 'aprobada' else 'pendiente' end;
  elsif new.estado is distinct from old.estado or new.respuesta is distinct from old.respuesta then
    if not public.puede_editar_fichajes() then raise exception 'Solo Marina o Marta pueden aprobar o rechazar ausencias'; end if;
  end if;
  return new;
end $$;
drop trigger if exists t_ausencia_estado on public.ausencias;
create trigger t_ausencia_estado before insert or update on public.ausencias for each row execute function public.ausencia_estado();

create or replace function public.ausencia_resolver(p_id bigint, p_aprobar boolean, p_respuesta text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.puede_editar_fichajes() then raise exception 'Solo Marina o Marta pueden aprobar o rechazar ausencias'; end if;
  update ausencias set estado = case when p_aprobar then 'aprobada' else 'rechazada' end, respuesta = nullif(trim(coalesce(p_respuesta, '')), ''),
    resuelto_por = public.mi_trabajador_id(), resuelto_en = now()
  where id = p_id and tipo = 'ausencia';
  if not found then raise exception 'No existe esa solicitud'; end if;
end $$;

-- Quien pide puede retirar su solicitud mientras esté pendiente
drop policy if exists au_del_propia on public.ausencias;
create policy au_del_propia on public.ausencias for delete to authenticated using (trabajador_id = public.mi_trabajador_id() and estado = 'pendiente');

-- 7) Salida sin fichar
alter table public.avisos_ajustes add column if not exists minutos_salida int not null default 60;
create table if not exists public.avisos_salida (fichaje_id bigint primary key references public.fichajes(id) on delete cascade, en timestamptz not null default now());
alter table public.avisos_salida enable row level security;

-- Hora a la que debería haber salido: fin del turno, si no cierre de la fiesta, si no las 07:00; más el margen
create or replace function public.limite_salida(f public.fichajes, p_margen int) returns timestamptz
language sql stable security definer set search_path = public as $$
  select ((public.noche_de(f.entrada) + case when x.t < '12:00' then 1 else 0 end) + x.t) at time zone 'Europe/Madrid' + make_interval(mins => p_margen)
  from (select coalesce(
    (select h.hora_fin from horarios h where h.trabajador_id = f.trabajador_id and h.fecha = public.noche_de(f.entrada) and h.hora_fin is not null order by h.hora_fin desc limit 1),
    (select e.hora_cierre from eventos e where e.fecha = public.noche_de(f.entrada) and e.hora_cierre is not null order by e.hora_cierre desc limit 1),
    time '07:00') as t) x
$$;

create or replace function public.salidas_pendientes() returns table(fichaje_id bigint, trabajador_id bigint, trabajador text, entrada timestamptz, limite timestamptz, avisado boolean)
language sql stable security definer set search_path = public as $$
  select f.id, t.id, trim(t.nombre || ' ' || coalesce(t.apellidos, '')), f.entrada, public.limite_salida(f, a.minutos_salida),
         exists (select 1 from avisos_salida s where s.fichaje_id = f.id)
  from fichajes f join trabajadores t on t.id = f.trabajador_id cross join avisos_ajustes a
  where a.id = 1 and f.salida is null and now() > public.limite_salida(f, a.minutos_salida)
    and (auth.uid() is null or public.es_admin() or public.puede_editar_fichajes() or f.trabajador_id = public.mi_trabajador_id())
$$;

-- Margen de la alerta de salida (se ajusta en la pantalla Avisos)
create or replace function public.margen_salida() returns int
language sql stable security definer set search_path = public as $$ select minutos_salida from avisos_ajustes where id = 1 and public.es_admin() $$;
create or replace function public.margen_salida_guardar(p_min int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo dirección'; end if;
  update avisos_ajustes set minutos_salida = greatest(0, least(p_min, 600)) where id = 1;
end $$;

-- 8) Recuento de stock cuando haga falta preparar pedidos (sin precios). Lo hace quien tenga permiso (Ebert)
-- y lo envía a dirección (Marina lleva los pedidos), que lo ve como recibido.
alter table public.trabajadores add column if not exists hace_recuento boolean not null default false;
update public.trabajadores set hace_recuento = true where id = 38;
create or replace function public.puede_recuento() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select hace_recuento and activo from trabajadores where user_id = auth.uid() limit 1), false)
$$;
create or replace function public.proteger_hace_recuento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.hace_recuento is distinct from coalesce(case when tg_op = 'UPDATE' then old.hace_recuento end, false)
     and not public.puede_editar_fichajes() then
    raise exception 'Solo Marina o Marta pueden dar el permiso de recuento';
  end if;
  return new;
end $$;
drop trigger if exists t_proteger_hace_recuento on public.trabajadores;
create trigger t_proteger_hace_recuento before insert or update on public.trabajadores for each row execute function public.proteger_hace_recuento();

create table if not exists public.recuentos (
  id bigint generated always as identity primary key,
  trabajador_id bigint references public.trabajadores(id) on delete set null,
  nombre text, nota text,
  estado text not null default 'borrador' check (estado in ('borrador', 'enviado', 'recibido')),
  creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now(),
  enviado_en timestamptz, recibido_en timestamptz
);
create table if not exists public.recuento_items (
  recuento_id bigint not null references public.recuentos(id) on delete cascade,
  producto_id bigint not null references public.productos(id) on delete cascade,
  cantidad numeric(10,2) not null check (cantidad >= 0),
  unidad text not null default 'botellas',
  primary key (recuento_id, producto_id, unidad)
);
alter table public.recuentos enable row level security;
alter table public.recuento_items enable row level security;
create policy rc_sel on public.recuentos for select to authenticated using (public.es_gestor() or public.puede_recuento());
create policy rci_sel on public.recuento_items for select to authenticated using (exists (select 1 from recuentos r where r.id = recuento_id));

-- Guarda (a medias o completo) y, si p_enviar, lo manda a dirección
create or replace function public.recuento_guardar(p_id bigint, p_items jsonb, p_nota text default null, p_enviar boolean default false) returns bigint
language plpgsql security definer set search_path = public as $$
declare yo bigint := public.mi_trabajador_id(); rid bigint; nom text;
begin
  if not (public.puede_recuento() or public.es_gestor()) then raise exception 'No tienes permiso para hacer recuentos'; end if;
  select trim(nombre || ' ' || coalesce(apellidos, '')) into nom from trabajadores where id = yo;
  if p_id is null then
    insert into recuentos(trabajador_id, nombre, nota) values (yo, nom, nullif(trim(coalesce(p_nota, '')), '')) returning id into rid;
  else
    update recuentos set nota = nullif(trim(coalesce(p_nota, '')), ''), actualizado_en = now(), trabajador_id = yo, nombre = nom
    where id = p_id and estado = 'borrador' returning id into rid;
    if rid is null then raise exception 'Ese recuento ya se envió'; end if;
  end if;
  delete from recuento_items where recuento_id = rid;
  insert into recuento_items(recuento_id, producto_id, cantidad, unidad)
  select rid, (x->>'producto_id')::bigint, (x->>'cantidad')::numeric, coalesce(x->>'unidad', 'botellas')
  from jsonb_array_elements(p_items) x where (x->>'cantidad')::numeric > 0;
  if p_enviar then update recuentos set estado = 'enviado', enviado_en = now() where id = rid; end if;
  return rid;
end $$;

create or replace function public.recuento_recibido(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo dirección'; end if;
  update recuentos set estado = 'recibido', recibido_en = now() where id = p_id and estado = 'enviado';
end $$;
