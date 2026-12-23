# Base de Datos — Etapa 0, Módulo 1 y Módulo 2

## Migraciones aplicadas
- `supabase/migrations/202612150001_etapa0_core_multileague_rbac.sql`
- `supabase/migrations/202612150002_etapa0_seed_core.sql`
- `supabase/migrations/202612150003_etapa0_harden_advisors.sql`
- `supabase/migrations/202612150004_etapa1_competition_structure.sql`
- `supabase/migrations/202612150005_etapa1_seed_liprefuca_structure.sql`
- `supabase/migrations/202612230001_modulo2_teams_and_import_templates.sql`

## Tablas en `public`
- **Etapa 0 (Núcleo y RBAC):**
  - `user_profiles`, `leagues`, `public_leagues`, `permissions`, `roles`, `role_permissions`, `league_members`, `audit_logs`, Storage `league-assets`.
- **Módulo 1 (Estructura deportiva configurable):**
  - `sports_modalities`, `seasons`, `categories`, `divisions`.
- **Módulo 2 (Equipos y personalizador de importación):**
  - `teams` y vista `public_teams` (`security_invoker = true`, protegiendo `delegate_phone`/`delegate_email` de `anon`): ficha de equipo, escudo, delegado, entrenador, colores, estado (`pending`, `active`, `suspended`, `withdrawn`) y `custom_fields` JSONB.
  - `import_column_templates`: columnas personalizables por liga y entidad (agregar, renombrar, cambiar obligatoriedad, reordenar o eliminar).
  - `import_batches`: registro de lotes importados con conteo de válidos y resumen de errores.
