create table public.portal_mantenimiento (
  id boolean primary key default true check (id),
  activo boolean not null
);

alter table public.portal_mantenimiento enable row level security;
revoke all on public.portal_mantenimiento from public, anon, authenticated;
grant select, update (activo) on public.portal_mantenimiento to service_role;

-- El portal ya estaba en mantenimiento al migrar desde HGV_MAINTENANCE.
insert into public.portal_mantenimiento (activo) values (true);
