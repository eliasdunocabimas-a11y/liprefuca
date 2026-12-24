import { useEffect, useState, type FormEvent } from 'react';
import { Trophy, Layers, Calendar, QrCode, ShieldAlert, Download, Video, Share2, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { CarnetVerifyView } from './CarnetVerifyView';
import { StandingsAndStatsPanel } from './StandingsAndStatsPanel';
import { MATCH_STATUS_LABELS, STAGE_TYPE_LABELS } from '../lib/scheduleGenerator';
import { calculateStandings } from '../lib/standings';
import { generateWeeklyBulletinPdf } from '../lib/reportsExport';
import {
  buildGraphicShareUrl,
  buildVideoShareUrl,
  shouldTriggerEntryAd,
  toEmbedVideoInfo,
} from '../lib/mediaAndAds';
import type {
  AdCampaign,
  AdEventType,
  Category,
  Division,
  Match,
  Matchday,
  MatchGraphicCard,
  MatchReport,
  MatchVideo,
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
  const [videos, setVideos] = useState<MatchVideo[]>([]);
  const [graphicCards, setGraphicCards] = useState<MatchGraphicCard[]>([]);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [activeEntryAd, setActiveEntryAd] = useState<AdCampaign | null>(null);
  const [skipCountdown, setSkipCountdown] = useState(5);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const sharedPieceId =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('pieza') : null;
  const sharedVideoId =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('video') : null;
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
      supabase
        .from('match_videos')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('is_public', true)
        .order('created_at', { ascending: false }),
      supabase
        .from('match_graphic_cards')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('is_public', true)
        .order('created_at', { ascending: false }),
      supabase
        .from('ad_campaigns')
        .select('*')
        .eq('league_id', selectedLeagueId)
        .eq('status', 'active'),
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
        vidRes,
        cardRes,
        adRes,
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
        setVideos((vidRes.data as MatchVideo[]) ?? []);
        setGraphicCards((cardRes.data as MatchGraphicCard[]) ?? []);
        setCampaigns((adRes.data as AdCampaign[]) ?? []);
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

  function trackAdEvent(campaign: AdCampaign, eventType: AdEventType) {
    if (!supabase) return;
    supabase
      .from('ad_events')
      .insert({
        league_id: campaign.league_id,
        campaign_id: campaign.id,
        event_type: eventType,
        visitor_session_key: 'guest-portal',
      })
      .then(() => {});
  }

  // Publicidad de entrada: solo invitados, con espera configurable para dar paso a "Acceso Usuarios"
  useEffect(() => {
    const entryAd = campaigns.find((c) => c.placement === 'entry_interstitial');
    if (!entryAd || isAuthenticated) return;

    const sessionKey = 'liprefuca_entry_ads_shown';
    const rawShown =
      typeof window !== 'undefined' ? window.sessionStorage.getItem(sessionKey) : null;
    const sessionShown: string[] = rawShown ? JSON.parse(rawShown) : [];
    const lastTsRaw =
      typeof window !== 'undefined'
        ? window.localStorage.getItem(`liprefuca_ad_last_${entryAd.id}`)
        : null;

    const shouldLaunch = shouldTriggerEntryAd({
      campaign: entryAd,
      isAuthenticated: Boolean(isAuthenticated),
      onPublicView: true,
      sessionShownCampaignIds: sessionShown,
      lastShownTimestampMs: lastTsRaw ? Number(lastTsRaw) : null,
    });
    if (!shouldLaunch) return;

    const delayMs = Math.max(0, entryAd.launch_delay_seconds ?? 5) * 1000;
    const launchTimer = window.setTimeout(() => {
      setActiveEntryAd(entryAd);
      setSkipCountdown(entryAd.skip_after_seconds ?? 5);
      trackAdEvent(entryAd, 'impression');
      if (typeof window !== 'undefined') {
        const nextShown = Array.from(new Set([...sessionShown, entryAd.id]));
        window.sessionStorage.setItem(sessionKey, JSON.stringify(nextShown));
        window.localStorage.setItem(`liprefuca_ad_last_${entryAd.id}`, String(Date.now()));
      }
    }, delayMs);

    return () => {
      window.clearTimeout(launchTimer);
    };
  }, [campaigns, isAuthenticated]);

  useEffect(() => {
    if (!activeEntryAd) return;
    if (skipCountdown <= 0) return;
    const t = window.setTimeout(() => setSkipCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [activeEntryAd, skipCountdown]);

  useEffect(() => {
    if (!activeEntryAd) return;
    const ms = Math.max(1, activeEntryAd.effective_view_seconds ?? 3) * 1000;
    const effTimer = window.setTimeout(() => trackAdEvent(activeEntryAd, 'effective_view'), ms);
    return () => window.clearTimeout(effTimer);
  }, [activeEntryAd]);

  const homeBanner = campaigns.find((c) => c.placement === 'home_banner') ?? null;
  useEffect(() => {
    if (!homeBanner) return;
    trackAdEvent(homeBanner, 'impression');
    const ms = Math.max(1, homeBanner.effective_view_seconds ?? 3) * 1000;
    const t = window.setTimeout(() => trackAdEvent(homeBanner, 'effective_view'), ms);
    return () => window.clearTimeout(t);
  }, [homeBanner]);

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

      {homeBanner && (
        <section className="card" aria-label="Publicidad patrocinador">
          <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span className="badge-neutral">Patrocinador Oficial — {homeBanner.title}</span>
            {homeBanner.target_url && (
              <a
                href={homeBanner.target_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                onClick={() => trackAdEvent(homeBanner, 'click')}
              >
                {homeBanner.cta_text || 'Visitar'}
              </a>
            )}
          </div>
          <img
            src={homeBanner.image_url}
            alt={homeBanner.title}
            style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 10, cursor: 'pointer' }}
            onClick={() => {
              trackAdEvent(homeBanner, 'click');
              if (homeBanner.target_url) {
                window.open(homeBanner.target_url, '_blank', 'noopener,noreferrer');
              }
            }}
          />
        </section>
      )}

      {(graphicCards.length > 0 || videos.length > 0) && (
        <section className="card form-stack">
          <h3>
            <Video size={16} /> Galería de Piezas Gráficas, Videos y Jugadas
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Visualiza resúmenes y resultados oficiales directamente aquí o comparte su enlace con
            otros aficionados.
          </p>

          {graphicCards.length > 0 && (
            <div className="grid-cards">
              {graphicCards
                .filter((c) => !sharedPieceId || c.id === sharedPieceId)
                .map((card) => {
                  const m = matches.find((item) => item.id === card.match_id);
                  const rep = approvedReports.find((r) => r.match_id === card.match_id);
                  const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
                  const away = teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
                  const url = buildGraphicShareUrl(card.id);
                  return (
                    <div
                      key={card.id}
                      className="card form-stack"
                      style={{
                        borderTop: `5px solid ${card.accent_color || '#C8102E'}`,
                      }}
                    >
                      <span className="badge">{card.headline}</span>
                      <div style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                        {home} {rep ? `${rep.home_score} - ${rep.away_score}` : 'vs'} {away}
                      </div>
                      {card.highlight_note && <p className="muted" style={{ margin: 0 }}>{card.highlight_note}</p>}
                      <div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(url);
                            } catch {
                              // noop
                            }
                            setCopiedId(card.id);
                          }}
                        >
                          <Share2 size={13} />{' '}
                          {copiedId === card.id ? 'Enlace copiado' : 'Compartir enlace'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {videos.length > 0 && (
            <div className="grid-cards">
              {videos
                .filter((v) => !sharedVideoId || v.id === sharedVideoId)
                .map((vid) => {
                  const embed = toEmbedVideoInfo(vid.video_url);
                  const url = buildVideoShareUrl(vid.id);
                  return (
                    <div key={vid.id} className="card form-stack">
                      <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                        <strong>{vid.title}</strong>
                        <span className="badge-neutral">{vid.category_tag}</span>
                      </div>
                      {embed.kind === 'iframe' ? (
                        <iframe
                          src={embed.src}
                          title={vid.title}
                          style={{ width: '100%', minHeight: 200, border: 'none', borderRadius: 8 }}
                          allowFullScreen
                        />
                      ) : embed.kind === 'video' ? (
                        <video
                          src={embed.src}
                          controls
                          controlsList="nodownload"
                          style={{ width: '100%', maxHeight: 220, borderRadius: 8 }}
                        />
                      ) : (
                        <a href={embed.src} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                          Ver video en plataforma
                        </a>
                      )}
                      {vid.description && <p className="muted" style={{ margin: 0 }}>{vid.description}</p>}
                      <div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(url);
                            } catch {
                              // noop
                            }
                            setCopiedId(vid.id);
                          }}
                        >
                          <Share2 size={13} />{' '}
                          {copiedId === vid.id ? 'Enlace copiado' : 'Compartir enlace'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {activeEntryAd && !isAuthenticated && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Publicidad patrocinador"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            display: 'grid',
            placeItems: 'center',
            padding: '1rem',
            zIndex: 1000,
          }}
        >
          <div className="card form-stack" style={{ maxWidth: 480, width: '100%' }}>
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <span className="badge-neutral">Publicidad Oficial — {activeEntryAd.title}</span>
              <button
                type="button"
                className="btn-secondary"
                disabled={skipCountdown > 0}
                onClick={() => setActiveEntryAd(null)}
              >
                <X size={14} /> {skipCountdown > 0 ? `Saltar en ${skipCountdown}s` : 'Saltar'}
              </button>
            </div>
            <img
              src={activeEntryAd.image_url}
              alt={activeEntryAd.title}
              style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 10 }}
            />
            {activeEntryAd.target_url && (
              <a
                href={activeEntryAd.target_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ justifyContent: 'center' }}
                onClick={() => trackAdEvent(activeEntryAd, 'click')}
              >
                {activeEntryAd.cta_text || 'Conocer más'}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
