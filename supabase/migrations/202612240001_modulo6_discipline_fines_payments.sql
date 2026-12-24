-- Módulo 6: Disciplina, Tarjetas, Multas, Pagos y Suspensiones (Art. 12° y Reglamento LIPRE FUCA)

create table if not exists public.discipline_settings (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  yellow_card_fee numeric(10,2) not null default 1.00 check (yellow_card_fee >= 0),
  second_yellow_fee numeric(10,2) not null default 2.00 check (second_yellow_fee >= 0),
  red_card_fee numeric(10,2) not null default 2.00 check (red_card_fee >= 0),
  committee_fee numeric(10,2) not null default 5.00 check (committee_fee >= 0),
  yellows_for_suspension integer not null default 3 check (yellows_for_suspension >= 1),
  second_yellow_matches integer not null default 1 check (second_yellow_matches >= 0),
  direct_red_matches integer not null default 2 check (direct_red_matches >= 0),
  yellow_accumulation_matches integer not null default 1 check (yellow_accumulation_matches >= 0),
  allow_partial_payments boolean not null default false,
  block_ineligible_in_lineup boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists discipline_settings_updated_by_idx
  on public.discipline_settings (updated_by);

insert into public.discipline_settings (league_id)
select id from public.leagues
on conflict (league_id) do nothing;

create table if not exists public.disciplinary_fines (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  match_event_id uuid unique references public.match_events(id) on delete set null,
  player_id uuid references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  source_type text not null check (source_type in ('yellow_card', 'second_yellow', 'red_card', 'committee', 'manual')),
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'USD',
  status text not null default 'pending' check (status in ('pending', 'paid', 'waived')),
  notes text,
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  payment_method text,
  payment_reference text,
  receipt_path text,
  confirmed_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists disciplinary_fines_league_idx on public.disciplinary_fines (league_id, status);
create index if not exists disciplinary_fines_player_idx on public.disciplinary_fines (player_id, status);
create index if not exists disciplinary_fines_team_idx on public.disciplinary_fines (team_id);
create index if not exists disciplinary_fines_tournament_idx on public.disciplinary_fines (tournament_id);
create index if not exists disciplinary_fines_match_idx on public.disciplinary_fines (match_id);
create index if not exists disciplinary_fines_confirmed_by_idx on public.disciplinary_fines (confirmed_by);
create index if not exists disciplinary_fines_created_by_idx on public.disciplinary_fines (created_by);

create table if not exists public.player_suspensions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  stage_id uuid references public.tournament_stages(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  match_event_id uuid unique references public.match_events(id) on delete set null,
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  reason_type text not null check (reason_type in ('second_yellow', 'red_card', 'yellow_accumulation', 'committee', 'manual')),
  reason_detail text not null,
  measure_unit text not null default 'matches' check (measure_unit in ('matches', 'until_date')),
  matches_total integer not null default 1 check (matches_total >= 0),
  matches_served integer not null default 0 check (matches_served >= 0),
  end_date date,
  is_pedagogical boolean not null default false,
  status text not null default 'active' check (status in ('active', 'served', 'lifted')),
  served_match_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists player_suspensions_league_idx on public.player_suspensions (league_id, status);
create index if not exists player_suspensions_player_idx on public.player_suspensions (player_id, status);
create index if not exists player_suspensions_team_idx on public.player_suspensions (team_id);
create index if not exists player_suspensions_tournament_idx on public.player_suspensions (tournament_id);
create index if not exists player_suspensions_stage_idx on public.player_suspensions (stage_id);
create index if not exists player_suspensions_match_idx on public.player_suspensions (match_id);
create index if not exists player_suspensions_created_by_idx on public.player_suspensions (created_by);

create table if not exists public.fine_payment_logs (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  fine_id uuid not null references public.disciplinary_fines(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  action text not null check (action in ('charge', 'full_payment', 'waived')),
  amount numeric(10,2) not null,
  payment_method text,
  payment_reference text,
  receipt_path text,
  notes text,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists fine_payment_logs_league_idx on public.fine_payment_logs (league_id, created_at desc);
create index if not exists fine_payment_logs_fine_idx on public.fine_payment_logs (fine_id);
create index if not exists fine_payment_logs_player_idx on public.fine_payment_logs (player_id);
create index if not exists fine_payment_logs_team_idx on public.fine_payment_logs (team_id);
create index if not exists fine_payment_logs_actor_idx on public.fine_payment_logs (actor_user_id);

-- Sincronización automática de players.sport_status (enabled <-> suspended)
create or replace function private.sync_player_sport_status_from_discipline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player_id uuid;
  v_has_active_suspension boolean;
  v_has_pending_fine boolean;
begin
  v_player_id := coalesce(new.player_id, old.player_id);
  if v_player_id is null then
    return coalesce(new, old);
  end if;

  select exists (
    select 1 from public.player_suspensions ps
    where ps.player_id = v_player_id
      and ps.status = 'active'
      and ps.is_pedagogical = false
      and (
        (ps.measure_unit = 'matches' and ps.matches_served < ps.matches_total)
        or (ps.measure_unit = 'until_date' and (ps.end_date is null or ps.end_date >= current_date))
      )
  ) into v_has_active_suspension;

  select exists (
    select 1 from public.disciplinary_fines df
    where df.player_id = v_player_id
      and df.status = 'pending'
      and df.amount > 0
  ) into v_has_pending_fine;

  update public.players
  set sport_status = case
    when sport_status = 'inactive' then 'inactive'
    when v_has_active_suspension or v_has_pending_fine then 'suspended'
    else 'enabled'
  end
  where id = v_player_id;

  return coalesce(new, old);
end;
$$;

revoke execute on function private.sync_player_sport_status_from_discipline() from public, anon, authenticated;

drop trigger if exists disciplinary_fines_sync_status on public.disciplinary_fines;
create trigger disciplinary_fines_sync_status
  after insert or update or delete on public.disciplinary_fines
  for each row execute function private.sync_player_sport_status_from_discipline();

drop trigger if exists player_suspensions_sync_status on public.player_suspensions;
create trigger player_suspensions_sync_status
  after insert or update or delete on public.player_suspensions
  for each row execute function private.sync_player_sport_status_from_discipline();

-- RLS y permisos
alter table public.discipline_settings enable row level security;
alter table public.disciplinary_fines enable row level security;
alter table public.player_suspensions enable row level security;
alter table public.fine_payment_logs enable row level security;

revoke all on public.discipline_settings, public.disciplinary_fines, public.player_suspensions, public.fine_payment_logs from anon;
grant select, insert, update on public.discipline_settings to authenticated;
grant select, insert, update, delete on public.disciplinary_fines, public.player_suspensions to authenticated;
grant select, insert on public.fine_payment_logs to authenticated;

create policy discipline_settings_select
  on public.discipline_settings for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy discipline_settings_upsert
  on public.discipline_settings for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'discipline.manage')));

create policy discipline_settings_update
  on public.discipline_settings for update to authenticated
  using ((select private.has_league_permission(league_id, 'discipline.manage')))
  with check ((select private.has_league_permission(league_id, 'discipline.manage')));

create policy disciplinary_fines_select
  on public.disciplinary_fines for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.submit'))
    or exists (
      select 1 from public.players p
      where p.id = disciplinary_fines.player_id
        and p.user_id = (select auth.uid())
    )
  );

create policy disciplinary_fines_insert
  on public.disciplinary_fines for insert to authenticated
  with check (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  );

create policy disciplinary_fines_update
  on public.disciplinary_fines for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
  )
  with check (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
  );

