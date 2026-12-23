# Base de Datos — Etapa 0 y Módulos 1 al 4

## Migraciones aplicadas
- `supabase/migrations/202612150001_etapa0_core_multileague_rbac.sql`
- `supabase/migrations/202612150002_etapa0_seed_core.sql`
- `supabase/migrations/202612150003_etapa0_harden_advisors.sql`
- `supabase/migrations/202612150004_etapa1_competition_structure.sql`
- `supabase/migrations/202612150005_etapa1_seed_liprefuca_structure.sql`
- `supabase/migrations/202612230001_modulo2_teams_and_import_templates.sql`
- `supabase/migrations/202612230002_modulo3_players_and_carnets.sql`
- `supabase/migrations/202612230003_fix_user_profiles_and_seq_grants.sql`
- `supabase/migrations/202612230004_modulo4_tournaments_calendar_matches.sql`

## Tablas y Storage en Supabase
- **Etapa 0 (Núcleo y RBAC):** `user_profiles`, `leagues`, `public_leagues`, `permissions`, `roles`, `role_permissions`, `league_members`, `audit_logs`, Storage `league-assets`, Edge Function `manage-league-user`.
- **Módulo 1 (Estructura deportiva configurable):** `sports_modalities`, `seasons`, `categories`, `divisions`.
- **Módulo 2 (Equipos e importación):** `teams`, `public_teams`, `import_column_templates`, `import_batches`.
- **Módulo 3 (Jugadores, Carnets QR y Adjuntos Privados):** `players`, `player_team_history`, `public_player_cards`, Storage privado `player-documents`.
- **Módulo 4 (Torneos, Calendario y Partidos):**
  - `tournaments` (formato, puntos 3/1/0 configurables, forfait `2×0`, descuento abandono `-3`, goleada técnica `9` goles, ida/vuelta).
  - `tournament_teams` (equipos participantes y grupo).
  - `tournament_stages` (fases regular, grupos, eliminatorias, semifinales, final).
  - `matchdays` (jornadas).
  - `matches` (local, visitante, vuelta, fecha/hora, cancha, árbitro asignado, estado y motivo).
  - `match_schedule_history` (registro automático por trigger de cada cambio de fecha, cancha o estado).
