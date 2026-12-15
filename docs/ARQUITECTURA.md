# Arquitectura — LIPRE FUCA

## Principios
1. **Aislamiento Multi-Liga:** Cada entidad de negocio se vincula a `league_id` con políticas **Row Level Security (RLS)** en PostgreSQL.
2. **RBAC Dinámico:** Existe un **Super Admin de Plataforma** (`user_profiles.is_platform_super_admin`, protegido por trigger contra auto-escalamiento) y perfiles configurables por liga (`roles` + `role_permissions` + `league_members`), administrables desde la plataforma.
3. **Acceso Público vs. Autenticado:** Directivos, administradores, árbitros y jugadores inician sesión con Supabase Auth; los aficionados consultan el Portal Público sin registro mediante vistas seguras (`public_leagues` con `security_invoker = true`).
4. **Identidad Personalizable:** Paleta base rojo/blanco mediante variables CSS (`src/styles/theme.css`) y logo oficial cargable al bucket `league-assets`.
5. **Web + Android:** Código web React empaquetado con Capacitor (`capacitor.config.ts`) para habilitar cámara en fichas y distribución Android.
