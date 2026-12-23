-- Módulo 3: Jugadores, Fichas Digitales, Historial de Equipos, Carnet QR Público y Adjuntos Privados

create sequence if not exists public.player_registration_seq start 1;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  modality_id uuid references public.sports_modalities(id) on delete restrict,
  category_id uuid references public.categories(id) on delete restrict,
  division_id uuid references public.divisions(id) on delete restrict,
  current_team_id uuid references public.teams(id) on delete set null,
  first_name text not null,
  last_name text not null,
  document_type text not null default 'CI' check (document_type in ('CI', 'Pasaporte', 'Licencia')),
  document_number text not null,
  birth_date date,
  nationality text not null default 'Venezolana',
  gender text check (gender in ('M', 'F')),
  phone text,
  email text,
  emergency_contact_name text,
  emergency_contact_phone text,
  blood_type text,
  jersey_number integer check (jersey_number is null or (jersey_number >= 0 and jersey_number <= 999)),
  registration_date date not null default current_date,
  registration_number text not null unique,
  qr_token uuid not null unique default gen_random_uuid(),
  photo_url text,
  id_document_path text,
  minor_authorization_path text,
  sport_status text not null default 'enabled' check (sport_status in ('enabled', 'suspended', 'inactive')),
  user_id uuid references auth.users(id) on delete set null,
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists players_league_document_uidx
  on public.players (league_id, lower(trim(document_number)));

create index if not exists players_league_id_idx on public.players (league_id);
create index if not exists players_modality_id_idx on public.players (modality_id);
create index if not exists players_category_id_idx on public.players (category_id);
create index if not exists players_division_id_idx on public.players (division_id);
create index if not exists players_current_team_id_idx on public.players (current_team_id);
create index if not exists players_user_id_idx on public.players (user_id);
create index if not exists players_created_by_idx on public.players (created_by);

create trigger players_set_updated_at
  before update on public.players
  for each row execute function public.set_updated_at();

create or replace function public.prepare_player_defaults_and_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  seq_val bigint;
  team_league uuid;
  cat_league uuid;
  div_league uuid;
  mod_league uuid;
begin
  if new.registration_number is null or trim(new.registration_number) = '' then
    seq_val := nextval('public.player_registration_seq');
    new.registration_number := 'LF-' || extract(year from current_date)::text || '-' || lpad(seq_val::text, 5, '0');
  end if;

  if new.modality_id is not null then
    select league_id into mod_league from public.sports_modalities where id = new.modality_id;
    if mod_league is null or mod_league <> new.league_id then
      raise exception 'La modalidad no pertenece a la liga indicada';
    end if;
  end if;

  if new.category_id is not null then
    select league_id into cat_league from public.categories where id = new.category_id;
    if cat_league is null or cat_league <> new.league_id then
      raise exception 'La categoría no pertenece a la liga indicada';
    end if;
  end if;

  if new.division_id is not null then
    select league_id into div_league from public.divisions where id = new.division_id;
    if div_league is null or div_league <> new.league_id then
      raise exception 'La división no pertenece a la liga indicada';
    end if;
  end if;

  if new.current_team_id is not null then
    select league_id into team_league from public.teams where id = new.current_team_id;
    if team_league is null or team_league <> new.league_id then
      raise exception 'El equipo asignado no pertenece a la liga indicada';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.prepare_player_defaults_and_validate() from public, anon, authenticated;

create trigger players_prepare_and_validate
  before insert or update on public.players
  for each row execute function public.prepare_player_defaults_and_validate();

