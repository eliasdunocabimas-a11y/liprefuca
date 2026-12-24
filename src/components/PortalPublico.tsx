import { useEffect, useState, type FormEvent } from 'react';
import { Trophy, Layers, Calendar, QrCode, ShieldAlert, Download } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { CarnetVerifyView } from './CarnetVerifyView';
import { StandingsAndStatsPanel } from './StandingsAndStatsPanel';
import { MATCH_STATUS_LABELS, STAGE_TYPE_LABELS } from '../lib/scheduleGenerator';
import { calculateStandings } from '../lib/standings';
import { generateWeeklyBulletinPdf } from '../lib/reportsExport';
import type {
  Category,
  Division,
  Match,
  Matchday,
  MatchReport,
  PublicLeagueSummary,
  PublicSanctionBulletin,
  PublicTeam,
  Season,
  SportsModality,
  Team,
  Tournament,
  TournamentStage,
  TournamentTeam,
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
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [stages, setStages] = useState<TournamentStage[]>([]);
  const [tournamentTeams, setTournamentTeams] = useState<TournamentTeam[]>([]);
  const [matchdays, setMatchdays] = useState<Matchday[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [approvedReports, setApprovedReports] = useState<MatchReport[]>([]);
  const [bulletin, setBulletin] = useState<PublicSanctionBulletin[]>([]);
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
      supabase
        .from('tournament_stages')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .order('sort_order'),
      supabase
        .from('tournament_teams')
        .select('*')
        .eq('league_id', selectedLeagueId),
      supabase
        .from('match_reports')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('status', 'approved'),
      supabase
        .from('public_sanctions_bulletin')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('status', 'active')
        .eq('is_pedagogical', false),
    ]).then(
      ([
        modRes,
        seaRes,
        catRes,
        divRes,
        teamRes,
        tourRes,
        mdRes,
        matchRes,
        stRes,
        ttRes,
        repRes,
        bulRes,
      ]) => {
        if (cancelled) return;
        const loadedTours = (tourRes.data as Tournament[]) ?? [];
        setModalities((modRes.data as SportsModality[]) ?? []);
        setSeasons((seaRes.data as Season[]) ?? []);
        setCategories((catRes.data as Category[]) ?? []);
        setDivisions((divRes.data as Division[]) ?? []);
        setTeams((teamRes.data as PublicTeam[]) ?? []);
        setTournaments(loadedTours);
        setMatchdays((mdRes.data as Matchday[]) ?? []);
        setMatches((matchRes.data as Match[]) ?? []);
        setStages((stRes.data as TournamentStage[]) ?? []);
        setTournamentTeams((ttRes.data as TournamentTeam[]) ?? []);
        setApprovedReports((repRes.data as MatchReport[]) ?? []);
        setBulletin((bulRes.data as PublicSanctionBulletin[]) ?? []);
        if (loadedTours.length > 0) {
          setSelectedTournamentId((prev) =>
            loadedTours.some((t) => t.id === prev) ? prev : loadedTours[0].id
          );
        }
        setLoadingDetails(false);
      }
    );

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
                <div className="form-stack">
                  <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                    <h4 style={{ margin: 0 }}>Torneos, Resultados, Eliminatorias y Calendario</h4>
                    <select
                      className="field-select"
                      value={selectedTournamentId}
                      onChange={(e) => setSelectedTournamentId(e.target.value)}
                    >
                      {tournaments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {stages.some(
                    (s) =>
                      s.tournament_id === selectedTournamentId &&
                      (s.stage_type === 'knockout' ||
                        s.stage_type === 'semifinal' ||
                        s.stage_type === 'final')
                  ) && (
                    <div className="perm-group form-stack">
                      <h4>Fases Eliminatorias / Semifinales / Final</h4>
                      <div className="row-actions">
                        {stages
                          .filter((s) => s.tournament_id === selectedTournamentId)
                          .map((st) => (
                            <span key={st.id} className="badge">
                              {st.name} ({STAGE_TYPE_LABELS[st.stage_type]})
                            </span>
                          ))}
                      </div>
                    </div>
                  )}

                  {matches.some((m) => m.tournament_id === selectedTournamentId) && (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Fase / Jornada</th>
                            <th>Encuentro y Marcador Oficial</th>
                            <th>Fecha / Hora</th>
                            <th>Cancha</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {matches
                            .filter((m) => m.tournament_id === selectedTournamentId)
                            .map((m) => {
                              const st = stages.find((s) => s.id === m.stage_id);
                              const md = matchdays.find((d) => d.id === m.matchday_id);
                              const rep = approvedReports.find((r) => r.match_id === m.id);
                              const home = teams.find((t) => t.id === m.home_team_id);
                              const away = teams.find((t) => t.id === m.away_team_id);
                              return (
                                <tr key={m.id}>
                                  <td>
                                    {st?.name ?? 'Fase'} / {md?.name ?? '—'}
                                  </td>
                                  <td>
                                    <strong>{home?.name ?? 'Local'}</strong>{' '}
                                    {rep ? (
                                      <span className="badge">
                                        {rep.home_score} - {rep.away_score}
                                      </span>
                                    ) : (
                                      'vs'
                                    )}{' '}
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

              <div className="perm-group form-stack">
                <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <h4 style={{ margin: 0 }}>
                      <ShieldAlert size={15} /> Boletín Semanal Público de Sancionados (Art. 2° d)
                    </h4>
                    <p className="muted" style={{ margin: '0.2rem 0 0 0' }}>
                      Lista pública oficial sin documentos ni montos en dólares.
                    </p>
                  </div>
                  {selectedLeagueId && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        const activeLeague = leagues.find((l) => l.id === selectedLeagueId);
                        const activeTour = tournaments.find((t) => t.id === selectedTournamentId);
                        if (!activeLeague) return;
                        const standings = activeTour
                          ? calculateStandings({
                              tournament: activeTour,
                              tournamentTeams: tournamentTeams.filter(
                                (tt) => tt.tournament_id === activeTour.id
                              ),
                              teams: teams as unknown as Team[],
                              matches: matches.filter((m) => m.tournament_id === activeTour.id),
                              approvedReports: approvedReports.filter(
                                (r) => r.tournament_id === activeTour.id
                              ),
                            })
                          : [];
                        const recentResults = approvedReports
                          .filter((r) => !activeTour || r.tournament_id === activeTour.id)
                          .map((r) => {
                            const m = matches.find((item) => item.id === r.match_id);
                            const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
                            const away =
                              teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
                            return {
                              label: `${home} vs ${away}`,
                              score: `${r.home_score} - ${r.away_score}`,
                              date: m?.scheduled_at
                                ? new Date(m.scheduled_at).toLocaleDateString()
                                : 'Oficial',
                            };
                          });
                        generateWeeklyBulletinPdf({
                          league: activeLeague,
                          tournamentName: activeTour?.name ?? activeLeague.short_name,
                          standings,
                          recentResults,
                          sanctions: bulletin,
                        });
                      }}
                    >
                      <Download size={14} /> Descargar Boletín Semanal PDF
                    </button>
                  )}
                </div>

                {bulletin.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Sin jugadores suspendidos vigentes al día de hoy.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Jugador</th>
                          <th>Equipo</th>
                          <th>Categoría</th>
                          <th>Sanción</th>
                          <th>Cumplimiento</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulletin.map((b) => (
                          <tr key={b.suspension_id}>
                            <td>
                              <strong>{b.player_name}</strong>
                            </td>
                            <td>{b.team_name ?? 'Sin equipo'}</td>
                            <td>{b.category_name ?? '—'}</td>
                            <td>{b.reason_detail}</td>
                            <td>
                              {b.measure_unit === 'matches'
                                ? `${b.matches_served}/${b.matches_total} juego(s)`
                                : `Hasta ${b.end_date ?? '—'}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {selectedLeagueId && (
        <StandingsAndStatsPanel leagueId={selectedLeagueId} includePlayerNames />
      )}
    </div>
  );
}
