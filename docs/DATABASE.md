# Base de Datos — Etapa 0

## Migraciones aplicadas
- `supabase/migrations/202612150001_etapa0_core_multileague_rbac.sql`
- `supabase/migrations/202612150002_etapa0_seed_core.sql`

## Tablas iniciales (`public`)
- `user_profiles`: Datos de usuario autenticado + bandera protegida `is_platform_super_admin`.
- `leagues`: Ligas independientes, colores institucionales y URL del logo cargable.
- `public_leagues` (vista `security_invoker`): Proyección pública acotada para aficionados sin login.
- `permissions`: Catálogo global de permisos granulares por módulo.
- `roles`: Perfiles dinámicos creados por liga.
- `role_permissions`: Permisos asignados a cada perfil dinámico.
- `league_members`: Asignación usuario ↔ perfil dentro de una liga (con validación de pertenencia).
- `audit_logs`: Bitácora inmutable de operaciones administrativas.
- Storage `league-assets`: Logos oficiales de ligas y escudos de equipos.
