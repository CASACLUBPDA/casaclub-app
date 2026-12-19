create or replace function public.vincular_cuenta() returns bigint
language plpgsql security definer set search_path = public, auth as $$
declare em text; tid bigint;
begin
  if auth.uid() is null then return null; end if;
  select id into tid from public.trabajadores where user_id = auth.uid();
  if tid is not null then return tid; end if;
  select lower(email) into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null then return null; end if;
  update public.trabajadores set user_id = auth.uid()
   where id = (select id from public.trabajadores where lower(email) = em and user_id is null and activo order by id limit 1)
  returning id into tid;
  return tid;
end $$;
revoke execute on function public.vincular_cuenta() from anon, public;
grant execute on function public.vincular_cuenta() to authenticated;
revoke execute on function public.mi_trabajador_id(), public.mi_rol(), public.es_admin(), public.es_gestor(), public.tiene_vip() from public, anon;
grant execute on function public.mi_trabajador_id(), public.mi_rol(), public.es_admin(), public.es_gestor(), public.tiene_vip() to authenticated;
