-- Corrige permisos de acceso Data API para user_profiles y secuencia de carnet de jugadores

grant select, update on public.user_profiles to authenticated;
grant usage, select on sequence public.player_registration_seq to authenticated;
