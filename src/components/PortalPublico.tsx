import { useEffect, useState, type FormEvent } from 'react';
import { Trophy, Layers, Calendar, QrCode } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { CarnetVerifyView } from './CarnetVerifyView';
import { StandingsAndStatsPanel } from './StandingsAndStatsPanel';
import { MATCH_STATUS_LABELS } from '../lib/scheduleGenerator';
import type {
  Category,
  Division,
  Match,
  Matchday,
  PublicLeagueSummary,
  PublicTeam,
  Season,
  SportsModality,
  Tournament,
} from '../types/database';

interface PortalPublicoProps {
  leagues: PublicLeagueSummary[];
  selectedLeagueId: string | null;
  onSelectLeague: (leagueId: string) => void;
  loadingLeagues: boolean;
  leagueError: string | null;
  isAuthenticated?: boolean;
  onGoToLogin?: () => void;
}

export function PortalPublico({
  leagues,
  selectedLeagueId,
  onSelectLeague,
  loadingLeagues,
  leagueError,
  isAuthenticated,
  onGoToLogin,
}: PortalPublicoProps) {
  const [modalities, setModalities] = useState<SportsModality[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [teams, setTeams] = useState<PublicTeam[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matchdays, setMatchdays] = useState<Matchday[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [carnetInput, setCarnetInput] = useState('');
  const [lookupToken, setLookupToken] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !selectedLeagueId) {
      setModalities([]);
      setSeasons([]);
      setCategories([]);
      setDivisions([]);
      return;
    }

    let cancelled = false;
    setLoadingDetails(true);

    Promise.all([
      supabase
        .from('sports_modalities')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('is_active', true)
        .order('name'),
      supabase
        .from('seasons')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .in('status', ['active', 'finished'])
        .order('start_date', { ascending: false }),
      supabase
        .from('categories')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('is_active', true)
        .order('sort_order'),
      supabase
        .from('divisions')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('is_active', true)
        .order('sort_order'),
      supabase
        .from('public_teams')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .order('name'),
      supabase
        .from('tournaments')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .in('status', ['active', 'finished'])
        .order('created_at', { ascending: false }),
      supabase
        .from('matchdays')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .order('matchday_number'),
      supabase
        .from('matches')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .order('scheduled_at', { ascending: true }),
    ]).then(([modRes, seaRes, catRes, divRes, teamRes, tourRes, mdRes, matchRes]) => {
      if (cancelled) return;
      setModalities((modRes.data as SportsModality[]) ?? []);
      setSeasons((seaRes.data as Season[]) ?? []);
      setCategories((catRes.data as Category[]) ?? []);
      setDivisions((divRes.data as Division[]) ?? []);
      setTeams((teamRes.data as PublicTeam[]) ?? []);
      setTournaments((tourRes.data as Tournament[]) ?? []);
      setMatchdays((mdRes.data as Matchday[]) ?? []);
      setMatches((matchRes.data as Match[]) ?? []);
      setLoadingDetails(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedLeagueId]);

  function handleVerifySubmit(event: FormEvent) {
    event.preventDefault();
    if (carnetInput.trim()) {
      setLookupToken(carnetInput.trim());
    }
  }

  if (lookupToken) {
    return <CarnetVerifyView qrToken={lookupToken} onBack={() => setLookupToken(null)} />;
  }

  return (
    <div className="form-stack">
      {!isAuthenticated && onGoToLogin && (
        <section className="card row-actions" style={{ justifyContent: 'space-between' }}>
          <span className="muted">
            ¿Eres directivo, administrador, árbitro o jugador? Inicia sesión para gestionar ligas,
            equipos, jugadores o consultar tu ficha.
          </span>
          <button type="button" className="btn-primary" onClick={onGoToLogin}>
            Ir a Acceso Usuarios
          </button>
        </section>
      )}
      <section className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <span className="badge">
              <Trophy size={14} /> Portal Público (Aficionados — sin registro)
            </span>
            <h2 style={{ marginBottom: '0.25rem' }}>Ligas Activas</h2>
          </div>
          <form className="row-actions" onSubmit={handleVerifySubmit}>
            <input
              className="field-input"
              placeholder="N.° registro carnet (ej. LF-2026-00001)"
              value={carnetInput}
              onChange={(e) => setCarnetInput(e.target.value)}
            />
            <button type="submit" className="btn-secondary">
              <QrCode size={14} /> Validar Carnet
            </button>
          </form>
        </div>
        <p className="muted">
          Selecciona una liga para consultar sus temporadas, modalidades, categorías y divisiones
          vigentes.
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
            {leagues.map((league) => {
              const isSelected = league.id === selectedLeagueId;
              return (
                <button
                  key={league.id}
                  type="button"
                  onClick={() => onSelectLeague(league.id)}
                  className="card"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--brand-primary)' : 'var(--border-subtle)',
                    borderWidth: isSelected ? '2px' : '1px',
                  }}
                >
                  <div className="brand-block">
                    <div className="logo-placeholder">
                      {league.logo_url ? (
                        <img src={league.logo_url} alt={`Logo ${league.short_name}`} />
                      ) : (
                        <span>{league.short_name.slice(0, 2)}</span>
                      )}
                    </div>
                    <div>
                      <strong>{league.short_name}</strong>
                      <div className="muted">{league.name}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {selectedLeagueId && (
        <section className="card">
          <div className="row-actions" style={{ justifyContent: 'space-between' }}>
            <div>
              <span className="badge">
                <Layers size={14} /> Estructura de Competición
              </span>
              <h3 style={{ marginBottom: '0.25rem' }}>Modalidades, Temporadas y Categorías</h3>
            </div>
          </div>

          {loadingDetails ? (
            <p className="muted">Cargando estructura deportiva...</p>
          ) : (
            <div className="form-stack">
              <div className="grid-two">
                <div className="perm-group">
                  <h4>
                    <Calendar size={14} /> Temporadas activas
                  </h4>
                  {seasons.length === 0 ? (
                    <p className="muted">Sin temporadas publicadas todavía.</p>
                  ) : (
                    seasons.map((season) => (
                      <div key={season.id} className="row-actions">
                        <strong>{season.name}</strong>
                        {season.is_current && <span className="badge">Actual</span>}
                      </div>
                    ))
                  )}
                </div>

                <div className="perm-group">
                  <h4>Modalidades habilitadas</h4>
                  {modalities.length === 0 ? (
                    <p className="muted">Sin modalidades configuradas.</p>
                  ) : (
                    <div className="row-actions">
                      {modalities.map((mod) => (
                        <span key={mod.id} className="badge-neutral">
                          {mod.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {categories.length > 0 && (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Categoría</th>
                        <th>Modalidad</th>
                        <th>Años</th>
                        <th>Cancha</th>
                        <th>Tiempo</th>
                        <th>Divisiones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((cat) => {
                        const mod = modalities.find((m) => m.id === cat.modality_id);
                        const catDivs = divisions.filter((d) => d.category_id === cat.id);
                        return (
                          <tr key={cat.id}>
                            <td>
                              <strong>{cat.name}</strong>
                            </td>
                            <td>{mod?.name ?? '—'}</td>
                            <td>
                              {cat.birth_year_min || cat.birth_year_max
                                ? `${cat.birth_year_min ?? '≤'} - ${cat.birth_year_max ?? '≥'}`
                                : 'Configurable'}
                            </td>
                            <td>{cat.players_on_field ? `${cat.players_on_field} vs ${cat.players_on_field}` : '—'}</td>
                            <td>
                              {cat.period_duration_minutes
                                ? `${cat.match_periods} × ${cat.period_duration_minutes}'`
                                : '—'}
                            </td>
                            <td>
                              {catDivs.length > 0
                                ? catDivs.map((d) => d.name).join(', ')
                                : 'Sin divisiones'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {teams.length > 0 && (
                <div>
                  <h4>Equipos inscritos</h4>
                  <div className="grid-cards">
                    {teams.map((team) => {
                      const cat = categories.find((c) => c.id === team.category_id);
                      const div = divisions.find((d) => d.id === team.division_id);
                      return (
                        <div key={team.id} className="card">
                          <div className="brand-block">
                            <div className="logo-placeholder" style={{ width: 42, height: 42 }}>
                              {team.crest_url ? (
                                <img src={team.crest_url} alt={`Escudo ${team.name}`} />
                              ) : (
                                <span>{team.name.slice(0, 2).toUpperCase()}</span>
                              )}
                            </div>
                            <div>
                              <strong>{team.name}</strong>
                              <div className="muted">
                                {cat?.name ?? '—'} {div ? `(${div.name})` : ''}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tournaments.length > 0 && (
                <div>
                  <h4>Torneos y Calendario</h4>
                  <div className="row-actions">
                    {tournaments.map((t) => (
                      <span key={t.id} className="badge">
                        {t.name}
                      </span>
                    ))}
                  </div>
                  {matches.length > 0 && (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Jornada</th>
                            <th>Encuentro</th>
                            <th>Fecha / Hora</th>
                            <th>Cancha</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {matches.map((m) => {
                            const md = matchdays.find((d) => d.id === m.matchday_id);
                            const home = teams.find((t) => t.id === m.home_team_id);
                            const away = teams.find((t) => t.id === m.away_team_id);
                            return (
                              <tr key={m.id}>
                                <td>{md?.name ?? '—'}</td>
                                <td>
                                  <strong>{home?.name ?? 'Local'}</strong> vs{' '}
                                  <strong>{away?.name ?? 'Visitante'}</strong>
                                </td>
                                <td>
                                  {m.scheduled_at
                                    ? new Date(m.scheduled_at).toLocaleString()
                                    : 'Por definir'}
                                </td>
                                <td>{m.venue ?? 'Por definir'}</td>
                                <td>
                                  <span className="badge-neutral">
                                    {MATCH_STATUS_LABELS[m.status]}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {selectedLeagueId && (
        <StandingsAndStatsPanel leagueId={selectedLeagueId} includePlayerNames={false} />
      )}
    </div>
  );
}
