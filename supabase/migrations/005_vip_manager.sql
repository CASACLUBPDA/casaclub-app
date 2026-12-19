-- VIP manager: puede añadir mesas/mapas VIP y llevar los datos de promotores
alter table public.trabajadores add column if not exists gestion_vip boolean not null default false;

create or replace function public.es_vip_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select public.es_admin() or coalesce((select gestion_vip from public.trabajadores where user_id = auth.uid() and activo), false)
$$;
revoke execute on function public.es_vip_manager() from public, anon;
grant execute on function public.es_vip_manager() to authenticated;

drop policy if exists m_all on public.mesas;
create policy m_all on public.mesas for all to authenticated using (public.es_vip_manager()) with check (public.es_vip_manager());
drop policy if exists t_all on public.tarifas;
create policy t_all on public.tarifas for all to authenticated using (public.es_vip_manager()) with check (public.es_vip_manager());
drop policy if exists adm_prom on public.promotores;
create policy adm_prom on public.promotores for all to authenticated using (public.es_vip_manager()) with check (public.es_vip_manager());
drop policy if exists adm_promr on public.promotor_registros;
create policy adm_promr on public.promotor_registros for all to authenticated using (public.es_vip_manager()) with check (public.es_vip_manager());

drop policy if exists "publico subir gestores" on storage.objects;
create policy "publico subir gestores" on storage.objects for insert to authenticated with check (bucket_id = 'publico' and (public.es_gestor() or public.es_vip_manager()));
drop policy if exists "publico borrar gestores" on storage.objects;
create policy "publico borrar gestores" on storage.objects for delete to authenticated using (bucket_id = 'publico' and (public.es_gestor() or public.es_vip_manager()));
