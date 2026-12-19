-- Resumen de nóminas de la gestoría (coste de personal oficial por mes)
create table if not exists public.nominas_resumen (
  id bigint generated always as identity primary key,
  mes date not null unique,
  empresa text,
  devengos numeric(12,2) not null default 0,
  liquido numeric(12,2) not null default 0,
  ss_empresa numeric(12,2) not null default 0,
  acc_empresa numeric(12,2) not null default 0,
  total_coste_ss numeric(12,2) not null default 0,
  coste_total numeric(12,2) not null default 0,
  lineas jsonb not null default '[]'::jsonb,  -- [{codigo, nombre, trabajador_id, devengos, liquido, ss_empresa, acc_empresa, total_coste_ss, coste_total}]
  created_at timestamptz not null default now()
);
alter table public.nominas_resumen enable row level security;
drop policy if exists nr_all on public.nominas_resumen;
create policy nr_all on public.nominas_resumen for all to authenticated using (public.es_admin()) with check (public.es_admin());
