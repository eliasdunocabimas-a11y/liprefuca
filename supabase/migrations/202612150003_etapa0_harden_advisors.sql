-- Endurecimiento de seguridad y rendimiento tras verificación de Supabase Advisors

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
revoke execute on function public.protect_super_admin_flag() from public, anon, authenticated;

drop policy if exists permissions_manage_super_admin on public.permissions;

create policy permissions_insert_super_admin
  on public.permissions for insert
  to authenticated
  with check ((select private.is_platform_super_admin()));

create policy permissions_update_super_admin
  on public.permissions for update
  to authenticated
  using ((select private.is_platform_super_admin()))
  with check ((select private.is_platform_super_admin()));

create policy permissions_delete_super_admin
  on public.permissions for delete
  to authenticated
  using ((select private.is_platform_super_admin()));
