-- Festivos extraordinarios: una noche que se paga doble (o x1,5…) o con un plus fijo por persona.
-- Las horas no cambian; el extra va aparte en el contador y en el cierre de nóminas.
create table if not exists public.festivos (
  fecha date primary key,              -- noche en la que empieza el turno
  nombre text not null,
  tipo text not null default 'multiplicador' check (tipo in ('multiplicador', 'fijo')),
  valor numeric(10,2) not null check (valor > 0), -- 2 = doble · o € por persona si es fijo
  created_at timestamptz not null default now()
);
alter table public.festivos enable row level security;
create policy fe_sel on public.festivos for select to authenticated using (true);
create policy fe_ins on public.festivos for insert to authenticated with check (public.puede_editar_fichajes());
create policy fe_upd on public.festivos for update to authenticated using (public.puede_editar_fichajes()) with check (public.puede_editar_fichajes());
create policy fe_del on public.festivos for delete to authenticated using (public.puede_editar_fichajes());

-- Ajuste por persona: null = se aplica el festivo; un número = plus en € para ese turno (0 = sin plus)
alter table public.fichajes add column if not exists plus_manual numeric(10,2);

create or replace function public.noche_de(ts timestamptz) returns date
language sql immutable as $$ select ((ts at time zone 'Europe/Madrid') - interval '10 hours')::date $$;

create or replace function public.plus_festivo(f public.fichajes, t public.trabajadores) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when f.plus_manual is not null then f.plus_manual
    when f.salida is null or fe.fecha is null then 0
    when fe.tipo = 'fijo' then fe.valor
    else round((fe.valor - 1) * case t.tipo_pago
      when 'hora' then extract(epoch from (f.salida - f.entrada)) / 3600 * t.precio
      when 'sesion' then coalesce(f.sesiones, 1) * t.precio
      else 0 end, 2) end
  from (select 1) x left join festivos fe on fe.fecha = public.noche_de(f.entrada)
$$;

alter table public.nomina_lineas add column if not exists plus_festivo numeric(12,2) not null default 0;
alter table public.nomina_lineas drop column total;
alter table public.nomina_lineas add column total numeric(12,2) generated always as (importe + extras + plus_festivo) stored;

create or replace function public.cerrar_nominas(p_mes date) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; m date := date_trunc('month', p_mes)::date;
begin
  if not public.es_admin() then raise exception 'Solo la directora puede cerrar nóminas'; end if;
  insert into periodos_nomina(mes) values (m) on conflict (mes) do update set mes = excluded.mes returning id into pid;
  if (select cerrado from periodos_nomina where id = pid) then raise exception 'Ese mes ya está cerrado'; end if;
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

-- Cada persona puede tener su propia tarifa esa noche (fin de año: unos x2, otros x1,7…).
-- Prioridad: ajuste en el fichaje > tarifa de la persona > tarifa general del festivo (1 = normal).
create table if not exists public.festivo_tarifas (
  fecha date not null references public.festivos(fecha) on delete cascade,
  trabajador_id bigint not null references public.trabajadores(id) on delete cascade,
  tipo text not null check (tipo in ('multiplicador', 'fijo')),
  valor numeric(10,2) not null check (valor >= 0),
  primary key (fecha, trabajador_id)
);
alter table public.festivo_tarifas enable row level security;
create policy ft_sel on public.festivo_tarifas for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_admin() or public.puede_editar_fichajes() or public.es_gestoria());
create policy ft_ins on public.festivo_tarifas for insert to authenticated with check (public.puede_editar_fichajes());
create policy ft_upd on public.festivo_tarifas for update to authenticated using (public.puede_editar_fichajes()) with check (public.puede_editar_fichajes());
create policy ft_del on public.festivo_tarifas for delete to authenticated using (public.puede_editar_fichajes());

create or replace function public.plus_festivo(f public.fichajes, t public.trabajadores) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when f.plus_manual is not null then f.plus_manual
    when f.salida is null or fe.fecha is null then 0
    when coalesce(ft.tipo, fe.tipo) = 'fijo' then coalesce(ft.valor, fe.valor)
    else round((coalesce(ft.valor, fe.valor) - 1) * case t.tipo_pago
      when 'hora' then extract(epoch from (f.salida - f.entrada)) / 3600 * t.precio
      when 'sesion' then coalesce(f.sesiones, 1) * t.precio
      else 0 end, 2) end
  from (select 1) x
  left join festivos fe on fe.fecha = public.noche_de(f.entrada)
  left join festivo_tarifas ft on ft.fecha = fe.fecha and ft.trabajador_id = t.id
$$;
