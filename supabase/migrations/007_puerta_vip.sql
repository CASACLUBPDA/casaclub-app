-- Puerta VIP: cualquier persona del equipo puede marcar mesas entradas, cobros en puerta y walk-ins de la noche
alter table public.reservas
  add column if not exists entrada_en timestamptz,
  add column if not exists pago_puerta_efectivo numeric(10,2) not null default 0,
  add column if not exists pago_puerta_visa numeric(10,2) not null default 0,
  add column if not exists walk_in boolean not null default false,
  add column if not exists puerta_por text;

-- La "noche" de trabajo: hasta las 10:00 cuenta como la noche anterior
create or replace function public.fecha_noche() returns date language sql stable as $$
  select ((now() at time zone 'Europe/Madrid') - interval '10 hours')::date
$$;

drop policy if exists r_puerta_sel on public.reservas;
create policy r_puerta_sel on public.reservas for select to authenticated
  using (public.mi_trabajador_id() is not null and fecha = public.fecha_noche());

-- Los mapas y precios de mesas los puede ver todo el equipo (para la puerta)
drop policy if exists m_sel on public.mesas;
create policy m_sel on public.mesas for select to authenticated using (public.mi_trabajador_id() is not null);
drop policy if exists t_sel on public.tarifas;
create policy t_sel on public.tarifas for select to authenticated using (public.mi_trabajador_id() is not null);

create or replace function public.puerta_marcar(p_id bigint, p_entrada boolean, p_efectivo numeric, p_visa numeric)
returns void language plpgsql security definer set search_path = public as $$
declare quien text;
begin
  select trim(nombre || ' ' || coalesce(apellidos, '')) into quien from public.trabajadores where id = public.mi_trabajador_id() and activo;
  if quien is null then raise exception 'Sin permiso'; end if;
  update public.reservas set
    entrada_en = case when p_entrada then coalesce(entrada_en, now()) else null end,
    estado = case when p_entrada then 'llegada' when estado = 'llegada' then 'confirmada' else estado end,
    pago_puerta_efectivo = greatest(coalesce(p_efectivo, 0), 0),
    pago_puerta_visa = greatest(coalesce(p_visa, 0), 0),
    puerta_por = quien
  where id = p_id and (fecha = public.fecha_noche() or public.tiene_vip());
  if not found then raise exception 'Solo se pueden marcar las reservas de esta noche'; end if;
end $$;

-- Walk-ins: solo hostess, VIP manager y dirección/subdirección
create or replace function public.puede_walkin() returns boolean language sql stable security definer set search_path = public as $$
  select public.es_vip_manager() or coalesce((select puesto ilike '%host%' from public.trabajadores where user_id = auth.uid() and activo), false)
$$;
revoke execute on function public.puede_walkin() from public, anon;
grant execute on function public.puede_walkin() to authenticated;

create or replace function public.puerta_walkin(p_mesa text, p_nombre text, p_personas int, p_efectivo numeric, p_visa numeric, p_telefono text default null, p_notas text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare quien text; ev public.eventos; nid bigint; tid bigint;
begin
  select trim(nombre || ' ' || coalesce(apellidos, '')) into quien from public.trabajadores where id = public.mi_trabajador_id() and activo;
  if quien is null then raise exception 'Sin permiso'; end if;
  if not public.puede_walkin() then raise exception 'Solo hostess, VIP manager o dirección pueden añadir walk-ins'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Pon un nombre'; end if;
  if p_mesa is not null and exists (select 1 from public.reservas where fecha = public.fecha_noche() and mesa = p_mesa and estado <> 'cancelada') then
    raise exception 'La mesa % ya está reservada esta noche', p_mesa;
  end if;
  select * into ev from public.eventos where fecha = public.fecha_noche() order by id limit 1;
  select tarifa_id into tid from public.mesas where codigo = p_mesa and tarifa_id = coalesce(ev.tarifa_id, tarifa_id) limit 1;
  insert into public.reservas (fecha, evento_id, tarifa_id, mesa, nombre, telefono, personas, importe, pago_previo, estado, notas, created_by,
    entrada_en, pago_puerta_efectivo, pago_puerta_visa, walk_in, puerta_por)
  values (public.fecha_noche(), ev.id, coalesce(ev.tarifa_id, tid), nullif(p_mesa, ''), trim(p_nombre), p_telefono, p_personas,
    coalesce(p_efectivo, 0) + coalesce(p_visa, 0), 0, 'llegada', p_notas, quien, now(), coalesce(p_efectivo, 0), coalesce(p_visa, 0), true, quien)
  returning id into nid;
  return nid;
end $$;

revoke execute on function public.puerta_marcar(bigint, boolean, numeric, numeric), public.puerta_walkin(text, text, int, numeric, numeric, text, text) from public, anon;
grant execute on function public.puerta_marcar(bigint, boolean, numeric, numeric), public.puerta_walkin(text, text, int, numeric, numeric, text, text) to authenticated;
