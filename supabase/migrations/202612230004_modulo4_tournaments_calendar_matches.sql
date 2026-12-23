-- Módulo 4: Torneos, Fases, Equipos en Torneo, Jornadas, Partidos e Historial de Programación

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete restrict,
  modality_id uuid not null references public.sports_modalities(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  division_id uuid references public.divisions(id) on delete restrict,
  name text not null,
  slug text not null,
  format text not null default 'groups_knockout' check (format in ('league', 'groups_knockout', 'knockout')),
  points_win integer not null default 3,
  points_draw integer not null default 1,
  points_loss integer not null default 0,
  forfeit_win_goals integer not null default 2,
  forfeit_loss_goals integer not null default 0,
  abandonment_point_deduction integer not null default 3,
  technical_blowout_diff integer not null default 9,
  is_home_and_away boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'active', 'finished', 'archived')),
  rules_notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, season_id, slug)
);

create index if not exists tournaments_league_id_idx on public.tournaments (league_id);
create index if not exists tournaments_season_id_idx on public.tournaments (season_id);
create index if not exists tournaments_modality_id_idx on public.tournaments (modality_id);
create index if not exists tournaments_category_id_idx on public.tournaments (category_id);
create index if not exists tournaments_division_id_idx on public.tournaments (division_id);
create index if not exists tournaments_created_by_idx on public.tournaments (created_by);

create trigger tournaments_set_updated_at
  before update on public.tournaments
  for each row execute function public.set_updated_at();

create or replace function public.validate_tournament_hierarchy()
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

revoke execute on function public.validate_tournament_hierarchy() from public, anon, authenticated;

create trigger tournaments_validate_hierarchy
  before insert or update on public.tournaments
  for each row execute function public.validate_tournament_hierarchy();

-- Equipos inscritos en un torneo
create table if not exists public.tournament_teams (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  group_name text not null default 'Único',
  status text not null default 'active' check (status in ('active', 'disqualified', 'withdrawn')),
  forfeit_count integer not null default 0,
  manual_point_adjustment integer not null default 0,
  created_at timestamptz not null default now(),
  unique (tournament_id, team_id)
);

create index if not exists tournament_teams_league_id_idx on public.tournament_teams (league_id);
create index if not exists tournament_teams_tournament_id_idx on public.tournament_teams (tournament_id);
create index if not exists tournament_teams_team_id_idx on public.tournament_teams (team_id);

