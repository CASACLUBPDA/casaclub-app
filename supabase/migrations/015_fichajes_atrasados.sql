-- Sesiones olvidadas de un mes ya cerrado: conservan su fecha real y se pagan en el siguiente cierre
alter table public.fichajes add column if not exists atrasado boolean not null default false;