-- Historial de equipos por jugador
create table if not exists public.player_team_history (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  season_id uuid references public.seasons(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  jersey_number integer,
  start_date date not null default current_date,
  end_date date,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists player_team_history_league_id_idx on public.player_team_history (league_id);
create index if not exists player_team_history_player_id_idx on public.player_team_history (player_id);
create index if not exists player_team_history_team_id_idx on public.player_team_history (team_id);
create index if not exists player_team_history_season_id_idx on public.player_team_history (season_id);
create index if not exists player_team_history_category_id_idx on public.player_team_history (category_id);

-- Registra automáticamente cambios de equipo en el historial
create or replace function public.log_player_team_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.current_team_id is not null then
    insert into public.player_team_history (
      league_id, player_id, team_id, category_id, jersey_number, start_date, notes
    ) values (
      new.league_id, new.id, new.current_team_id, new.category_id, new.jersey_number, new.registration_date, 'Inscripción inicial'
    );
  elsif tg_op = 'UPDATE' and new.current_team_id is distinct from old.current_team_id then
    update public.player_team_history
    set end_date = current_date
    where player_id = new.id and end_date is null;

    if new.current_team_id is not null then
      insert into public.player_team_history (
        league_id, player_id, team_id, category_id, jersey_number, start_date, notes
      ) values (
        new.league_id, new.id, new.current_team_id, new.category_id, new.jersey_number, current_date, 'Asignación / Cambio de equipo'
      );
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.log_player_team_history() from public, anon, authenticated;

create trigger players_log_team_history
  after insert or update on public.players
  for each row execute function public.log_player_team_history();

-- Proyección pública no-PII exclusiva para validación QR del carnet (JUG-02A)
create table if not exists public.public_player_cards (
  player_id uuid primary key references public.players(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  qr_token uuid not null unique,
  registration_number text not null unique,
  full_name text not null,
  photo_url text,
  sport_status text not null check (sport_status in ('enabled', 'suspended', 'inactive')),
  league_name text not null,
  league_short_name text not null,
  league_logo_url text,
  league_primary_color text not null,
  team_name text,
  team_crest_url text,
  modality_name text,
  category_name text,
  division_name text,
  updated_at timestamptz not null default now()
);

create index if not exists public_player_cards_league_id_idx on public.public_player_cards (league_id);

create or replace function public.sync_public_player_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_league record;
  v_team record;
  v_mod_name text;
  v_cat_name text;
  v_div_name text;
begin
  select name, short_name, logo_url, primary_color
  into v_league
  from public.leagues
  where id = new.league_id;

  if new.current_team_id is not null then
    select name, crest_url into v_team from public.teams where id = new.current_team_id;
  end if;

  if new.modality_id is not null then
    select name into v_mod_name from public.sports_modalities where id = new.modality_id;
  end if;

  if new.category_id is not null then
    select name into v_cat_name from public.categories where id = new.category_id;
  end if;

  if new.division_id is not null then
    select name into v_div_name from public.divisions where id = new.division_id;
  end if;

  insert into public.public_player_cards (
    player_id, league_id, qr_token, registration_number, full_name, photo_url, sport_status,
    league_name, league_short_name, league_logo_url, league_primary_color,
    team_name, team_crest_url, modality_name, category_name, division_name, updated_at
  )
  values (
    new.id, new.league_id, new.qr_token, new.registration_number,
    trim(new.first_name || ' ' || new.last_name), new.photo_url, new.sport_status,
    coalesce(v_league.name, 'LIPRE FUCA'), coalesce(v_league.short_name, 'LIPRE FUCA'),
    v_league.logo_url, coalesce(v_league.primary_color, '#C8102E'),
    v_team.name, v_team.crest_url, v_mod_name, v_cat_name, v_div_name, now()
  )
  on conflict (player_id) do update set
    qr_token = excluded.qr_token,
    registration_number = excluded.registration_number,
    full_name = excluded.full_name,
    photo_url = excluded.photo_url,
    sport_status = excluded.sport_status,
    league_name = excluded.league_name,
    league_short_name = excluded.league_short_name,
    league_logo_url = excluded.league_logo_url,
    league_primary_color = excluded.league_primary_color,
    team_name = excluded.team_name,
    team_crest_url = excluded.team_crest_url,
    modality_name = excluded.modality_name,
    category_name = excluded.category_name,
    division_name = excluded.division_name,
    updated_at = now();

  return new;
end;
$$;

revoke execute on function public.sync_public_player_card() from public, anon, authenticated;

create trigger players_sync_public_card
  after insert or update on public.players
  for each row execute function public.sync_public_player_card();

-- RLS de players (anon BLOQUEADO completamente; solo admins de jugadores o el propio jugador autenticado)
alter table public.players enable row level security;
revoke all on public.players from anon;
grant select, insert, update, delete on public.players to authenticated;

create policy players_select_authorized
  on public.players for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'discipline.manage'))
  );

create policy players_insert_authorized
  on public.players for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'players.manage')));

create policy players_update_authorized
  on public.players for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'players.manage')))
  with check ((select private.has_league_permission(league_id, 'players.manage')));

create policy players_delete_authorized
  on public.players for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'players.manage')));

-- RLS de player_team_history
alter table public.player_team_history enable row level security;
revoke all on public.player_team_history from anon;
grant select, insert, update, delete on public.player_team_history to authenticated;

create policy player_team_history_select_authorized
  on public.player_team_history for select
  to authenticated
  using (
    (select private.has_league_permission(league_id, 'players.manage'))
    or exists (
      select 1 from public.players p
      where p.id = player_id and p.user_id = (select auth.uid())
    )
  );

create policy player_team_history_manage_authorized
  on public.player_team_history for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'players.manage')));

-- RLS de public_player_cards (lectura pública acotada sin PII)
alter table public.public_player_cards enable row level security;
revoke all on public.public_player_cards from anon, authenticated;
grant select on public.public_player_cards to anon, authenticated;

create policy public_player_cards_select_active_league
  on public.public_player_cards for select
  to anon, authenticated
  using ((select private.is_league_active(league_id)));

