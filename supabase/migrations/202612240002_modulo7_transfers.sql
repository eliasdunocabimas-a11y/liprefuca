-- Módulo 7: Traspasos individuales, masivos, solvencia, cierre de anexos y jugador en tránsito (mismo club)

alter table public.tournaments
  add column if not exists annexes_closed boolean not null default false,
  add column if not exists annexes_closed_at timestamptz;

alter table public.teams
  add column if not exists club_name text;

create table if not exists public.transfer_settings (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  transfer_fee numeric(10,2) not null default 10.00 check (transfer_fee >= 0),
  league_share_pct numeric(5,2) not null default 50.00 check (league_share_pct >= 0 and league_share_pct <= 100),
  origin_club_share_pct numeric(5,2) not null default 50.00 check (origin_club_share_pct >= 0 and origin_club_share_pct <= 100),
  block_after_annexes_close boolean not null default true,
  require_solvency boolean not null default true,
  allow_transit_only_same_club boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists transfer_settings_updated_by_idx
  on public.transfer_settings (updated_by);

insert into public.transfer_settings (league_id)
select id from public.leagues
on conflict (league_id) do nothing;

create table if not exists public.player_transfers (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  player_id uuid not null references public.players(id) on delete cascade,
  transfer_type text not null default 'club_transfer' check (transfer_type in ('club_transfer', 'same_club_transit')),
  origin_team_id uuid references public.teams(id) on delete set null,
  destination_team_id uuid not null references public.teams(id) on delete restrict,
  origin_category_id uuid references public.categories(id) on delete set null,
  destination_category_id uuid references public.categories(id) on delete set null,
  destination_division_id uuid references public.divisions(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'requested', 'pending_approval', 'approved', 'rejected', 'cancelled')),
  solvency_verified boolean not null default false,
  solvency_notes text,
  fee_amount numeric(10,2) not null default 10.00 check (fee_amount >= 0),
  league_fee_share numeric(10,2) not null default 5.00 check (league_fee_share >= 0),
  origin_club_fee_share numeric(10,2) not null default 5.00 check (origin_club_fee_share >= 0),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'waived')),
  payment_reference text,
  requested_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  decision_reason text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists player_transfers_league_idx on public.player_transfers (league_id, status);
create index if not exists player_transfers_player_idx on public.player_transfers (player_id, created_at desc);
create index if not exists player_transfers_tournament_idx on public.player_transfers (tournament_id);
create index if not exists player_transfers_origin_team_idx on public.player_transfers (origin_team_id);
create index if not exists player_transfers_dest_team_idx on public.player_transfers (destination_team_id);
create index if not exists player_transfers_origin_cat_idx on public.player_transfers (origin_category_id);
create index if not exists player_transfers_dest_cat_idx on public.player_transfers (destination_category_id);
create index if not exists player_transfers_dest_div_idx on public.player_transfers (destination_division_id);
create index if not exists player_transfers_requested_by_idx on public.player_transfers (requested_by);
create index if not exists player_transfers_reviewed_by_idx on public.player_transfers (reviewed_by);
create index if not exists player_transfers_created_by_idx on public.player_transfers (created_by);

alter table public.transfer_settings enable row level security;
alter table public.player_transfers enable row level security;

revoke all on public.transfer_settings, public.player_transfers from anon;
grant select, insert, update on public.transfer_settings to authenticated;
grant select, insert, update, delete on public.player_transfers to authenticated;

create policy transfer_settings_select
  on public.transfer_settings for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy transfer_settings_insert
  on public.transfer_settings for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'transfers.manage')));

create policy transfer_settings_update
  on public.transfer_settings for update to authenticated
  using ((select private.has_league_permission(league_id, 'transfers.manage')))
  with check ((select private.has_league_permission(league_id, 'transfers.manage')));

create policy player_transfers_select
  on public.player_transfers for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'transfers.manage'))
    or (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'players.manage'))
    or exists (
      select 1 from public.players p
      where p.id = player_transfers.player_id
        and p.user_id = (select auth.uid())
    )
  );

create policy player_transfers_insert
  on public.player_transfers for insert to authenticated
  with check ((select private.has_league_permission(league_id, 'transfers.manage')));

create policy player_transfers_update
  on public.player_transfers for update to authenticated
  using ((select private.has_league_permission(league_id, 'transfers.manage')))
  with check ((select private.has_league_permission(league_id, 'transfers.manage')));

create policy player_transfers_delete
  on public.player_transfers for delete to authenticated
  using ((select private.has_league_permission(league_id, 'transfers.manage')));
