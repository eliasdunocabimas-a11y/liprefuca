# LIPRE FUCA — Plataforma Integral de Gestión de Ligas Deportivas

Plataforma web y Android multi-liga para la gestión deportiva, administrativa, disciplinaria, financiera y publicitaria de ligas de **fútbol de campo** y **fútbol sala**.

## Stack Tecnológico
- **Frontend Web:** React + TypeScript + Vite
- **App Android:** Capacitor (`com.liprefuca.app`)
- **Backend / Base de Datos / Auth / Storage:** Supabase (PostgreSQL + RLS multi-liga)
- **Despliegue Web:** Vercel
- **Repositorio:** GitHub

## Configuración Local
1. Copia `.env.example` a `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (nunca uses ni subas claves privadas o `service_role` al cliente).
2. Instala dependencias: `npm install`
3. Inicia en desarrollo: `npm run dev`
4. Compila y prueba:
   - `npm run build`
   - `npm test`

## Documentación del Proyecto
- [Arquitectura](docs/ARQUITECTURA.md)
- [Modelo de Base de Datos](docs/DATABASE.md)
- [Decisiones Confirmadas y Pendientes](docs/DECISIONES_Y_PENDIENTES.md)
