-- Módulo 5: Arbitraje, Informes de Partido, Auditoría de Actas Aprobadas y Base de Estadísticas

create table if not exists public.match_reports (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id uuid not null unique references public.matches(id) on delete cascade,
  referee_user_id uuid references public.user_profiles(id) on delete set null,
  assistant_referees text,
  home_coach_name text,
  away_coach_name text,
  home_score integer not null default 0 check (home_score >= 0),
  away_score integer not null default 0 check (away_score >= 0),
  is_forfeit boolean not null default false,
  forfeit_winner_team_id uuid references public.teams(id) on delete set null,
  technical_blowout_sealed boolean not null default false,
  mvp_player_id uuid references public.players(id) on delete set null,
  incidents text,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'rejected')),
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists match_reports_league_id_idx on public.match_reports (league_id);
create index if not exists match_reports_tournament_id_idx on public.match_reports (tournament_id);
create index if not exists match_reports_referee_user_id_idx on public.match_reports (referee_user_id);
create index if not exists match_reports_forfeit_winner_idx on public.match_reports (forfeit_winner_team_id);
create index if not exists match_reports_mvp_player_idx on public.match_reports (mvp_player_id);
create index if not exists match_reports_approved_by_idx on public.match_reports (approved_by);

create trigger match_reports_set_updated_at
  before update on public.match_reports
  for each row execute function public.set_updated_at();

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  report_id uuid not null references public.match_reports(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete restrict,
  player_id uuid references public.players(id) on delete set null,
  event_type text not null check (
    event_type in ('goal', 'own_goal', 'yellow_card', 'second_yellow', 'red_card', 'goalkeeper_appearance')
  ),
  minute integer check (minute is null or (minute >= 0 and minute <= 200)),
  counts_for_match_score boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists match_events_league_id_idx on public.match_events (league_id);
create index if not exists match_events_report_id_idx on public.match_events (report_id);
create index if not exists match_events_match_id_idx on public.match_events (match_id);
create index if not exists match_events_team_id_idx on public.match_events (team_id);
create index if not exists match_events_player_id_idx on public.match_events (player_id);

-- Auditoría inmutable específica de correcciones sobre informes aprobados
create table if not exists public.match_report_audits (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  report_id uuid not null references public.match_reports(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  edited_by uuid references auth.users(id) on delete set null,
  reason text not null,
  old_snapshot jsonb not null,
  new_snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists match_report_audits_league_id_idx on public.match_report_audits (league_id);
create index if not exists match_report_audits_report_id_idx on public.match_report_audits (report_id);
create index if not exists match_report_audits_match_id_idx on public.match_report_audits (match_id);
create index if not exists match_report_audits_edited_by_idx on public.match_report_audits (edited_by);

-- Impide modificar silenciosamente actas aprobadas sin permiso reports.audit_edit
create or replace function public.guard_approved_report_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'approved' then
    if not (select private.has_league_permission(old.league_id, 'reports.audit_edit')) then
      raise exception 'Un informe arbitral aprobado no puede modificarse sin autorización (reports.audit_edit)';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_approved_report_events()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_id uuid;
  v_status text;
  v_league_id uuid;
begin
  v_report_id := coalesce(new.report_id, old.report_id);
  select status, league_id into v_status, v_league_id
  from public.match_reports
  where id = v_report_id;

  if v_status = 'approved' then
    if not (select private.has_league_permission(v_league_id, 'reports.audit_edit')) then
      raise exception 'No se pueden modificar eventos de un informe aprobado sin permiso reports.audit_edit';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

revoke execute on function public.guard_approved_report_update() from public, anon, authenticated;
revoke execute on function public.guard_approved_report_events() from public, anon, authenticated;

create trigger match_reports_guard_approved
  before update on public.match_reports
  for each row execute function public.guard_approved_report_update();

create trigger match_events_guard_approved
  before insert or update or delete on public.match_events
  for each row execute function public.guard_approved_report_events();

-- Helper privado para RLS de árbitros asignados y eventos
create or replace function private.can_referee_edit_report(p_match_id uuid, p_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.has_league_permission(p_league_id, 'reports.approve'))
    or (
      (select private.has_league_permission(p_league_id, 'reports.submit'))
      and exists (
        select 1 from public.matches m
        where m.id = p_match_id
          and (m.referee_user_id = (select auth.uid()) or m.referee_user_id is null)
      )
    );
$$;

create or replace function private.can_view_report_events(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.match_reports mr
    where mr.id = p_report_id
      and (
        (mr.status = 'approved' and (select private.is_league_active(mr.league_id)))
        or (select private.is_platform_super_admin())
        or (select private.has_league_permission(mr.league_id, 'reports.approve'))
        or (
          (select private.has_league_permission(mr.league_id, 'reports.submit'))
          and (mr.referee_user_id = (select auth.uid()) or mr.status = 'approved')
        )
      )
  );
$$;

create or replace function private.can_edit_report_events(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.match_reports mr
    where mr.id = p_report_id
      and (
        (mr.status = 'approved' and (select private.has_league_permission(mr.league_id, 'reports.audit_edit')))
        or (
          mr.status <> 'approved'
          and private.can_referee_edit_report(mr.match_id, mr.league_id)
        )
      )
  );
$$;

revoke execute on function private.can_referee_edit_report(uuid, uuid) from public, anon;
revoke execute on function private.can_view_report_events(uuid) from public, anon;
revoke execute on function private.can_edit_report_events(uuid) from public, anon;

grant execute on function private.can_referee_edit_report(uuid, uuid) to authenticated;
grant execute on function private.can_view_report_events(uuid) to anon, authenticated;
grant execute on function private.can_edit_report_events(uuid) to authenticated;

-- RLS
alter table public.match_reports enable row level security;
alter table public.match_events enable row level security;
alter table public.match_report_audits enable row level security;

grant select on public.match_reports, public.match_events to anon;
grant select, insert, update, delete on public.match_reports, public.match_events to authenticated;
revoke all on public.match_report_audits from anon;
grant select, insert on public.match_report_audits to authenticated;

-- También permitir a quien tenga reports.approve o reports.audit_edit actualizar el marcador en matches al aprobar/corregir
drop policy if exists matches_manage_update on public.matches;
create policy matches_manage_update
  on public.matches for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'tournaments.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.audit_edit'))
  )
  with check (
    (select private.has_league_permission(league_id, 'tournaments.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.audit_edit'))
  );

