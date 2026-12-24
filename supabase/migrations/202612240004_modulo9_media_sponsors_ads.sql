-- Módulo 9: Videos, Piezas Gráficas (enlace compartible en portal), Patrocinadores, Campañas y Métricas

create table if not exists public.match_videos (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  title text not null,
  category_tag text not null default 'partido' check (category_tag in ('partido', 'jugada', 'resumen')),
  video_url text not null,
  storage_path text,
  is_public boolean not null default true,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists match_videos_league_idx on public.match_videos (league_id, is_public);
create index if not exists match_videos_tournament_idx on public.match_videos (tournament_id);
create index if not exists match_videos_match_idx on public.match_videos (match_id);
create index if not exists match_videos_created_by_idx on public.match_videos (created_by);

create table if not exists public.match_graphic_cards (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  report_id uuid references public.match_reports(id) on delete set null,
  headline text not null,
  highlight_note text,
  accent_color text,
  is_public boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists match_graphic_cards_league_idx on public.match_graphic_cards (league_id, is_public);
create index if not exists match_graphic_cards_match_idx on public.match_graphic_cards (match_id);
create index if not exists match_graphic_cards_report_idx on public.match_graphic_cards (report_id);
create index if not exists match_graphic_cards_created_by_idx on public.match_graphic_cards (created_by);

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  name text not null,
  contact_name text,
  contact_phone text,
  contact_email text,
  contract_amount numeric(10,2) not null default 0 check (contract_amount >= 0),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'overdue')),
  payment_reference text,
  contract_start date,
  contract_end date,
  is_active boolean not null default true,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists sponsors_league_idx on public.sponsors (league_id, is_active);
create index if not exists sponsors_created_by_idx on public.sponsors (created_by);

create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  title text not null,
  placement text not null check (placement in ('entry_interstitial', 'home_banner')),
  image_url text not null,
  target_url text,
  cta_text text,
  start_date date not null,
  end_date date not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'finished')),
  skip_after_seconds integer not null default 5 check (skip_after_seconds >= 0 and skip_after_seconds <= 60),
  launch_delay_seconds integer not null default 5 check (launch_delay_seconds >= 0 and launch_delay_seconds <= 60),
  effective_view_seconds integer not null default 3 check (effective_view_seconds >= 1 and effective_view_seconds <= 60),
  frequency_mode text not null default 'once_per_session' check (frequency_mode in ('once_per_session', 'once_per_hours')),
  frequency_hours integer not null default 24 check (frequency_hours >= 1),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists ad_campaigns_league_idx on public.ad_campaigns (league_id, status, placement);
create index if not exists ad_campaigns_sponsor_idx on public.ad_campaigns (sponsor_id);
create index if not exists ad_campaigns_created_by_idx on public.ad_campaigns (created_by);

create table if not exists public.ad_events (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  event_type text not null check (event_type in ('impression', 'effective_view', 'click')),
  visitor_session_key text,
  created_at timestamptz not null default now()
);

create index if not exists ad_events_league_idx on public.ad_events (league_id, campaign_id, event_type);
create index if not exists ad_events_campaign_idx on public.ad_events (campaign_id);

-- RLS y grants
alter table public.match_videos enable row level security;
alter table public.match_graphic_cards enable row level security;
alter table public.sponsors enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_events enable row level security;

revoke all on public.sponsors from anon;
grant select on public.match_videos, public.match_graphic_cards, public.ad_campaigns to anon;
grant insert on public.ad_events to anon;
grant select, insert, update, delete on public.match_videos, public.match_graphic_cards, public.sponsors, public.ad_campaigns to authenticated;
grant select, insert on public.ad_events to authenticated;

create policy match_videos_select_public
  on public.match_videos for select to anon, authenticated
  using (
    (is_public = true and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'videos.manage'))
  );

create policy match_videos_manage
  on public.match_videos for all to authenticated
  using ((select private.has_league_permission(league_id, 'videos.manage')))
  with check ((select private.has_league_permission(league_id, 'videos.manage')));

create policy match_graphic_cards_select_public
  on public.match_graphic_cards for select to anon, authenticated
  using (
    (is_public = true and (select private.is_league_active(league_id)))
    or (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'videos.manage'))
  );

create policy match_graphic_cards_manage
  on public.match_graphic_cards for all to authenticated
  using ((select private.has_league_permission(league_id, 'videos.manage')))
  with check ((select private.has_league_permission(league_id, 'videos.manage')));

create policy sponsors_select_authorized
  on public.sponsors for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'ads.manage'))
  );

create policy sponsors_manage
  on public.sponsors for all to authenticated
  using ((select private.has_league_permission(league_id, 'ads.manage')))
  with check ((select private.has_league_permission(league_id, 'ads.manage')));

create policy ad_campaigns_select_public
  on public.ad_campaigns for select to anon, authenticated
  using (
    (
      status = 'active'
      and current_date between start_date and end_date
      and (select private.is_league_active(league_id))
    )
    or (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'ads.manage'))
  );

create policy ad_campaigns_manage
  on public.ad_campaigns for all to authenticated
  using ((select private.has_league_permission(league_id, 'ads.manage')))
  with check ((select private.has_league_permission(league_id, 'ads.manage')));

create policy ad_events_select_authorized
  on public.ad_events for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'ads.manage'))
  );

create policy ad_events_insert_active_campaign
  on public.ad_events for insert to anon, authenticated
  with check (
    exists (
      select 1 from public.ad_campaigns c
      where c.id = ad_events.campaign_id
        and c.league_id = ad_events.league_id
        and c.status = 'active'
        and current_date between c.start_date and c.end_date
    )
  );
