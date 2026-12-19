-- ===== Casa Club: esquema =====
create table public.trabajadores (
  id bigint generated always as identity primary key,
  user_id uuid unique references auth.users(id) on delete set null,
  nombre text not null,
  apellidos text,
  email text,
  telefono text,
  puesto text,
  categoria text,            -- Camareros, Office, Seguridad, RRPP, Marketing, DJ, Dirección, Limpieza...
  zona text,                 -- Barra 1, Barra 2, VIP, ...
  rol text not null default 'trabajador' check (rol in ('directora','encargado','trabajador','externo')),
  empresa text,              -- null = Casa Club; si es externo, nombre de la empresa
  tipo_pago text not null default 'hora' check (tipo_pago in ('hora','sesion','mensual')),
  precio numeric(10,2) not null default 0,
  acceso_vip boolean not null default false,
  activo boolean not null default true,
  notas text,
  created_at timestamptz not null default now()
);
create table public.trabajadores_privado (
  trabajador_id bigint primary key references public.trabajadores(id) on delete cascade,
  dni text, num_ss text, iban text
);

-- helpers
create or replace function public.mi_trabajador_id() returns bigint
language sql stable security definer set search_path = public as
$$ select id from public.trabajadores where user_id = auth.uid() and activo $$;
create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as
$$ select rol from public.trabajadores where user_id = auth.uid() and activo $$;
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.mi_rol() = 'directora', false) $$;
create or replace function public.es_gestor() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.mi_rol() in ('directora','encargado'), false) $$;
create or replace function public.tiene_vip() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select acceso_vip from public.trabajadores where user_id = auth.uid() and activo), false) or public.es_gestor() $$;

create table public.eventos (
  id bigint generated always as identity primary key,
  fecha date not null,
  nombre text not null,
  tipo text not null default 'noche' check (tipo in ('noche','tardeo','especial')),
  hora_apertura time, hora_cierre time,
  artistas text, descripcion text, cartel_url text,
  tarifa_id bigint,
  created_at timestamptz not null default now()
);

create table public.horarios (
  id bigint generated always as identity primary key,
  fecha date not null,
  trabajador_id bigint not null references public.trabajadores(id) on delete cascade,
  hora_inicio time, hora_fin time,
  zona text, evento_id bigint references public.eventos(id) on delete set null,
  nota text
);

create table public.periodos_nomina (
  id bigint generated always as identity primary key,
  mes date not null unique,
  cerrado boolean not null default false,
  cerrado_en timestamptz
);

create table public.fichajes (
  id bigint generated always as identity primary key,
  trabajador_id bigint not null references public.trabajadores(id) on delete cascade,
  entrada timestamptz not null default now(),
  salida timestamptz,
  sesiones numeric(5,2) not null default 1,
  nota text,
  periodo_id bigint references public.periodos_nomina(id) on delete set null,
  manual boolean not null default false
);
create index on public.fichajes (trabajador_id, entrada);

create table public.nomina_lineas (
  id bigint generated always as identity primary key,
  periodo_id bigint not null references public.periodos_nomina(id) on delete cascade,
  trabajador_id bigint references public.trabajadores(id) on delete set null,
  nombre text,
  tipo_pago text, precio numeric(10,2),
  horas numeric(10,2) not null default 0,
  sesiones numeric(10,2) not null default 0,
  importe numeric(12,2) not null default 0,
  extras numeric(12,2) not null default 0,
  total numeric(12,2) generated always as (importe + extras) stored
);

create table public.nominas_docs (
  id bigint generated always as identity primary key,
  trabajador_id bigint not null references public.trabajadores(id) on delete cascade,
  mes date not null,
  archivo text not null,
  enviado_en timestamptz,
  created_at timestamptz not null default now()
);

create table public.cierres (
  id bigint generated always as identity primary key,
  fecha date not null,
  evento_id bigint references public.eventos(id) on delete set null,
  nombre text,
  pax integer,
  notas text,
  created_at timestamptz not null default now()
);
create table public.cierre_lineas (
  id bigint generated always as identity primary key,
  cierre_id bigint not null references public.cierres(id) on delete cascade,
  punto_venta text not null,
  efectivo numeric(12,2) not null default 0,
  preventa numeric(12,2) not null default 0,
  visas numeric(12,2) not null default 0,
  sistema numeric(12,2),         -- lo que marca Papillon / TPV
  total numeric(12,2) generated always as (efectivo + preventa + visas) stored
);
create table public.cierre_gastos (
  id bigint generated always as identity primary key,
  cierre_id bigint not null references public.cierres(id) on delete cascade,
  concepto text, importe numeric(12,2) not null default 0
);

