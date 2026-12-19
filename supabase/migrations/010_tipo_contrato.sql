alter table public.trabajadores add column if not exists contrato text;
update public.trabajadores set contrato = 'Fijo discontinuo' where rol <> 'externo' and contrato is null;
