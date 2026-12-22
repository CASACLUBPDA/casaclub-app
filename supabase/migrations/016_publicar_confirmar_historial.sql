-- 1) Horarios en borrador: los trabajadores y la gestoría solo ven los publicados
alter table public.horarios add column if not exists publicado boolean not null default false;
alter table public.horarios add column if not exists publicado_en timestamptz;
update public.horarios set publicado = true, publicado_en = coalesce(publicado_en, now()) where not publicado;

drop policy if exists h_sel on public.horarios;
create policy h_sel on public.horarios for select to authenticated using (public.mi_trabajador_id() is not null and (publicado or public.es_gestor()));
drop policy if exists h_sel_gestoria on public.horarios;
create policy h_sel_gestoria on public.horarios for select to authenticated using (public.es_gestoria() and publicado);

create or replace function public.publicar_horarios(p_desde date, p_hasta date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.es_gestor() then raise exception 'Solo dirección puede publicar horarios'; end if;
  update horarios set publicado = true, publicado_en = now() where not publicado and fecha between p_desde and p_hasta;
  get diagnostics n = row_count;
  return n;
end $$;

-- Alertas de retraso: solo turnos publicados
create or replace function public.retrasos_pendientes(p_margen integer)
returns table(horario_id bigint, trabajador text, zona text, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, trim(t.nombre || ' ' || coalesce(t.apellidos, '')), h.zona,
         (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid'
  from public.horarios h join public.trabajadores t on t.id = h.trabajador_id
  where h.publicado and h.hora_inicio is not null and t.activo
    and h.fecha between (now() at time zone 'Europe/Madrid')::date - 1 and (now() at time zone 'Europe/Madrid')::date
    and (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid' between now() - interval '4 hours' and now() - make_interval(mins => p_margen)
    and not exists (select 1 from public.avisos_retraso a where a.horario_id = h.id)
    and not exists (select 1 from public.fichajes f where f.trabajador_id = h.trabajador_id
                    and f.entrada >= (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid' - interval '3 hours')
$$;

-- 2) Confirmación del turno por el trabajador
alter table public.horarios add column if not exists confirmacion text check (confirmacion in ('si', 'no'));
alter table public.horarios add column if not exists confirmacion_nota text;
alter table public.horarios add column if not exists confirmacion_en timestamptz;

create or replace function public.confirmar_turno(p_id bigint, p_puede boolean, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update horarios set confirmacion = case when p_puede then 'si' else 'no' end,
         confirmacion_nota = nullif(trim(coalesce(p_nota, '')), ''), confirmacion_en = now()
  where id = p_id and publicado and trabajador_id = public.mi_trabajador_id();
  if not found then raise exception 'Ese turno no es tuyo o aún no está publicado'; end if;
end $$;

-- Si cambia el día o la hora de un turno, se vuelve a pedir confirmación
create or replace function public.horario_reconfirmar() returns trigger
language plpgsql as $$
begin
  if new.fecha is distinct from old.fecha or new.hora_inicio is distinct from old.hora_inicio
     or new.hora_fin is distinct from old.hora_fin or new.trabajador_id is distinct from old.trabajador_id then
    new.confirmacion := null; new.confirmacion_nota := null; new.confirmacion_en := null;
  end if;
  return new;
end $$;
drop trigger if exists t_horario_reconfirmar on public.horarios;
create trigger t_horario_reconfirmar before update on public.horarios for each row execute function public.horario_reconfirmar();

-- 3) Historial de fichajes: quién añadió, cambió o borró, cuándo, por qué, antes y después
create table if not exists public.fichajes_historial (
  id bigint generated always as identity primary key,
  fichaje_id bigint,
  trabajador_id bigint,
  accion text not null check (accion in ('alta', 'cambio', 'borrado')),
  antes jsonb, despues jsonb,
  motivo text,
  por_id bigint, por_nombre text,
  en timestamptz not null default now()
);
alter table public.fichajes_historial enable row level security;
-- Solo lectura desde la app (nadie puede insertar, cambiar ni borrar: lo escribe el trigger)
create policy fh_sel on public.fichajes_historial for select to authenticated using (public.es_admin() or public.puede_editar_fichajes() or public.es_gestoria());

create or replace function public.fichajes_auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare origen text := coalesce(current_setting('app.origen', true), ''); yo bigint := public.mi_trabajador_id(); nom text;
begin
  if origen in ('fichar', 'cierre') then return null; end if;   -- fichar normal y cierre de nóminas no se registran
  select trim(nombre || ' ' || coalesce(apellidos, '')) into nom from trabajadores where id = yo;
  insert into fichajes_historial(fichaje_id, trabajador_id, accion, antes, despues, motivo, por_id, por_nombre)
  values (coalesce(new.id, old.id), coalesce(new.trabajador_id, old.trabajador_id),
          case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'borrado' end,
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end,
          nullif(current_setting('app.motivo', true), ''), yo, coalesce(nom, case when auth.uid() is null then 'Sistema' end));
  return null;
end $$;
drop trigger if exists t_fichajes_auditar on public.fichajes;
create trigger t_fichajes_auditar after insert or update or delete on public.fichajes for each row execute function public.fichajes_auditar();

-- Los cambios manuales pasan por esta función, que exige motivo
create or replace function public.fichaje_guardar(p_id bigint, p_datos jsonb, p_motivo text, p_borrar boolean default false) returns bigint
language plpgsql security definer set search_path = public as $$
declare r_id bigint;
begin
  if not public.puede_editar_fichajes() then raise exception 'Solo Marina o Marta pueden cambiar fichajes'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo del cambio'; end if;
  if p_id is not null and exists (select 1 from fichajes where id = p_id and periodo_id is not null) then raise exception 'Ese fichaje es de un mes ya cerrado'; end if;
  perform set_config('app.motivo', trim(p_motivo), true);
  if p_borrar then
    delete from fichajes where id = p_id returning id into r_id;
  elsif p_id is null then
    insert into fichajes(trabajador_id, entrada, salida, sesiones, nota, manual, plus_manual, atrasado)
    values ((p_datos->>'trabajador_id')::bigint, (p_datos->>'entrada')::timestamptz, (p_datos->>'salida')::timestamptz,
            coalesce((p_datos->>'sesiones')::numeric, 1), p_datos->>'nota', true, (p_datos->>'plus_manual')::numeric, coalesce((p_datos->>'atrasado')::boolean, false))
    returning id into r_id;
  else
    update fichajes set trabajador_id = (p_datos->>'trabajador_id')::bigint, entrada = (p_datos->>'entrada')::timestamptz,
      salida = (p_datos->>'salida')::timestamptz, sesiones = coalesce((p_datos->>'sesiones')::numeric, 1), nota = p_datos->>'nota',
      manual = true, plus_manual = (p_datos->>'plus_manual')::numeric
    where id = p_id returning id into r_id;
  end if;
  if r_id is null then raise exception 'No se ha encontrado el fichaje'; end if;
  return r_id;
end $$;

-- Sin escritura directa: todo cambio manual pasa por fichaje_guardar (con motivo e historial)
drop policy if exists f_ins on public.fichajes;
drop policy if exists f_upd on public.fichajes;
drop policy if exists f_del on public.fichajes;

create or replace function public.fichar_entrada(p_nota text default null) returns public.fichajes
language plpgsql security definer set search_path = public as $$
declare t bigint := public.mi_trabajador_id(); r public.fichajes;
begin
  if t is null then raise exception 'No tienes ficha de trabajador activa'; end if;
  if exists (select 1 from fichajes where trabajador_id = t and salida is null) then
    raise exception 'Ya tienes un fichaje abierto. Ficha la salida primero.'; end if;
  perform set_config('app.origen', 'fichar', true);
  insert into fichajes(trabajador_id, entrada, nota) values (t, now(), p_nota) returning * into r;
  return r;
end $$;

create or replace function public.fichar_salida() returns public.fichajes
language plpgsql security definer set search_path = public as $$
declare t bigint := public.mi_trabajador_id(); r public.fichajes;
begin
  if t is null then raise exception 'No tienes ficha de trabajador activa'; end if;
  perform set_config('app.origen', 'fichar', true);
  update fichajes set salida = now() where id = (select id from fichajes where trabajador_id = t and salida is null order by entrada desc limit 1)
  returning * into r;
  if r.id is null then raise exception 'No tienes ningún fichaje abierto'; end if;
  return r;
end $$;

-- El cierre de nóminas no ensucia el historial
create or replace function public.cerrar_nominas(p_mes date) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; m date := date_trunc('month', p_mes)::date;
begin
  if not public.es_admin() then raise exception 'Solo la directora puede cerrar nóminas'; end if;
  insert into periodos_nomina(mes) values (m) on conflict (mes) do update set mes = excluded.mes returning id into pid;
  if (select cerrado from periodos_nomina where id = pid) then raise exception 'Ese mes ya está cerrado'; end if;
  perform set_config('app.origen', 'cierre', true);
  update fichajes set periodo_id = pid where periodo_id is null and salida is not null
    and entrada < (m + interval '1 month' + interval '12 hours');
  insert into nomina_lineas(periodo_id, trabajador_id, nombre, tipo_pago, precio, horas, sesiones, importe, plus_festivo)
  select pid, t.id, t.nombre || coalesce(' ' || t.apellidos, ''), t.tipo_pago, t.precio,
         round(coalesce(sum(extract(epoch from (f.salida - f.entrada))/3600), 0)::numeric, 2),
         coalesce(sum(f.sesiones), 0),
         case t.tipo_pago
           when 'hora' then round(coalesce(sum(extract(epoch from (f.salida - f.entrada))/3600), 0)::numeric * t.precio, 2)
           when 'sesion' then round(coalesce(sum(f.sesiones), 0) * t.precio, 2)
           else t.precio end,
         coalesce(sum(public.plus_festivo(f, t)) filter (where f.id is not null), 0)
  from trabajadores t
  left join fichajes f on f.trabajador_id = t.id and f.periodo_id = pid
  where t.activo and t.rol not in ('externo','gestoria') and (f.id is not null or t.tipo_pago = 'mensual')
  group by t.id;
  update periodos_nomina set cerrado = true, cerrado_en = now() where id = pid;
  return pid;
end $$;