create table public.facturas_externas (
  id bigint generated always as identity primary key,
  fecha date not null,
  empresa text not null,
  categoria text not null default 'seguridad', -- seguridad, limpieza, otros
  concepto text,
  importe numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table public.anuncios (
  id bigint generated always as identity primary key,
  titulo text not null, cuerpo text,
  fijado boolean not null default false,
  autor text,
  created_at timestamptz not null default now()
);

create table public.productos (
  id bigint generated always as identity primary key,
  nombre text not null, categoria text
);
create table public.pedidos (
  id bigint generated always as identity primary key,
  zona text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','preparando','entregado','cancelado')),
  solicitante_id bigint references public.trabajadores(id) on delete set null,
  solicitante_nombre text,
  nota text,
  created_at timestamptz not null default now(),
  actualizado_en timestamptz
);
create table public.pedido_items (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos(id) on delete cascade,
  producto text not null, cantidad numeric(8,2) not null default 1, unidad text
);

create table public.tarifas (
  id bigint generated always as identity primary key,
  nombre text not null,
  imagen text,
  descripcion text,
  activa boolean not null default true
);
alter table public.eventos add constraint eventos_tarifa_fk foreign key (tarifa_id) references public.tarifas(id) on delete set null;
create table public.mesas (
  id bigint generated always as identity primary key,
  tarifa_id bigint not null references public.tarifas(id) on delete cascade,
  codigo text not null,
  precio numeric(10,2) not null default 0,
  x numeric(6,3), y numeric(6,3),
  unique (tarifa_id, codigo)
);

create table public.promotores (
  id bigint generated always as identity primary key,
  nombre text not null,
  contacto text, telefono text, email text,
  condiciones text,
  pago_lista numeric(10,2) not null default 0,    -- € por persona en lista
  pago_entrada numeric(10,2) not null default 0,  -- € por entrada vendida
  porcentaje_mesa numeric(5,2) not null default 0,-- % sobre el gasto de mesa
  fijo_mensual numeric(10,2) not null default 0,
  activo boolean not null default true
);
create table public.promotor_registros (
  id bigint generated always as identity primary key,
  promotor_id bigint not null references public.promotores(id) on delete cascade,
  fecha date not null,
  evento_id bigint references public.eventos(id) on delete set null,
  tipo text not null check (tipo in ('lista','entrada','mesa')),
  cantidad integer not null default 0,
  importe numeric(12,2) not null default 0,
  nota text
);

create table public.reservas (
  id bigint generated always as identity primary key,
  fecha date not null,
  evento_id bigint references public.eventos(id) on delete set null,
  tarifa_id bigint references public.tarifas(id) on delete set null,
  mesa text,
  nombre text not null,
  telefono text,
  personas integer,
  importe numeric(10,2),
  pago_previo numeric(10,2) not null default 0,
  metodo_pago text,
  promotor_id bigint references public.promotores(id) on delete set null,
  estado text not null default 'confirmada' check (estado in ('pendiente','confirmada','llegada','cancelada')),
  notas text,
  created_by text,
  created_at timestamptz not null default now()
);

-- ===== RLS =====
alter table public.trabajadores enable row level security;
alter table public.trabajadores_privado enable row level security;
alter table public.eventos enable row level security;
alter table public.horarios enable row level security;
alter table public.periodos_nomina enable row level security;
alter table public.fichajes enable row level security;
alter table public.nomina_lineas enable row level security;
alter table public.nominas_docs enable row level security;
alter table public.cierres enable row level security;
alter table public.cierre_lineas enable row level security;
alter table public.cierre_gastos enable row level security;
alter table public.facturas_externas enable row level security;
alter table public.anuncios enable row level security;
alter table public.productos enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_items enable row level security;
alter table public.tarifas enable row level security;
alter table public.mesas enable row level security;
alter table public.promotores enable row level security;
alter table public.promotor_registros enable row level security;
alter table public.reservas enable row level security;

-- trabajadores: cada uno ve su ficha; encargados ven todas; solo directora edita
create policy trab_sel on public.trabajadores for select to authenticated using (user_id = auth.uid() or public.es_gestor());
create policy trab_all on public.trabajadores for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy priv_sel on public.trabajadores_privado for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_admin());
create policy priv_all on public.trabajadores_privado for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- tablas que solo gestiona la directora
create policy adm_cierres on public.cierres for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_cl on public.cierre_lineas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_cg on public.cierre_gastos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_fe on public.facturas_externas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_pn on public.periodos_nomina for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_prom on public.promotores for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy adm_promr on public.promotor_registros for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy prom_sel_vip on public.promotores for select to authenticated using (public.tiene_vip());

