-- Etapa 0: Núcleo multi-liga, Super Usuario, RBAC dinámico por liga, Auditoría y Storage de identidad
-- Sigue las buenas prácticas de Supabase Postgres (RLS en todas las tablas públicas, índices en FKs, search_path fijo)

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Función utilitaria para timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Perfiles de usuario (vinculados a auth.users)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  is_platform_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

-- Evita auto-escalamiento a super admin desde el cliente
create or replace function public.protect_super_admin_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_is_super boolean;
begin
  if new.is_platform_super_admin is distinct from old.is_platform_super_admin then
    -- Permitir solo si lo ejecuta postgres/service_role (auth.uid() null en SQL admin) o un super admin existente
    if auth.uid() is not null then
      select exists (
        select 1 from public.user_profiles
        where id = auth.uid() and is_platform_super_admin = true
      ) into caller_is_super;
      if not coalesce(caller_is_super, false) then
        raise exception 'Solo un Super Admin de plataforma puede modificar el estado de super administrador';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger user_profiles_protect_super_admin
  before update on public.user_profiles
  for each row execute function public.protect_super_admin_flag();

-- Alta automática de perfil al registrarse en Supabase Auth
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (id, full_name, email, is_platform_super_admin)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'usuario'), '@', 1)),
    new.email,
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 2. Ligas independientes (multi-tenant)
create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text not null,
  slug text not null unique,
  rif text,
  country text not null default 'Venezuela',
  city text,
  logo_url text,
  primary_color text not null default '#C8102E',
  secondary_color text not null default '#FFFFFF',
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leagues_created_by_idx on public.leagues (created_by);
create index if not exists leagues_is_active_idx on public.leagues (is_active);

create trigger leagues_set_updated_at
  before update on public.leagues
  for each row execute function public.set_updated_at();

-- 3. Catálogo de permisos granulares
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  module text not null,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

-- 4. Perfiles dinámicos por liga
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, slug)
);

create index if not exists roles_league_id_idx on public.roles (league_id);

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

-- 5. Permisos asignados a cada perfil dinámico
create table if not exists public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (role_id, permission_id)
);

create index if not exists role_permissions_role_id_idx on public.role_permissions (role_id);
create index if not exists role_permissions_permission_id_idx on public.role_permissions (permission_id);

-- 6. Miembros de cada liga con su perfil asignado
create table if not exists public.league_members (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'inactive', 'suspended')),
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, user_id)
);

create index if not exists league_members_league_id_idx on public.league_members (league_id);
create index if not exists league_members_user_id_idx on public.league_members (user_id);
create index if not exists league_members_role_id_idx on public.league_members (role_id);
create index if not exists league_members_assigned_by_idx on public.league_members (assigned_by);

create trigger league_members_set_updated_at
  before update on public.league_members
  for each row execute function public.set_updated_at();

-- Valida que el rol asignado pertenezca a la misma liga
create or replace function public.validate_league_member_role()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  role_league uuid;
begin
  select league_id into role_league from public.roles where id = new.role_id;
  if role_league is null or role_league <> new.league_id then
    raise exception 'El perfil asignado no pertenece a la liga indicada';
  end if;
  return new;
end;
$$;

create trigger league_members_validate_role
  before insert or update on public.league_members
  for each row execute function public.validate_league_member_role();

-- 7. Auditoría inmutable
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  league_id uuid references public.leagues(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_league_id_idx on public.audit_logs (league_id);
create index if not exists audit_logs_actor_user_id_idx on public.audit_logs (actor_user_id);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);

-- Funciones privadas de autorización para RLS (no expuestas vía PostgREST)
create or replace function private.is_platform_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.user_profiles up
    where up.id = (select auth.uid())
      and up.is_platform_super_admin = true
  );
$$;

create or replace function private.is_league_member(p_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.league_members lm
    where lm.league_id = p_league_id
      and lm.user_id = (select auth.uid())
      and lm.status = 'active'
  );
$$;

create or replace function private.has_league_permission(p_league_id uuid, p_permission_code text)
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
        where lm.league_id = p_league_id
          and lm.user_id = (select auth.uid())
          and lm.status = 'active'
          and r.is_active = true
          and p.code = p_permission_code
      )
    );
$$;

create or replace function private.can_manage_role(p_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.roles r
    where r.id = p_role_id
      and private.has_league_permission(r.league_id, 'roles.manage')
  );
$$;

create or replace function private.can_view_role(p_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.roles r
    where r.id = p_role_id
      and (
        private.is_platform_super_admin()
        or private.is_league_member(r.league_id)
      )
  );
$$;

revoke execute on function private.is_platform_super_admin() from public, anon;
revoke execute on function private.is_league_member(uuid) from public, anon;
revoke execute on function private.has_league_permission(uuid, text) from public, anon;
revoke execute on function private.can_manage_role(uuid) from public, anon;
revoke execute on function private.can_view_role(uuid) from public, anon;

grant execute on function private.is_platform_super_admin() to authenticated;
grant execute on function private.is_league_member(uuid) to authenticated;
grant execute on function private.has_league_permission(uuid, text) to authenticated;
grant execute on function private.can_manage_role(uuid) to authenticated;
grant execute on function private.can_view_role(uuid) to authenticated;

-- Activación de RLS en todas las tablas públicas
alter table public.user_profiles enable row level security;
alter table public.leagues enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.league_members enable row level security;
alter table public.audit_logs enable row level security;

-- Políticas de user_profiles
create policy user_profiles_select_own_or_super
  on public.user_profiles for select
  to authenticated
  using (id = (select auth.uid()) or (select private.is_platform_super_admin()));

create policy user_profiles_update_own_or_super
  on public.user_profiles for update
  to authenticated
  using (id = (select auth.uid()) or (select private.is_platform_super_admin()))
  with check (id = (select auth.uid()) or (select private.is_platform_super_admin()));

-- Políticas y permisos mínimos en leagues + vista pública segura
revoke all on public.leagues from anon;
grant select (id, name, short_name, slug, logo_url, primary_color, secondary_color, is_active) on public.leagues to anon;
grant select, insert, update, delete on public.leagues to authenticated;

create policy leagues_select_public_active
  on public.leagues for select
  to anon
  using (is_active = true);

create policy leagues_select_authenticated
  on public.leagues for select
  to authenticated
  using (
    is_active = true
    or (select private.is_platform_super_admin())
    or (select private.is_league_member(id))
  );

create policy leagues_insert_super_admin
  on public.leagues for insert
  to authenticated
  with check ((select private.is_platform_super_admin()));

create policy leagues_update_authorized
  on public.leagues for update
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(id, 'leagues.manage'))
  )
  with check (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(id, 'leagues.manage'))
  );

create policy leagues_delete_super_admin
  on public.leagues for delete
  to authenticated
  using ((select private.is_platform_super_admin()));

create or replace view public.public_leagues
with (security_invoker = true) as
  select id, name, short_name, slug, logo_url, primary_color, secondary_color
  from public.leagues
  where is_active = true;

grant select on public.public_leagues to anon, authenticated;

-- Políticas de permissions
grant select on public.permissions to authenticated;
grant insert, update, delete on public.permissions to authenticated;

create policy permissions_select_authenticated
  on public.permissions for select
  to authenticated
  using (true);

create policy permissions_manage_super_admin
  on public.permissions for all
  to authenticated
  using ((select private.is_platform_super_admin()))
  with check ((select private.is_platform_super_admin()));

-- Políticas de roles dinámicos
grant select, insert, update, delete on public.roles to authenticated;

create policy roles_select_member_or_super
  on public.roles for select
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.is_league_member(league_id))
  );

create policy roles_insert_authorized
  on public.roles for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'roles.manage')));

create policy roles_update_authorized
  on public.roles for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'roles.manage')))
  with check ((select private.has_league_permission(league_id, 'roles.manage')));

create policy roles_delete_authorized
  on public.roles for delete
  to authenticated
  using (
    is_system = false
    and (select private.has_league_permission(league_id, 'roles.manage'))
  );

-- Políticas de role_permissions
grant select, insert, delete on public.role_permissions to authenticated;

create policy role_permissions_select_member_or_super
  on public.role_permissions for select
  to authenticated
  using ((select private.can_view_role(role_id)));

create policy role_permissions_insert_authorized
  on public.role_permissions for insert
  to authenticated
  with check ((select private.can_manage_role(role_id)));

create policy role_permissions_delete_authorized
  on public.role_permissions for delete
  to authenticated
  using ((select private.can_manage_role(role_id)));

-- Políticas de league_members
grant select, insert, update, delete on public.league_members to authenticated;

create policy league_members_select_authorized
  on public.league_members for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'members.manage'))
  );

create policy league_members_insert_authorized
  on public.league_members for insert
  to authenticated
  with check ((select private.has_league_permission(league_id, 'members.manage')));

create policy league_members_update_authorized
  on public.league_members for update
  to authenticated
  using ((select private.has_league_permission(league_id, 'members.manage')))
  with check ((select private.has_league_permission(league_id, 'members.manage')));

create policy league_members_delete_authorized
  on public.league_members for delete
  to authenticated
  using ((select private.has_league_permission(league_id, 'members.manage')));

-- Políticas de audit_logs (inmutable)
grant select, insert on public.audit_logs to authenticated;

create policy audit_logs_select_authorized
  on public.audit_logs for select
  to authenticated
  using (
    (select private.is_platform_super_admin())
    or (league_id is not null and (select private.has_league_permission(league_id, 'audit.view')))
  );

create policy audit_logs_insert_authenticated
  on public.audit_logs for insert
  to authenticated
  with check (
    actor_user_id = (select auth.uid())
    and (
      (select private.is_platform_super_admin())
      or (league_id is not null and (select private.is_league_member(league_id)))
    )
  );

-- Storage bucket para logos de liga y escudos de equipo
insert into storage.buckets (id, name, public)
values ('league-assets', 'league-assets', true)
on conflict (id) do nothing;

create policy league_assets_public_read
  on storage.objects for select
  to public
  using (bucket_id = 'league-assets');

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
        )
      )
    )
  );
