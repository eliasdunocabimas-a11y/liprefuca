-- Módulo 2: Equipos, Escudos, Personalizador de Columnas de Importación e Historial de Cargas

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete restrict,
  modality_id uuid not null references public.sports_modalities(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  division_id uuid references public.divisions(id) on delete restrict,
  name text not null,
  slug text not null,
  crest_url text,
  delegate_name text,
  delegate_phone text,
  delegate_email text,
  coach_name text,
  primary_color text,
  secondary_color text,
  registration_status text not null default 'pending' check (registration_status in ('pending', 'active', 'suspended', 'withdrawn')),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, season_id, category_id, slug)
);

create index if not exists teams_league_id_idx on public.teams (league_id);
create index if not exists teams_season_id_idx on public.teams (season_id);
create index if not exists teams_modality_id_idx on public.teams (modality_id);
create index if not exists teams_category_id_idx on public.teams (category_id);
create index if not exists teams_division_id_idx on public.teams (division_id);
create index if not exists teams_created_by_idx on public.teams (created_by);

create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

create or replace function public.validate_team_hierarchy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  s_league uuid;
  m_league uuid;
  c_league uuid;
  c_mod uuid;
  d_league uuid;
  d_cat uuid;
begin
  select league_id into s_league from public.seasons where id = new.season_id;
  if s_league is null or s_league <> new.league_id then
    raise exception 'La temporada no pertenece a la liga indicada';
  end if;

  select league_id into m_league from public.sports_modalities where id = new.modality_id;
  if m_league is null or m_league <> new.league_id then
    raise exception 'La modalidad no pertenece a la liga indicada';
  end if;

  select league_id, modality_id into c_league, c_mod from public.categories where id = new.category_id;
  if c_league is null or c_league <> new.league_id or c_mod <> new.modality_id then
    raise exception 'La categoría no pertenece a la liga o modalidad indicada';
  end if;

  if new.division_id is not null then
    select league_id, category_id into d_league, d_cat from public.divisions where id = new.division_id;
    if d_league is null or d_league <> new.league_id or d_cat <> new.category_id then
      raise exception 'La división no pertenece a la categoría o liga indicada';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.validate_team_hierarchy() from public, anon, authenticated;

create trigger teams_validate_hierarchy
  before insert or update on public.teams
  for each row execute function public.validate_team_hierarchy();

alter table public.teams enable row level security;
revoke all on public.teams from anon;
grant select (
  id, league_id, season_id, modality_id, category_id, division_id,
  name, slug, crest_url, coach_name, primary_color, secondary_color, registration_status
) on public.teams to anon;
grant select, insert, update, delete on public.teams to authenticated;

create policy teams_select_public_active
  on public.teams for select
  to anon
  using (
    registration_status in ('active', 'suspended')
    and (select private.is_league_active(league_id))
  );

create policy teams_select_authenticated
  on public.teams for select
  to authenticated
  using (
    (registration_status in ('active', 'suspended') and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy teams_insert_authorized
  on public.teams for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'teams.manage')));

create policy teams_update_authorized
  on public.teams for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'teams.manage')))
  with check ((select private.has_league_permission(league_id, 'teams.manage')));

create policy teams_delete_authorized
  on public.teams for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'teams.manage')));

create or replace view public.public_teams
with (security_invoker = true) as
  select
    id, league_id, season_id, modality_id, category_id, division_id,
    name, slug, crest_url, coach_name, primary_color, secondary_color, registration_status
  from public.teams
  where registration_status in ('active', 'suspended');

grant select on public.public_teams to anon, authenticated;

-- Personalizador de columnas de importación masiva por liga
create table if not exists public.import_column_templates (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  entity_type text not null check (entity_type in ('teams', 'players', 'transfers')),
  column_key text not null,
  header_label text not null,
  target_field text not null,
  is_required boolean not null default false,
  is_active boolean not null default true,
  is_system_protected boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, entity_type, column_key)
);

create index if not exists import_column_templates_league_entity_idx
  on public.import_column_templates (league_id, entity_type);

create trigger import_column_templates_set_updated_at
  before update on public.import_column_templates
  for each row execute function public.set_updated_at();

alter table public.import_column_templates enable row level security;
revoke all on public.import_column_templates from anon;
grant select, insert, update, delete on public.import_column_templates to authenticated;

create policy import_column_templates_select_authorized
  on public.import_column_templates for select
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy import_column_templates_insert_authorized
  on public.import_column_templates for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'teams.manage')));

create policy import_column_templates_update_authorized
  on public.import_column_templates for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'teams.manage')))
  with check ((select private.has_league_permission(league_id, 'teams.manage')));

create policy import_column_templates_delete_authorized
  on public.import_column_templates for delete
  to authenticated
  using (
    is_system_protected = false
    and (select private.has_league_permission(league_id, 'teams.manage'))
  );

-- Historial de lotes de importación masiva
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  entity_type text not null check (entity_type in ('teams', 'players', 'transfers')),
  file_name text not null,
  total_rows integer not null default 0,
  imported_count integer not null default 0,
  error_count integer not null default 0,
  errors_summary jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists import_batches_league_id_idx on public.import_batches (league_id);
create index if not exists import_batches_created_by_idx on public.import_batches (created_by);

alter table public.import_batches enable row level security;
revoke all on public.import_batches from anon;
grant select, insert on public.import_batches to authenticated;

create policy import_batches_select_authorized
  on public.import_batches for select
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'audit.view'))
  );

create policy import_batches_insert_authorized
  on public.import_batches for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.has_league_permission(league_id, 'teams.manage'))
  );

-- Seed inicial de columnas estándar de Equipos para LIPRE FUCA (personalizable luego por el administrador)
with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
)
insert into public.import_column_templates (
  league_id, entity_type, column_key, header_label, target_field,
  is_required, is_active, is_system_protected, sort_order
)
select
  tl.id, 'teams', c.c_key, c.h_label, c.t_field, c.req, true, c.prot, c.s_order
from target_league tl
cross join (
  values
    ('nombre_equipo', 'nombre_equipo', 'name', true, true, 1),
    ('modalidad', 'modalidad', 'modality', true, false, 2),
    ('categoria', 'categoria', 'category', true, false, 3),
    ('division', 'division', 'division', false, false, 4),
    ('temporada', 'temporada', 'season', false, false, 5),
    ('nombre_delegado', 'nombre_delegado', 'delegate_name', false, false, 6),
    ('telefono_delegado', 'telefono_delegado', 'delegate_phone', false, false, 7),
    ('correo_delegado', 'correo_delegado', 'delegate_email', false, false, 8),
    ('nombre_entrenador', 'nombre_entrenador', 'coach_name', false, false, 9),
    ('estado_inscripcion', 'estado_inscripcion', 'registration_status', false, false, 10),
    ('color_principal', 'color_principal', 'primary_color', false, false, 11),
    ('color_secundario', 'color_secundario', 'secondary_color', false, false, 12)
) as c(c_key, h_label, t_field, req, prot, s_order)
on conflict (league_id, entity_type, column_key) do nothing;
