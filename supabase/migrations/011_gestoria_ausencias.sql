-- Acceso de la gestoría (solo lectura) y apartado de bajas, justificantes y ausencias

-- ===== Rol gestoría =====
alter table public.trabajadores drop constraint if exists trabajadores_rol_check;
alter table public.trabajadores add constraint trabajadores_rol_check check (rol in ('directora','encargado','trabajador','externo','gestoria'));
alter table public.trabajadores drop constraint if exists trabajadores_gestoria_sin_vip;
alter table public.trabajadores add constraint trabajadores_gestoria_sin_vip check (rol <> 'gestoria' or (not acceso_vip and not gestion_vip));

create or replace function public.es_gestoria() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.mi_rol() = 'gestoria', false) $$;
revoke execute on function public.es_gestoria() from public, anon;
grant execute on function public.es_gestoria() to authenticated;

-- La gestoría no es personal: para ella esta función devuelve null, así que queda fuera de todo
-- lo que ve "cualquier trabajador" (reservas, puerta, tablón, fichar…). Solo ve lo que se le abre aquí abajo.
create or replace function public.mi_trabajador_id() returns bigint
language sql stable security definer set search_path = public as
$$ select id from public.trabajadores where user_id = auth.uid() and activo and rol <> 'gestoria' $$;

create policy f_sel_gestoria on public.fichajes for select to authenticated using (public.es_gestoria());
create policy h_sel_gestoria on public.horarios for select to authenticated using (public.es_gestoria());
create policy ev_sel_gestoria on public.eventos for select to authenticated using (public.es_gestoria());

-- La gestoría ve los nombres de todos (también de quien ya no está, por los fichajes antiguos), sin tarifas ni datos privados
create or replace function public.equipo()
returns table (id bigint, nombre text, apellidos text, puesto text, zona text, rol text)
language sql stable security definer set search_path = public as $$
  select t.id, t.nombre, t.apellidos, t.puesto, t.zona, t.rol from public.trabajadores t
  where t.rol <> 'gestoria' and ((t.activo and public.mi_trabajador_id() is not null) or public.es_gestoria())
  order by t.nombre
$$;

-- El cierre de nóminas no incluye a la gestoría
create or replace function public.cerrar_nominas(p_mes date) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; m date := date_trunc('month', p_mes)::date;
begin
  if not public.es_admin() then raise exception 'Solo la directora puede cerrar nóminas'; end if;
  insert into periodos_nomina(mes) values (m) on conflict (mes) do update set mes = excluded.mes returning id into pid;
  if (select cerrado from periodos_nomina where id = pid) then raise exception 'Ese mes ya está cerrado'; end if;
  update fichajes set periodo_id = pid where periodo_id is null and salida is not null
    and entrada < (m + interval '1 month' + interval '12 hours');
  insert into nomina_lineas(periodo_id, trabajador_id, nombre, tipo_pago, precio, horas, sesiones, importe)
  select pid, t.id, t.nombre || coalesce(' ' || t.apellidos, ''), t.tipo_pago, t.precio,
         round(coalesce(sum(extract(epoch from (f.salida - f.entrada))/3600), 0)::numeric, 2),
         coalesce(sum(f.sesiones), 0),
         case t.tipo_pago
           when 'hora' then round(coalesce(sum(extract(epoch from (f.salida - f.entrada))/3600), 0)::numeric * t.precio, 2)
           when 'sesion' then round(coalesce(sum(f.sesiones), 0) * t.precio, 2)
           else t.precio end
  from trabajadores t
  left join fichajes f on f.trabajador_id = t.id and f.periodo_id = pid
  where t.activo and t.rol not in ('externo','gestoria') and (f.id is not null or t.tipo_pago = 'mensual')
  group by t.id;
  update periodos_nomina set cerrado = true, cerrado_en = now() where id = pid;
  return pid;
end $$;

-- ===== Bajas, justificantes y ausencias =====
create table public.ausencias (
  id bigint generated always as identity primary key,
  trabajador_id bigint not null references public.trabajadores(id) on delete cascade,
  tipo text not null check (tipo in ('baja_medica','justificante_medico','ausencia')),
  desde date not null,
  hasta date,                -- null = baja abierta, sin fecha de alta
  nota text,
  archivo text,              -- ruta en el bucket privado "ausencias": <trabajador_id>/...
  created_at timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  check (archivo is null or archivo like trabajador_id || '/%')
);
create index on public.ausencias (trabajador_id, desde);
alter table public.ausencias enable row level security;
-- Lo ven la propia persona, dirección y la gestoría. Los encargados no.
create policy au_sel on public.ausencias for select to authenticated
  using (trabajador_id = public.mi_trabajador_id() or public.es_admin() or public.es_gestoria());
create policy au_ins on public.ausencias for insert to authenticated
  with check (trabajador_id = public.mi_trabajador_id() and public.mi_rol() <> 'externo');
create policy au_all on public.ausencias for all to authenticated using (public.es_admin()) with check (public.es_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ausencias', 'ausencias', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;
create policy "ausencias ver" on storage.objects for select to authenticated
  using (bucket_id = 'ausencias' and (public.es_admin() or public.es_gestoria() or (storage.foldername(name))[1] = public.mi_trabajador_id()::text));
create policy "ausencias subir propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'ausencias' and public.mi_rol() <> 'externo' and (storage.foldername(name))[1] = public.mi_trabajador_id()::text);
create policy "ausencias direccion" on storage.objects for all to authenticated
  using (bucket_id = 'ausencias' and public.es_admin()) with check (bucket_id = 'ausencias' and public.es_admin());
