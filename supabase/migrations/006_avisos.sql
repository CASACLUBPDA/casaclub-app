-- Avisos: retrasos de fichaje (Telegram/email a dirección) y avisos al equipo
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Claves y configuración: sin acceso directo desde la app (solo funciones)
create table if not exists public.avisos_ajustes (
  id int primary key default 1 check (id = 1),
  telegram_token text,
  telegram_chats jsonb not null default '[]'::jsonb,   -- [{id, nombre}]
  brevo_key text,
  email_from text,
  emails_alerta text[] not null default '{}',
  minutos_margen int not null default 15,
  alertas_activas boolean not null default true,
  cron_token text not null default encode(gen_random_bytes(24), 'hex')
);
insert into public.avisos_ajustes (id) values (1) on conflict do nothing;
alter table public.avisos_ajustes enable row level security;  -- sin políticas: solo service role

create table if not exists public.avisos_retraso (
  horario_id bigint primary key references public.horarios(id) on delete cascade,
  enviado_en timestamptz not null default now()
);
alter table public.avisos_retraso enable row level security;
drop policy if exists ar_sel on public.avisos_retraso; create policy ar_sel on public.avisos_retraso for select to authenticated using (public.es_admin());

create table if not exists public.avisos_equipo (
  id bigint generated always as identity primary key,
  tipo text not null, asunto text not null, enviados int not null default 0,
  created_by bigint references public.trabajadores(id), created_at timestamptz not null default now()
);
alter table public.avisos_equipo enable row level security;
drop policy if exists ae_sel on public.avisos_equipo; create policy ae_sel on public.avisos_equipo for select to authenticated using (public.es_gestor());

-- Estado (sin claves) para la pantalla de ajustes
create or replace function public.avisos_estado()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.es_admin() then jsonb_build_object(
    'telegram', telegram_token is not null, 'telegram_chats', telegram_chats,
    'email', brevo_key is not null, 'email_from', email_from, 'emails_alerta', emails_alerta,
    'minutos_margen', minutos_margen, 'alertas_activas', alertas_activas) end
  from public.avisos_ajustes where id = 1
$$;

create or replace function public.avisos_guardar(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo dirección'; end if;
  update public.avisos_ajustes set
    telegram_token = case when p ? 'telegram_token' then nullif(trim(p->>'telegram_token'), '') else telegram_token end,
    telegram_chats = case when p ? 'telegram_chats' then p->'telegram_chats' else telegram_chats end,
    brevo_key = case when p ? 'brevo_key' then nullif(trim(p->>'brevo_key'), '') else brevo_key end,
    email_from = case when p ? 'email_from' then nullif(trim(p->>'email_from'), '') else email_from end,
    emails_alerta = case when p ? 'emails_alerta' then array(select jsonb_array_elements_text(p->'emails_alerta')) else emails_alerta end,
    minutos_margen = coalesce((p->>'minutos_margen')::int, minutos_margen),
    alertas_activas = coalesce((p->>'alertas_activas')::boolean, alertas_activas)
  where id = 1;
end $$;

-- Turnos que ya deberían haber empezado y sin fichaje de entrada (hora de España)
create or replace function public.retrasos_pendientes(p_margen int)
returns table (horario_id bigint, trabajador text, zona text, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, trim(t.nombre || ' ' || coalesce(t.apellidos, '')), h.zona,
         (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid'
  from public.horarios h join public.trabajadores t on t.id = h.trabajador_id
  where h.hora_inicio is not null and t.activo
    and h.fecha between (now() at time zone 'Europe/Madrid')::date - 1 and (now() at time zone 'Europe/Madrid')::date
    and (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid' between now() - interval '4 hours' and now() - make_interval(mins => p_margen)
    and not exists (select 1 from public.avisos_retraso a where a.horario_id = h.id)
    and not exists (select 1 from public.fichajes f where f.trabajador_id = h.trabajador_id
                    and f.entrada >= (h.fecha + h.hora_inicio) at time zone 'Europe/Madrid' - interval '3 hours')
$$;

revoke execute on function public.avisos_estado(), public.avisos_guardar(jsonb) from public, anon;
grant execute on function public.avisos_estado(), public.avisos_guardar(jsonb) to authenticated;
revoke execute on function public.retrasos_pendientes(int) from public, anon, authenticated;
