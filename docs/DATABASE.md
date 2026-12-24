# Base de Datos — Etapa 0 y Módulos 1 al 5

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
- `supabase/migrations/202612230005_grant_service_role_public_schema.sql`
- `supabase/migrations/202612230006_modulo5_referee_reports_standings_stats.sql`
- `supabase/migrations/202612230007_referee_edit_window_and_audits.sql`
- `supabase/migrations/202612240001_modulo6_discipline_fines_payments.sql`
- `supabase/migrations/202612240002_modulo7_transfers.sql`
- `supabase/migrations/202612240003_modulo8_portals_and_bulletin.sql`
- `supabase/migrations/202612240004_modulo9_media_sponsors_ads.sql`

## Tablas y Storage en Supabase
- **Etapa 0 (Núcleo y RBAC):** `user_profiles`, `leagues`, `public_leagues`, `permissions`, `roles`, `role_permissions`, `league_members`, `audit_logs`, Storage `league-assets`, Edge Function `manage-league-user`.
- **Módulo 1 (Estructura deportiva configurable):** `sports_modalities`, `seasons`, `categories`, `divisions`.
- **Módulo 2 (Equipos e importación):** `teams`, `public_teams`, `import_column_templates`, `import_batches`.
- **Módulo 3 (Jugadores, Carnets QR y Adjuntos Privados):** `players`, `player_team_history`, `public_player_cards`, Storage privado `player-documents`.
- **Módulo 4 (Torneos, Calendario y Partidos):** `tournaments`, `tournament_teams`, `tournament_stages`, `matchdays`, `matches`, `match_schedule_history`.
- **Módulo 5 (Arbitraje, Actas, Tabla y Estadísticas):**
  - `match_reports`: actas arbitrales (`draft -> submitted -> approved | rejected`), soporte de forfait `2×0`, sellado de goleada técnica (`9` goles) y figura opcional.
  - `match_events`: goles (distinguiendo si suman al marcador o solo a goleadores tras goleada técnica), tarjetas amarillas/rojas y apariciones de arquero.
  - `match_report_audits`: auditoría inmutable y triggers que bloquean modificaciones silenciosas sobre actas aprobadas sin permiso `reports.audit_edit`, habilitando además una ventana configurable por liga (`leagues.referee_edit_window_hours`, por defecto `72` horas = 3 días) para que el árbitro asignado modifique su acta aprobada con motivo obligatorio y registro de fecha/hora exacta.
- **Módulo 6 (Disciplina, Tarjetas, Multas y Pagos):**
  - `discipline_settings`: tarifas por liga (`$1` amarilla, `$2` doble amarilla/roja, `$5` Comité), 3 amarillas por fase, pago completo y bloqueo de alineación.
  - `disciplinary_fines`, `player_suspensions`, `fine_payment_logs` y Storage privado `payment-receipts`: generación automática desde actas aprobadas (con modo pedagógico sin multa en `Sub 8–10`), cumplimiento en partidos/forfaits con arrastre entre fases y sincronización automática de `players.sport_status`.
- **Módulo 7 (Traspasos):**
  - `transfer_settings` y `player_transfers`: flujo `draft -> requested -> pending_approval -> approved | rejected | cancelled`, costo `\$10` (`50%` liga / `50%` club cedente), verificación previa de solvencia, bloqueo tras cierre de anexos (`tournaments.annexes_closed` / Jornada 1), jugador en tránsito solo en el mismo club (`teams.club_name`) y actualización automática del historial en `player_team_history`.
- **Módulo 8 (Portal Público Completo, Portal del Jugador y Reportes):**
  - `public_sanctions_bulletin`: proyección pública no-PII mantenida por trigger desde `player_suspensions` para el boletín semanal público (sin documentos ni montos en dólares).
  - Portal del Jugador (`players.user_id`) con acceso de solo lectura a su ficha, carnet PDF, multas (`\$`), sanciones y traspasos, más catálogo completo de reportes PDF y Excel.
- **Módulo 9 (Videos, Piezas Gráficas, Patrocinadores y Publicidad):**
  - `match_videos` y `match_graphic_cards`: enlaces compartibles en portal (`/?pieza=<id>` y `/?video=<id>`), sin descargas.
  - `sponsors` (privado para `ads.manage`), `ad_campaigns` (`entry_interstitial` para invitados tras espera de `5s` con botón `Saltar` tras `5s`, y `home_banner`) y `ad_events` (`impression`, `effective_view` `>=3s`, `click`).