-- nóminas: cada uno ve lo suyo
create policy nl_sel on public.nomina_lineas for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_admin());
create policy nl_all on public.nomina_lineas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy nd_sel on public.nominas_docs for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_admin());
create policy nd_all on public.nominas_docs for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- fichajes: cada uno ve los suyos (se ficha con funciones), gestores ven todos, directora edita
create policy f_sel on public.fichajes for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_gestor());
create policy f_all on public.fichajes for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- horarios
create policy h_sel on public.horarios for select to authenticated using (trabajador_id = public.mi_trabajador_id() or public.es_gestor());
create policy h_all on public.horarios for all to authenticated using (public.es_gestor()) with check (public.es_gestor());

-- eventos y anuncios: todos leen
create policy ev_sel on public.eventos for select to authenticated using (public.mi_trabajador_id() is not null);
create policy ev_all on public.eventos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy an_sel on public.anuncios for select to authenticated using (public.mi_trabajador_id() is not null);
create policy an_all on public.anuncios for all to authenticated using (public.es_gestor()) with check (public.es_gestor());

-- pedidos: personal propio crea y ve; gestores cambian estado
create policy prod_sel on public.productos for select to authenticated using (public.mi_trabajador_id() is not null);
create policy prod_all on public.productos for all to authenticated using (public.es_gestor()) with check (public.es_gestor());
create policy ped_sel on public.pedidos for select to authenticated using (public.mi_rol() in ('directora','encargado','trabajador'));
create policy ped_ins on public.pedidos for insert to authenticated with check (public.mi_rol() in ('directora','encargado','trabajador') and solicitante_id = public.mi_trabajador_id());
create policy ped_upd on public.pedidos for update to authenticated using (public.es_gestor()) with check (public.es_gestor());
create policy ped_del on public.pedidos for delete to authenticated using (public.es_admin());
create policy pi_sel on public.pedido_items for select to authenticated using (public.mi_rol() in ('directora','encargado','trabajador'));
create policy pi_ins on public.pedido_items for insert to authenticated with check (exists (select 1 from public.pedidos p where p.id = pedido_id and (p.solicitante_id = public.mi_trabajador_id() or public.es_gestor())));
create policy pi_all on public.pedido_items for all to authenticated using (public.es_gestor()) with check (public.es_gestor());

-- VIP
create policy t_sel on public.tarifas for select to authenticated using (public.tiene_vip());
create policy t_all on public.tarifas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy m_sel on public.mesas for select to authenticated using (public.tiene_vip());
create policy m_all on public.mesas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy r_all on public.reservas for all to authenticated using (public.tiene_vip()) with check (public.tiene_vip());

-- ===== Funciones de fichaje (hora del servidor, no se puede trucar) =====
create or replace function public.fichar_entrada(p_nota text default null) returns public.fichajes
language plpgsql security definer set search_path = public as $$
declare t bigint := public.mi_trabajador_id(); r public.fichajes;
begin
  if t is null then raise exception 'No tienes ficha de trabajador activa'; end if;
  if exists (select 1 from fichajes where trabajador_id = t and salida is null) then
    raise exception 'Ya tienes un fichaje abierto. Ficha la salida primero.'; end if;
  insert into fichajes(trabajador_id, entrada, nota) values (t, now(), p_nota) returning * into r;
  return r;
end $$;

create or replace function public.fichar_salida() returns public.fichajes
language plpgsql security definer set search_path = public as $$
declare t bigint := public.mi_trabajador_id(); r public.fichajes;
begin
  if t is null then raise exception 'No tienes ficha de trabajador activa'; end if;
  update fichajes set salida = now() where id = (select id from fichajes where trabajador_id = t and salida is null order by entrada desc limit 1)
  returning * into r;
  if r.id is null then raise exception 'No tienes ningún fichaje abierto'; end if;
  return r;
end $$;

-- ===== Cierre de nóminas del mes =====
create or replace function public.cerrar_nominas(p_mes date) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; m date := date_trunc('month', p_mes)::date;
begin
  if not public.es_admin() then raise exception 'Solo la directora puede cerrar nóminas'; end if;
  insert into periodos_nomina(mes) values (m) on conflict (mes) do update set mes = excluded.mes returning id into pid;
  if (select cerrado from periodos_nomina where id = pid) then raise exception 'Ese mes ya está cerrado'; end if;
  -- todos los fichajes completos aún abiertos (contador actual) pasan a este periodo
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
  where t.activo and t.rol <> 'externo' and (f.id is not null or t.tipo_pago = 'mensual')
  group by t.id;
  update periodos_nomina set cerrado = true, cerrado_en = now() where id = pid;
  return pid;
end $$;

-- grants
revoke execute on function public.cerrar_nominas(date) from anon;
revoke execute on function public.fichar_entrada(text) from anon;
revoke execute on function public.fichar_salida() from anon;
