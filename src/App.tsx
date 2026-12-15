import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, Trophy, Users, LogIn, LogOut } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { PublicLeagueSummary } from './types/database';

type ActiveTab = 'public' | 'login';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('public');
  const [leagues, setLeagues] = useState<PublicLeagueSummary[]>([]);
  const [loadingLeagues, setLoadingLeagues] = useState<boolean>(false);
  const [leagueError, setLeagueError] = useState<string | null>(null);

  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const activeLeague = leagues[0] ?? null;

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    setLoadingLeagues(true);
    setLeagueError(null);

    supabase
      .from('public_leagues')
      .select('id, name, short_name, slug, logo_url, primary_color, secondary_color')
      .order('name', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLeagueError(error.message);
        } else {
          setLeagues((data as PublicLeagueSummary[]) ?? []);
        }
        setLoadingLeagues(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <div className="logo-placeholder" aria-label="Logo oficial de la liga">
            {activeLeague?.logo_url ? (
              <img src={activeLeague.logo_url} alt={`Logo ${activeLeague.short_name}`} />
            ) : (
              <span>LF</span>
            )}
          </div>
          <div>
            <h1 className="brand-title">{activeLeague?.short_name ?? 'LIPRE FUCA'}</h1>
            <p className="brand-subtitle">
              {activeLeague?.name ?? 'Plataforma Multi-Liga — Fútbol de Campo y Fútbol Sala'}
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
            {session ? 'Mi Sesión' : 'Acceso Usuarios'}
          </button>
        </nav>
      </header>

      <main className="main-content">
        {activeTab === 'public' ? (
          <section className="card">
            <span className="badge">
              <Trophy size={14} /> Portal Público (Aficionados — sin registro)
            </span>
            <h2>Ligas Activas en la Plataforma</h2>
            <p className="muted">
              Entorno base de Etapa 0 conectado a Supabase con aislamiento multi-liga y colores
              institucionales rojo y blanco configurables.
            </p>

            {!isSupabaseConfigured && (
              <div className="error-banner">
                Variables de entorno de Supabase no configuradas en este entorno local.
              </div>
            )}

            {leagueError && <div className="error-banner">{leagueError}</div>}

            {loadingLeagues ? (
              <p className="muted">Cargando ligas...</p>
            ) : (
              <div className="grid-cards">
                {leagues.map((league) => (
                  <article key={league.id} className="card">
                    <div className="brand-block">
                      <div className="logo-placeholder">
                        {league.logo_url ? (
                          <img src={league.logo_url} alt={`Escudo ${league.short_name}`} />
                        ) : (
                          <span>{league.short_name.slice(0, 2)}</span>
                        )}
                      </div>
                      <div>
                        <strong>{league.short_name}</strong>
                        <div className="muted">{league.name}</div>
                      </div>
                    </div>
                  </article>
                ))}
                {leagues.length === 0 && !leagueError && isSupabaseConfigured && (
                  <p className="muted">No hay ligas públicas registradas todavía.</p>
                )}
              </div>
            )}

            <div className="grid-cards">
              <div className="card">
                <ShieldCheck size={18} color="var(--brand-primary)" />
                <h3>Seguridad y RLS Multi-Liga</h3>
                <p className="muted">
                  Aislamiento de datos por liga, perfiles dinámicos con permisos granulares y
                  auditoría administrativa en base de datos.
                </p>
              </div>
              <div className="card">
                <Users size={18} color="var(--brand-primary)" />
                <h3>Acceso por Perfil</h3>
                <p className="muted">
                  Super usuario, directivos, administradores, árbitros y jugadores ingresan con
                  sesión autenticada; aficionados consultan sin registro.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="card">
            <span className="badge">
              <LogIn size={14} /> Acceso Autenticado
            </span>
            {session ? (
              <div>
                <h2>Sesión activa</h2>
                <p className="muted">Usuario conectado: {session.user.email}</p>
                <button type="button" className="btn-secondary" onClick={handleSignOut}>
                  <LogOut size={15} /> Cerrar sesión
                </button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleSignIn}>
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
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
