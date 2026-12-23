# Base de Datos — Etapa 0 y Módulo 1

## Migraciones aplicadas
- `supabase/migrations/202612150001_etapa0_core_multileague_rbac.sql`
- `supabase/migrations/202612150002_etapa0_seed_core.sql`
- `supabase/migrations/202612150003_etapa0_harden_advisors.sql`
- `supabase/migrations/202612150004_etapa1_competition_structure.sql`
- `supabase/migrations/202612150005_etapa1_seed_liprefuca_structure.sql`

## Tablas en `public`
- **Etapa 0 (Núcleo y RBAC):**
  - `user_profiles`: Perfil autenticado + bandera protegida `is_platform_super_admin`.
  - `leagues` y vista `public_leagues` (`security_invoker = true`): Ligas independientes, colores y logo cargable.
  - `permissions`, `roles`, `role_permissions`, `league_members`: Sistema dinámico de perfiles y permisos granulares por liga.
  - `audit_logs`: Bitácora inmutable de operaciones administrativas.
  - Storage `league-assets`: Logos oficiales de ligas y escudos de equipos.
- **Módulo 1 (Estructura deportiva configurable):**
  - `sports_modalities`: Modalidades configurables por liga (`Fútbol de Campo`, `Fútbol Sala`, etc.).
  - `seasons`: Temporadas de cada liga (`draft`, `active`, `finished`, `archived`).
  - `categories`: Categorías configurables por liga y modalidad (edades, excepción femenina, jugadores en cancha, duración, balón, sustituciones, reintegro, fuera de lugar, devolución al portero, modo disciplinario `pedagogical` / `standard`).
  - `divisions`: Divisiones por categoría (ej. `Primera` / `Segunda` en Libre con duración específica y cupos de ascenso/descenso).
