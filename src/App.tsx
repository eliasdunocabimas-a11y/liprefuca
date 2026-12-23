import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { supabase } from './lib/supabase';
import { useAuthAndPermissions } from './hooks/useAuthAndPermissions';
import { PortalPublico } from './components/PortalPublico';
import { AdminDashboard } from './components/AdminDashboard';
import { CarnetVerifyView } from './components/CarnetVerifyView';
import type { PublicLeagueSummary } from './types/database';

type ActiveTab = 'public' | 'login';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('public');
  const [qrTokenFromUrl, setQrTokenFromUrl] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('carnet');
  });
  const [publicLeagues, setPublicLeagues] = useState<PublicLeagueSummary[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(null);
  const [loadingLeagues, setLoadingLeagues] = useState(false);
  const [leagueError, setLeagueError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const {
    session,
    profile,
    contextError,
    leagues: adminLeagues,
    hasPermission,
    getRoleNameForLeague,
    refreshContext,
  } = useAuthAndPermissions();

  const loadPublicLeagues = useCallback(async () => {
    if (!supabase) return;
    setLoadingLeagues(true);
    setLeagueError(null);

    const { data, error } = await supabase
      .from('public_leagues')
      .select('id, name, short_name, slug, logo_url, primary_color, secondary_color')
      .order('name', { ascending: true });

    if (error) {
      setLeagueError(error.message);
    } else {
      const list = (data as PublicLeagueSummary[]) ?? [];
      setPublicLeagues(list);
      setSelectedLeagueId((prev) => prev ?? list[0]?.id ?? null);
    }
    setLoadingLeagues(false);
  }, []);

  useEffect(() => {
    loadPublicLeagues();
  }, [loadPublicLeagues]);

  useEffect(() => {
    if (session && !qrTokenFromUrl) {
      setActiveTab('login');
    }
  }, [session, qrTokenFromUrl]);

  const activeBrandLeague =
    adminLeagues.find((l) => l.id === selectedLeagueId) ??
    publicLeagues.find((l) => l.id === selectedLeagueId) ??
    publicLeagues[0] ??
    null;

  useEffect(() => {
    if (!activeBrandLeague) return;
    document.documentElement.style.setProperty('--brand-primary', activeBrandLeague.primary_color);
    document.documentElement.style.setProperty(
      '--brand-secondary',
      activeBrandLeague.secondary_color
    );
  }, [activeBrandLeague]);

  async function handleSignIn(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setAuthError(null);
    setAuthLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthError(error.message);
    }
    setAuthLoading(false);
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  async function handleGlobalRefresh() {
    await Promise.all([loadPublicLeagues(), refreshContext()]);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <div className="logo-placeholder" aria-label="Logo oficial de la liga">
            {activeBrandLeague?.logo_url ? (
              <img
                src={activeBrandLeague.logo_url}
                alt={`Logo ${activeBrandLeague.short_name}`}
              />
            ) : (
              <span>LF</span>
            )}
          </div>
          <div>
            <h1 className="brand-title">{activeBrandLeague?.short_name ?? 'LIPRE FUCA'}</h1>
            <p className="brand-subtitle">
              {activeBrandLeague?.name ?? 'Plataforma Multi-Liga — Fútbol de Campo y Fútbol Sala'}
            </p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Navegación principal">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'public' ? 'active' : ''}`}
            onClick={() => setActiveTab('public')}
          >
            Portal Público
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'login' ? 'active' : ''}`}
            onClick={() => setActiveTab('login')}
          >
            {session ? 'Panel de Gestión' : 'Acceso Usuarios'}
          </button>
        </nav>
      </header>

      <main className="main-content">
        {qrTokenFromUrl ? (
          <CarnetVerifyView
            qrToken={qrTokenFromUrl}
            onBack={() => {
              setQrTokenFromUrl(null);
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                url.searchParams.delete('carnet');
                window.history.replaceState({}, '', url.toString());
              }
            }}
          />
        ) : activeTab === 'public' ? (
          <PortalPublico
            leagues={publicLeagues}
            selectedLeagueId={selectedLeagueId}
            onSelectLeague={setSelectedLeagueId}
            loadingLeagues={loadingLeagues}
            leagueError={leagueError}
            isAuthenticated={Boolean(session)}
            onGoToLogin={() => setActiveTab('login')}
          />
        ) : session ? (
          <AdminDashboard
            profile={profile}
            userEmail={session.user.email}
            contextError={contextError}
            leagues={adminLeagues}
            selectedLeagueId={selectedLeagueId}
            onSelectLeague={setSelectedLeagueId}
            hasPermission={hasPermission}
            getRoleNameForLeague={getRoleNameForLeague}
            onUpdated={handleGlobalRefresh}
            onSignOut={handleSignOut}
          />
        ) : (
          <section className="card">
            <span className="badge">
              <LogIn size={14} /> Acceso Autenticado
            </span>
            <form className="form-stack" style={{ maxWidth: 420 }} onSubmit={handleSignIn}>
              <h2>Iniciar sesión</h2>
              <p className="muted">
                Exclusivo para Super Usuario, Directivos, Administradores, Árbitros y Jugadores.
              </p>
              {authError && <div className="error-banner">{authError}</div>}
              <label className="field-label">
                Correo electrónico
                <input
                  type="email"
                  className="field-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </label>
              <label className="field-label">
                Contraseña
                <input
                  type="password"
                  className="field-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </label>
              <button type="submit" className="btn-primary" disabled={authLoading}>
                {authLoading ? 'Ingresando...' : 'Ingresar'}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
