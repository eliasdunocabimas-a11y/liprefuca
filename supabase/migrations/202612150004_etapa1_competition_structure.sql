-- Etapa 1 / Módulo 1: Modalidades, Temporadas, Categorías y Divisiones Configurables + Directorio para asignación de miembros

-- Helper privado para saber si una liga está activa (para consultas públicas seguras)
create or replace function private.is_league_active(p_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.leagues l
    where l.id = p_league_id and l.is_active = true
  );
$$;

-- Helper privado para permitir a un admin de miembros buscar perfiles registrados para asignarlos a su liga
create or replace function private.can_manage_any_league_members()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_platform_super_admin()
    or (
      (select auth.uid()) is not null
      and exists (
        select 1
        from public.league_members lm
        join public.roles r on r.id = lm.role_id
        join public.role_permissions rp on rp.role_id = r.id
        join public.permissions p on p.id = rp.permission_id
        where lm.user_id = (select auth.uid())
          and lm.status = 'active'
          and r.is_active = true
          and p.code = 'members.manage'
      )
    );
$$;

revoke execute on function private.is_league_active(uuid) from public;
grant execute on function private.is_league_active(uuid) to anon, authenticated;

revoke execute on function private.can_manage_any_league_members() from public, anon;
grant execute on function private.can_manage_any_league_members() to authenticated;

-- Reemplaza política SELECT de user_profiles para permitir búsqueda a quienes tengan permiso members.manage
drop policy if exists user_profiles_select_own_or_super on public.user_profiles;
create policy user_profiles_select_authorized
  on public.user_profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select private.can_manage_any_league_members())
  );

-- 1. Modalidades deportivas configurables por liga
create table if not exists public.sports_modalities (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, code)
);

create index if not exists sports_modalities_league_id_idx on public.sports_modalities (league_id);

create trigger sports_modalities_set_updated_at
  before update on public.sports_modalities
  for each row execute function public.set_updated_at();

alter table public.sports_modalities enable row level security;
grant select on public.sports_modalities to anon;
grant select, insert, update, delete on public.sports_modalities to authenticated;

create policy sports_modalities_select_public_active
  on public.sports_modalities for select
  to anon
  using (is_active = true and (select private.is_league_active(league_id)));

create policy sports_modalities_select_authenticated
  on public.sports_modalities for select
  to authenticated
  using (
    (is_active = true and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy sports_modalities_insert_authorized
  on public.sports_modalities for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy sports_modalities_update_authorized
  on public.sports_modalities for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')))
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy sports_modalities_delete_authorized
  on public.sports_modalities for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')));

-- 2. Temporadas por liga
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  name text not null,
  slug text not null,
  start_date date,
  end_date date,
  status text not null default 'draft' check (status in ('draft', 'active', 'finished', 'archived')),
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, slug)
);

create index if not exists seasons_league_id_idx on public.seasons (league_id);

create trigger seasons_set_updated_at
  before update on public.seasons
  for each row execute function public.set_updated_at();

alter table public.seasons enable row level security;
grant select on public.seasons to anon;
grant select, insert, update, delete on public.seasons to authenticated;

create policy seasons_select_public_active
  on public.seasons for select
  to anon
  using (status in ('active', 'finished') and (select private.is_league_active(league_id)));

create policy seasons_select_authenticated
  on public.seasons for select
  to authenticated
  using (
    (status in ('active', 'finished') and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy seasons_insert_authorized
  on public.seasons for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'seasons.manage')));

create policy seasons_update_authorized
  on public.seasons for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'seasons.manage')))
  with check ((select private.has_league_permission(league_id, 'seasons.manage')));

create policy seasons_delete_authorized
  on public.seasons for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'seasons.manage')));

-- 3. Categorías configurables por liga y modalidad
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  modality_id uuid not null references public.sports_modalities(id) on delete restrict,
  name text not null,
  slug text not null,
  birth_year_min integer,
  birth_year_max integer,
  female_extra_years integer not null default 0 check (female_extra_years >= 0),
  players_on_field integer check (players_on_field > 0),
  min_players_to_start integer check (min_players_to_start > 0),
  match_periods integer not null default 2 check (match_periods > 0),
  period_duration_minutes integer check (period_duration_minutes > 0),
  ball_size text,
  substitutions_limit integer check (substitutions_limit is null or substitutions_limit > 0),
  allows_reentry boolean not null default false,
  has_offside boolean not null default true,
  allows_goalkeeper_passback boolean not null default false,
  disciplinary_mode text not null default 'standard' check (disciplinary_mode in ('pedagogical', 'standard')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, modality_id, slug)
);

create index if not exists categories_league_id_idx on public.categories (league_id);
create index if not exists categories_modality_id_idx on public.categories (modality_id);

create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

create or replace function public.validate_category_modality_league()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  mod_league uuid;
begin
  select league_id into mod_league from public.sports_modalities where id = new.modality_id;
  if mod_league is null or mod_league <> new.league_id then
    raise exception 'La modalidad seleccionada no pertenece a la liga indicada';
  end if;
  return new;
end;
$$;

revoke execute on function public.validate_category_modality_league() from public, anon, authenticated;

create trigger categories_validate_modality_league
  before insert or update on public.categories
  for each row execute function public.validate_category_modality_league();

alter table public.categories enable row level security;
grant select on public.categories to anon;
grant select, insert, update, delete on public.categories to authenticated;

create policy categories_select_public_active
  on public.categories for select
  to anon
  using (is_active = true and (select private.is_league_active(league_id)));

create policy categories_select_authenticated
  on public.categories for select
  to authenticated
  using (
    (is_active = true and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy categories_insert_authorized
  on public.categories for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy categories_update_authorized
  on public.categories for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')))
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy categories_delete_authorized
  on public.categories for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')));

-- 4. Divisiones configurables dentro de cada categoría
create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null,
  slug text not null,
  period_duration_override_minutes integer check (period_duration_override_minutes is null or period_duration_override_minutes > 0),
  promotion_slots integer not null default 0 check (promotion_slots >= 0),
  relegation_slots integer not null default 0 check (relegation_slots >= 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, slug)
);

create index if not exists divisions_league_id_idx on public.divisions (league_id);
create index if not exists divisions_category_id_idx on public.divisions (category_id);

create trigger divisions_set_updated_at
  before update on public.divisions
  for each row execute function public.set_updated_at();

create or replace function public.validate_division_category_league()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cat_league uuid;
begin
  select league_id into cat_league from public.categories where id = new.category_id;
  if cat_league is null or cat_league <> new.league_id then
    raise exception 'La categoría seleccionada no pertenece a la liga indicada';
  end if;
  return new;
end;
$$;

revoke execute on function public.validate_division_category_league() from public, anon, authenticated;

create trigger divisions_validate_category_league
  before insert or update on public.divisions
  for each row execute function public.validate_division_category_league();

alter table public.divisions enable row level security;
grant select on public.divisions to anon;
grant select, insert, update, delete on public.divisions to authenticated;

create policy divisions_select_public_active
  on public.divisions for select
  to anon
  using (is_active = true and (select private.is_league_active(league_id)));

create policy divisions_select_authenticated
  on public.divisions for select
  to authenticated
  using (
    (is_active = true and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy divisions_insert_authorized
  on public.divisions for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy divisions_update_authorized
  on public.divisions for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')))
  with check ((select private.has_league_permission(league_id, 'categories.manage')));

create policy divisions_delete_authorized
  on public.divisions for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'categories.manage')));
