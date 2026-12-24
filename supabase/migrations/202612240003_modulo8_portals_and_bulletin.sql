-- Módulo 8: Boletín Público de Sancionados (sin PII ni montos) y permisos del Portal del Jugador / Reportes

create table if not exists public.public_sanctions_bulletin (
  suspension_id uuid primary key references public.player_suspensions(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  player_id uuid not null references public.players(id) on delete cascade,
  player_name text not null,
  team_name text,
  category_name text,
  reason_type text not null,
  reason_detail text not null,
  measure_unit text not null,
  matches_total integer not null default 0,
  matches_served integer not null default 0,
  end_date date,
  is_pedagogical boolean not null default false,
  status text not null,
  updated_at timestamptz not null default now()
);

create index if not exists public_sanctions_bulletin_league_idx
  on public.public_sanctions_bulletin (league_id, status);
create index if not exists public_sanctions_bulletin_tournament_idx
  on public.public_sanctions_bulletin (tournament_id);
create index if not exists public_sanctions_bulletin_player_idx
  on public.public_sanctions_bulletin (player_id);

create or replace function private.sync_public_sanctions_bulletin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player record;
  v_team_name text;
  v_cat_name text;
begin
  if tg_op = 'DELETE' then
    delete from public.public_sanctions_bulletin where suspension_id = old.id;
    return old;
  end if;

  select first_name, last_name, current_team_id, category_id
  into v_player
  from public.players
  where id = new.player_id;

  if new.team_id is not null then
    select name into v_team_name from public.teams where id = new.team_id;
  elsif v_player.current_team_id is not null then
    select name into v_team_name from public.teams where id = v_player.current_team_id;
  end if;

  if v_player.category_id is not null then
    select name into v_cat_name from public.categories where id = v_player.category_id;
  end if;

  insert into public.public_sanctions_bulletin (
    suspension_id, league_id, tournament_id, player_id, player_name, team_name, category_name,
    reason_type, reason_detail, measure_unit, matches_total, matches_served, end_date,
    is_pedagogical, status, updated_at
  )
  values (
    new.id, new.league_id, new.tournament_id, new.player_id,
    trim(coalesce(v_player.first_name, '') || ' ' || coalesce(v_player.last_name, '')),
    v_team_name, v_cat_name,
    new.reason_type, new.reason_detail, new.measure_unit,
    new.matches_total, new.matches_served, new.end_date,
    new.is_pedagogical, new.status, now()
  )
  on conflict (suspension_id) do update set
    tournament_id = excluded.tournament_id,
    player_name = excluded.player_name,
    team_name = excluded.team_name,
    category_name = excluded.category_name,
    reason_type = excluded.reason_type,
    reason_detail = excluded.reason_detail,
    measure_unit = excluded.measure_unit,
    matches_total = excluded.matches_total,
    matches_served = excluded.matches_served,
    end_date = excluded.end_date,
    is_pedagogical = excluded.is_pedagogical,
    status = excluded.status,
    updated_at = now();

  return new;
end;
$$;

revoke execute on function private.sync_public_sanctions_bulletin() from public, anon, authenticated;

drop trigger if exists player_suspensions_sync_bulletin on public.player_suspensions;
create trigger player_suspensions_sync_bulletin
  after insert or update or delete on public.player_suspensions
  for each row execute function private.sync_public_sanctions_bulletin();

-- Backfill de sanciones ya existentes al boletín público
insert into public.public_sanctions_bulletin (
  suspension_id, league_id, tournament_id, player_id, player_name, team_name, category_name,
  reason_type, reason_detail, measure_unit, matches_total, matches_served, end_date,
  is_pedagogical, status, updated_at
)
select
  ps.id,
  ps.league_id,
  ps.tournament_id,
  ps.player_id,
  trim(p.first_name || ' ' || p.last_name),
  t.name,
  c.name,
  ps.reason_type,
  ps.reason_detail,
  ps.measure_unit,
  ps.matches_total,
  ps.matches_served,
  ps.end_date,
  ps.is_pedagogical,
  ps.status,
  now()
from public.player_suspensions ps
join public.players p on p.id = ps.player_id
left join public.teams t on t.id = coalesce(ps.team_id, p.current_team_id)
left join public.categories c on c.id = p.category_id
on conflict (suspension_id) do nothing;

alter table public.public_sanctions_bulletin enable row level security;
revoke all on public.public_sanctions_bulletin from anon, authenticated;
grant select on public.public_sanctions_bulletin to anon, authenticated;

create policy public_sanctions_bulletin_select
  on public.public_sanctions_bulletin for select
  to anon, authenticated
  using ((select private.is_league_active(league_id)));

-- Asegurar permisos para traspasos (actualizar ficha e historial) y reportes (lectura de datos)
drop policy if exists players_update_authorized on public.players;
create policy players_update_authorized
  on public.players for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'transfers.manage'))
  )
  with check (
    (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'transfers.manage'))
  );

drop policy if exists player_team_history_manage_authorized on public.player_team_history;
create policy player_team_history_manage_authorized
  on public.player_team_history for insert to authenticated
  with check (
    (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'transfers.manage'))
  );

drop policy if exists player_team_history_update_authorized on public.player_team_history;
create policy player_team_history_update_authorized
  on public.player_team_history for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'transfers.manage'))
  )
  with check (
    (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'transfers.manage'))
  );