create policy disciplinary_fines_delete
  on public.disciplinary_fines for delete to authenticated
  using ((select private.has_league_permission(league_id, 'discipline.manage')));

create policy player_suspensions_select
  on public.player_suspensions for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.submit'))
    or exists (
      select 1 from public.players p
      where p.id = player_suspensions.player_id
        and p.user_id = (select auth.uid())
    )
  );

create policy player_suspensions_insert
  on public.player_suspensions for insert to authenticated
  with check (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  );

create policy player_suspensions_update
  on public.player_suspensions for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  )
  with check (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  );

create policy player_suspensions_delete
  on public.player_suspensions for delete to authenticated
  using ((select private.has_league_permission(league_id, 'discipline.manage')));

create policy fine_payment_logs_select
  on public.fine_payment_logs for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
    or (select private.has_league_permission(league_id, 'audit.view'))
  );

create policy fine_payment_logs_insert
  on public.fine_payment_logs for insert to authenticated
  with check (
    (select private.has_league_permission(league_id, 'discipline.manage'))
    or (select private.has_league_permission(league_id, 'payments.confirm'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
  );

-- Bucket privado para comprobantes de pago de multas
insert into storage.buckets (id, name, public)
values ('payment-receipts', 'payment-receipts', false)
on conflict (id) do nothing;

drop policy if exists payment_receipts_select on storage.objects;
create policy payment_receipts_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-receipts'
    and (
      (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'discipline.manage'))
      or (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'payments.confirm'))
      or (select private.is_platform_super_admin())
    )
  );

drop policy if exists payment_receipts_insert on storage.objects;
create policy payment_receipts_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-receipts'
    and (
      (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'discipline.manage'))
      or (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'payments.confirm'))
    )
  );

drop policy if exists payment_receipts_update on storage.objects;
create policy payment_receipts_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'payment-receipts'
    and (
      (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'discipline.manage'))
      or (select private.has_league_permission((storage.foldername(name))[1]::uuid, 'payments.confirm'))
    )
  );