-- Permitir también que quien tenga players.manage administre plantillas de importación de jugadores
drop policy if exists import_column_templates_insert_authorized on public.import_column_templates;
drop policy if exists import_column_templates_update_authorized on public.import_column_templates;
drop policy if exists import_column_templates_delete_authorized on public.import_column_templates;

create policy import_column_templates_insert_authorized
  on public.import_column_templates for insert
  to authenticated
  with check (
    (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'players.manage'))
  );

create policy import_column_templates_update_authorized
  on public.import_column_templates for update
  to authenticated
  using (
    (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'players.manage'))
  )
  with check (
    (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'players.manage'))
  );

create policy import_column_templates_delete_authorized
  on public.import_column_templates for delete
  to authenticated
  using (
    is_system_protected = false
    and (
      (select private.has_league_permission(league_id, 'teams.manage'))
      or (select private.has_league_permission(league_id, 'players.manage'))
    )
  );

drop policy if exists import_batches_select_authorized on public.import_batches;
drop policy if exists import_batches_insert_authorized on public.import_batches;

create policy import_batches_select_authorized
  on public.import_batches for select
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'teams.manage'))
    or (select private.has_league_permission(league_id, 'players.manage'))
    or (select private.has_league_permission(league_id, 'audit.view'))
  );

create policy import_batches_insert_authorized
  on public.import_batches for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (select private.has_league_permission(league_id, 'teams.manage'))
      or (select private.has_league_permission(league_id, 'players.manage'))
    )
  );

-- Permitir subir fotos de jugador en league-assets con players.manage
drop policy if exists league_assets_authenticated_insert on storage.objects;
drop policy if exists league_assets_authenticated_update on storage.objects;
drop policy if exists league_assets_authenticated_delete on storage.objects;

create policy league_assets_authenticated_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'league-assets'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (
          (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'leagues.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'teams.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
        )
      )
    )
  );

create policy league_assets_authenticated_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'league-assets'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (
          (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'leagues.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'teams.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
        )
      )
    )
  )
  with check (
    bucket_id = 'league-assets'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (
          (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'leagues.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'teams.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
        )
      )
    )
  );

create policy league_assets_authenticated_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'league-assets'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (
          (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'leagues.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'teams.manage'))
          or (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
        )
      )
    )
  );

-- Bucket PRIVADO para documentos de identidad y autorizaciones de menores
insert into storage.buckets (id, name, public)
values ('player-documents', 'player-documents', false)
on conflict (id) do nothing;

create policy player_documents_authorized_select
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'player-documents'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
      )
    )
  );

create policy player_documents_authorized_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'player-documents'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
      )
    )
  );

create policy player_documents_authorized_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'player-documents'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
      )
    )
  )
  with check (
    bucket_id = 'player-documents'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
      )
    )
  );

create policy player_documents_authorized_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'player-documents'
    and (
      (select private.is_platform_super_admin())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and (select private.has_league_permission(((storage.foldername(name))[1])::uuid, 'players.manage'))
      )
    )
  );

-- Seed de columnas personalizables iniciales para importación de Jugadores en LIPRE FUCA
with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
)
insert into public.import_column_templates (
  league_id, entity_type, column_key, header_label, target_field,
  is_required, is_active, is_system_protected, sort_order
)
select
  tl.id, 'players', c.c_key, c.h_label, c.t_field, c.req, true, c.prot, c.s_order
from target_league tl
cross join (
  values
    ('nombres', 'nombres', 'first_name', true, true, 1),
    ('apellidos', 'apellidos', 'last_name', true, true, 2),
    ('tipo_documento', 'tipo_documento', 'document_type', false, false, 3),
    ('documento_identidad', 'documento_identidad', 'document_number', true, true, 4),
    ('fecha_nacimiento', 'fecha_nacimiento', 'birth_date', false, false, 5),
    ('nacionalidad', 'nacionalidad', 'nationality', false, false, 6),
    ('genero', 'genero', 'gender', false, false, 7),
    ('telefono', 'telefono', 'phone', false, false, 8),
    ('correo', 'correo', 'email', false, false, 9),
    ('contacto_emergencia', 'contacto_emergencia', 'emergency_contact_name', false, false, 10),
    ('telefono_emergencia', 'telefono_emergencia', 'emergency_contact_phone', false, false, 11),
    ('tipo_sangre', 'tipo_sangre', 'blood_type', false, false, 12),
    ('equipo', 'equipo', 'team', false, false, 13),
    ('modalidad', 'modalidad', 'modality', false, false, 14),
    ('categoria', 'categoria', 'category', false, false, 15),
    ('division', 'division', 'division', false, false, 16),
    ('numero_camiseta', 'numero_camiseta', 'jersey_number', false, false, 17),
    ('estado_deportivo', 'estado_deportivo', 'sport_status', false, false, 18)
) as c(c_key, h_label, t_field, req, prot, s_order)
on conflict (league_id, entity_type, column_key) do nothing;
