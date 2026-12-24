# Compilación Android (Capacitor) y Descarga de APK — LIPRE FUCA

La aplicación Android de **LIPRE FUCA** (`com.liprefuca.app`) reutiliza el mismo proyecto React + Vite mediante **Capacitor 7** e integra `@capacitor/camera` para captura fotográfica nativa en fichas de jugadores.

## 1. Descargar el APK sin instalar Android Studio en tu PC
El flujo [android-apk-workflow.yml](android-apk-workflow.yml) compila el APK directamente en los servidores de **GitHub Actions** (cópialo o créalo en GitHub bajo `.github/workflows/android-apk.yml` si tu token local aún no tiene el permiso `workflow`):

1. Entra al repositorio en GitHub → pestaña **Actions** → **Build Android APK (Capacitor)**.
2. Si deseas generar uno manualmente en cualquier momento, pulsa **Run workflow** (o se generará automáticamente al actualizar `main`).
3. Al finalizar el job, baja hasta **Artifacts** y descarga **`liprefuca-android-debug-apk`**.
4. Descomprime el ZIP en tu teléfono Android, abre `app-debug.apk` y autoriza *"Instalar apps de orígenes desconocidos"* para probarlo en vivo.

## 2. Variables requeridas en GitHub Actions
En GitHub → **Settings → Secrets and variables → Actions** configura:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

*(Nunca guardes la clave `service_role` en el frontend ni en la app Android).*

## 3. Permisos Android configurados (`AndroidManifest.xml`)
- `INTERNET`: conexión con Supabase Auth, Database, Storage y Portales.
- `CAMERA`, `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE` (SDK ≤ 32): captura y subida de fotografía del jugador y adjuntos.

## 4. Paso futuro a Google Play Store (`.aab` firmado)
Cuando la directiva decida publicar en Google Play Store:
1. Genera un keystore privado (`.jks`) fuera del repositorio.
2. Ejecuta `./gradlew bundleRelease` en `android/` para obtener `app-release.aab`.