-- Fases del torneo (grupos, eliminatoria, semifinal, final)
create table if not exists public.tournament_stages (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null,
  stage_type text not null default 'groups' check (stage_type in ('regular', 'groups', 'knockout', 'semifinal', 'final')),
  is_home_and_away boolean not null default false,
  sort_order integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists tournament_stages_league_id_idx on public.tournament_stages (league_id);
create index if not exists tournament_stages_tournament_id_idx on public.tournament_stages (tournament_id);

-- Jornadas dentro de una fase
create table if not exists public.matchdays (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  stage_id uuid not null references public.tournament_stages(id) on delete cascade,
  name text not null,
  matchday_number integer not null default 1,
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  unique (stage_id, matchday_number)
);

create index if not exists matchdays_league_id_idx on public.matchdays (league_id);
create index if not exists matchdays_tournament_id_idx on public.matchdays (tournament_id);
create index if not exists matchdays_stage_id_idx on public.matchdays (stage_id);

-- Partidos programados
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  stage_id uuid not null references public.tournament_stages(id) on delete cascade,
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  home_team_id uuid not null references public.teams(id) on delete restrict,
  away_team_id uuid not null references public.teams(id) on delete restrict,
  leg_number integer not null default 1 check (leg_number in (1, 2)),
  scheduled_at timestamptz,
  venue text,
  referee_user_id uuid references public.user_profiles(id) on delete set null,
  status text not null default 'scheduled' check (
    status in ('scheduled', 'in_progress', 'completed', 'postponed', 'suspended', 'forfeit', 'cancelled')
  ),
  status_reason text,
  home_score integer,
  away_score integer,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

create index if not exists matches_league_id_idx on public.matches (league_id);
create index if not exists matches_tournament_id_idx on public.matches (tournament_id);
create index if not exists matches_stage_id_idx on public.matches (stage_id);
create index if not exists matches_matchday_id_idx on public.matches (matchday_id);
create index if not exists matches_home_team_id_idx on public.matches (home_team_id);
create index if not exists matches_away_team_id_idx on public.matches (away_team_id);
create index if not exists matches_referee_user_id_idx on public.matches (referee_user_id);
create index if not exists matches_created_by_idx on public.matches (created_by);

create trigger matches_set_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

-- Historial inmutable de cambios de programación y suspensiones/aplazamientos
create table if not exists public.match_schedule_history (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  old_scheduled_at timestamptz,
  new_scheduled_at timestamptz,
  old_venue text,
  new_venue text,
  old_status text,
  new_status text,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists match_schedule_history_league_id_idx on public.match_schedule_history (league_id);
create index if not exists match_schedule_history_match_id_idx on public.match_schedule_history (match_id);
create index if not exists match_schedule_history_changed_by_idx on public.match_schedule_history (changed_by);

create or replace function public.log_match_schedule_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.scheduled_at is distinct from old.scheduled_at)
     or (new.venue is distinct from old.venue)
     or (new.status is distinct from old.status) then
    insert into public.match_schedule_history (
      league_id, match_id,
      old_scheduled_at, new_scheduled_at,
      old_venue, new_venue,
      old_status, new_status,
      reason, changed_by
    ) values (
      new.league_id, new.id,
      old.scheduled_at, new.scheduled_at,
      old.venue, new.venue,
      old.status, new.status,
      new.status_reason, (select auth.uid())
    );
  end if;
  return new;
end;
$$;

revoke execute on function public.log_match_schedule_change() from public, anon, authenticated;

create trigger matches_log_schedule_change
  after update on public.matches
  for each row execute function public.log_match_schedule_change();

-- RLS en todas las tablas del Módulo 4
alter table public.tournaments enable row level security;
alter table public.tournament_teams enable row level security;
alter table public.tournament_stages enable row level security;
alter table public.matchdays enable row level security;
alter table public.matches enable row level security;
alter table public.match_schedule_history enable row level security;

grant select on public.tournaments, public.tournament_teams, public.tournament_stages, public.matchdays, public.matches to anon;
grant select, insert, update, delete on public.tournaments, public.tournament_teams, public.tournament_stages, public.matchdays, public.matches to authenticated;
revoke all on public.match_schedule_history from anon;
grant select on public.match_schedule_history to authenticated;

-- Políticas de tournaments
create policy tournaments_select_public
  on public.tournaments for select to anon
  using (status in ('active', 'finished') and (select private.is_league_active(league_id)));

create policy tournaments_select_authenticated
  on public.tournaments for select to authenticated
  using (
    (status in ('active', 'finished') and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy tournaments_manage_insert
  on public.tournaments for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournaments_manage_update
  on public.tournaments for update to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')))
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournaments_manage_delete
  on public.tournaments for delete to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')));

-- Políticas de tournament_teams
create policy tournament_teams_select_public
  on public.tournament_teams for select to anon
  using ((select private.is_league_active(league_id)));

create policy tournament_teams_select_authenticated
  on public.tournament_teams for select to authenticated
  using (
    (select private.is_league_active(league_id))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy tournament_teams_manage_insert
  on public.tournament_teams for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournament_teams_manage_update
  on public.tournament_teams for update to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')))
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournament_teams_manage_delete
  on public.tournament_teams for delete to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')));

-- Políticas de tournament_stages
create policy tournament_stages_select_public
  on public.tournament_stages for select to anon
  using ((select private.is_league_active(league_id)));

create policy tournament_stages_select_authenticated
  on public.tournament_stages for select to authenticated
  using (
    (select private.is_league_active(league_id))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy tournament_stages_manage_insert
  on public.tournament_stages for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournament_stages_manage_update
  on public.tournament_stages for update to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')))
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy tournament_stages_manage_delete
  on public.tournament_stages for delete to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')));

-- Políticas de matchdays
create policy matchdays_select_public
  on public.matchdays for select to anon
  using ((select private.is_league_active(league_id)));

create policy matchdays_select_authenticated
  on public.matchdays for select to authenticated
  using (
    (select private.is_league_active(league_id))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy matchdays_manage_insert
  on public.matchdays for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy matchdays_manage_update
  on public.matchdays for update to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')))
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy matchdays_manage_delete
  on public.matchdays for delete to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')));

-- Políticas de matches
create policy matches_select_public
  on public.matches for select to anon
  using ((select private.is_league_active(league_id)));

create policy matches_select_authenticated
  on public.matches for select to authenticated
  using (
    (select private.is_league_active(league_id))
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy matches_manage_insert
  on public.matches for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy matches_manage_update
  on public.matches for update to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')))
  with check ((select private.has_league_permission(league_id, 'tournaments.manage')));

create policy matches_manage_delete
  on public.matches for delete to authenticated
  using ((select private.has_league_permission(league_id, 'tournaments.manage')));

-- Políticas de match_schedule_history (solo lectura para miembros/admins de la liga)
create policy match_schedule_history_select_authorized
  on public.match_schedule_history for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );
