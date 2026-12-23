-- Ventana configurable por liga para que el árbitro modifique un informe aprobado
-- registrando motivo obligatorio, usuario, fecha y hora exacta en auditoría.

alter table public.leagues
  add column if not exists referee_edit_window_hours integer not null default 72
  check (referee_edit_window_hours >= 0 and referee_edit_window_hours <= 720);

alter table public.match_reports
  add column if not exists last_edit_reason text,
  add column if not exists last_edited_at timestamptz,
  add column if not exists last_edited_by uuid references auth.users(id) on delete set null;

create index if not exists match_reports_last_edited_by_idx
  on public.match_reports (last_edited_by);

create or replace function private.can_referee_edit_approved_report(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.match_reports mr
    join public.leagues l on l.id = mr.league_id
    where mr.id = p_report_id
      and mr.status = 'approved'
      and mr.referee_user_id = (select auth.uid())
      and (select private.has_league_permission(mr.league_id, 'reports.submit'))
      and l.referee_edit_window_hours > 0
      and now() <= coalesce(mr.approved_at, mr.submitted_at, mr.created_at)
        + make_interval(hours => l.referee_edit_window_hours)
  );
$$;

revoke execute on function private.can_referee_edit_approved_report(uuid) from public, anon;
grant execute on function private.can_referee_edit_approved_report(uuid) to authenticated;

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
        (
          mr.status = 'approved'
          and (
            (select private.has_league_permission(mr.league_id, 'reports.audit_edit'))
            or (select private.can_referee_edit_approved_report(mr.id))
          )
        )
        or (
          mr.status <> 'approved'
          and private.can_referee_edit_report(mr.match_id, mr.league_id)
        )
      )
  );
$$;

create or replace function public.guard_approved_report_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'approved' then
    if not (
      (select private.has_league_permission(old.league_id, 'reports.audit_edit'))
      or (select private.can_referee_edit_approved_report(old.id))
    ) then
      raise exception 'El informe aprobado ya no puede modificarse sin permiso reports.audit_edit (ventana expirada o usuario no asignado).';
    end if;

    if length(trim(coalesce(new.last_edit_reason, ''))) < 3 then
      raise exception 'Debes indicar un motivo obligatorio para modificar un informe arbitral aprobado.';
    end if;

    new.last_edit_reason := trim(new.last_edit_reason);
    new.last_edited_at := now();
    new.last_edited_by := coalesce((select auth.uid()), new.last_edited_by);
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
    if not (
      (select private.has_league_permission(v_league_id, 'reports.audit_edit'))
      or (select private.can_referee_edit_approved_report(v_report_id))
    ) then
      raise exception 'No se pueden modificar eventos de un informe aprobado fuera de la ventana autorizada.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop policy if exists matches_manage_update on public.matches;
create policy matches_manage_update
  on public.matches for update to authenticated
  using (
    (select private.has_league_permission(league_id, 'tournaments.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.audit_edit'))
    or exists (
      select 1 from public.match_reports mr
      where mr.match_id = matches.id
        and (select private.can_referee_edit_approved_report(mr.id))
    )
  )
  with check (
    (select private.has_league_permission(league_id, 'tournaments.manage'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or (select private.has_league_permission(league_id, 'reports.audit_edit'))
    or exists (
      select 1 from public.match_reports mr
      where mr.match_id = matches.id
        and (select private.can_referee_edit_approved_report(mr.id))
    )
  );

drop policy if exists match_reports_update_authorized on public.match_reports;
create policy match_reports_update_authorized
  on public.match_reports for update to authenticated
  using (
    (
      status = 'approved'
      and (
        (select private.has_league_permission(league_id, 'reports.audit_edit'))
        or (select private.can_referee_edit_approved_report(id))
      )
    )
    or (status <> 'approved' and (select private.can_referee_edit_report(match_id, league_id)))
  )
  with check (
    (
      status = 'approved'
      and (
        (select private.has_league_permission(league_id, 'reports.approve'))
        or (select private.has_league_permission(league_id, 'reports.audit_edit'))
        or (select private.can_referee_edit_approved_report(id))
      )
    )
    or (status <> 'approved' and (select private.can_referee_edit_report(match_id, league_id)))
  );

drop policy if exists match_report_audits_select_authorized on public.match_report_audits;
create policy match_report_audits_select_authorized
  on public.match_report_audits for select to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.has_league_permission(league_id, 'audit.view'))
    or (select private.has_league_permission(league_id, 'reports.approve'))
    or edited_by = (select auth.uid())
    or exists (
      select 1 from public.match_reports mr
      where mr.id = match_report_audits.report_id
        and mr.referee_user_id = (select auth.uid())
    )
  );

drop policy if exists match_report_audits_insert_authorized on public.match_report_audits;
create policy match_report_audits_insert_authorized
  on public.match_report_audits for insert to authenticated
  with check (
    edited_by = (select auth.uid())
    and (
      (select private.has_league_permission(league_id, 'reports.audit_edit'))
      or (select private.can_referee_edit_approved_report(report_id))
    )
  );