-- Políticas match_reports
create policy match_reports_select_public_approved
  on public.match_reports for select to anon
  using (status = 'approved' and (select private.is_league_active(league_id)));

create policy match_reports_select_authenticated
  on public.match_reports for select to authenticated
  using (
    (status = 'approved' and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.view_approved') and status = 'approved')
    or (select private.has_league_permission(league_id, 'reports.submit') and referee_user_id = (select auth.uid()))
  );

create policy match_reports_insert_authorized
  on public.match_reports for insert to authenticated
  with check ((select private.can_referee_edit_report(match_id, league_id)));

create policy match_reports_update_authorized
  on public.match_reports for update to authenticated
  using (
    (status = 'approved' and (select private.has_league_permission(league_id, 'reports.audit_edit')))
    or (status <> 'approved' and (select private.can_referee_edit_report(match_id, league_id)))
  )
  with check (
    (status = 'approved' and (
      (select private.has_league_permission(league_id, 'reports.approve'))
      or (select private.has_league_permission(league_id, 'reports.audit_edit'))
    ))
    or (status <> 'approved' and (select private.can_referee_edit_report(match_id, league_id)))
  );

-- Políticas match_events
create policy match_events_select_authorized
  on public.match_events for select to anon, authenticated
  using ((select private.can_view_report_events(report_id)));

create policy match_events_insert_authorized
  on public.match_events for insert to authenticated
  with check ((select private.can_edit_report_events(report_id)));

create policy match_events_update_authorized
  on public.match_events for update to authenticated
  using ((select private.can_edit_report_events(report_id)))
  with check ((select private.can_edit_report_events(report_id)));

create policy match_events_delete_authorized
  on public.match_events for delete to authenticated
  using ((select private.can_edit_report_events(report_id)));

-- Políticas match_report_audits
create policy match_report_audits_select_authorized
  on public.match_report_audits for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'audit.view'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  );

create policy match_report_audits_insert_authorized
  on public.match_report_audits for insert to authenticated
  with check (
    edited_by = (select auth.uid())
    and (select private.has_league_permission(league_id, 'reports.audit_edit'))
  );
