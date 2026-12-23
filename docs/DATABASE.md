# Base de Datos — Etapa 0 y Módulos 1, 2 y 3

## Migraciones aplicadas
- `supabase/migrations/202612150001_etapa0_core_multileague_rbac.sql`
- `supabase/migrations/202612150002_etapa0_seed_core.sql`
- `supabase/migrations/202612150003_etapa0_harden_advisors.sql`
- `supabase/migrations/202612150004_etapa1_competition_structure.sql`
- `supabase/migrations/202612150005_etapa1_seed_liprefuca_structure.sql`
- `supabase/migrations/202612230001_modulo2_teams_and_import_templates.sql`
- `supabase/migrations/202612230002_modulo3_players_and_carnets.sql`

## Tablas y Storage en Supabase
- **Etapa 0 (Núcleo y RBAC):** `user_profiles`, `leagues`, `public_leagues`, `permissions`, `roles`, `role_permissions`, `league_members`, `audit_logs`, Storage `league-assets`.
- **Módulo 1 (Estructura deportiva configurable):** `sports_modalities`, `seasons`, `categories`, `divisions`.
- **Módulo 2 (Equipos e importación):** `teams`, `public_teams`, `import_column_templates`, `import_batches`.
- **Módulo 3 (Jugadores, Carnets QR y Adjuntos Privados):**
  - `players` (completamente restringida a `anon`; única por documento dentro de la liga, secuencia `LF-YYYY-NNNNN`, `qr_token`, datos de contacto/emergencia/sangre y `custom_fields`).
  - `player_team_history` (alimentada automáticamente al inscribir o cambiar equipo).
  - `public_player_cards` (proyección no-PII exclusiva para validación QR sin login: foto, nombre, equipo, categoría, registro y estado deportivo; nunca expone documento, contactos ni multas).
  - Storage privado `player-documents` (`public = false`) para foto de cédula/documento y autorización de menor en Libre mediante URLs firmadas.
