import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateStandings } from '../lib/standings';
import {
  buildMatchdayEligibilityRows,
  buildTeamAccountSummaries,
  exportMatchdayEligibilityExcel,
  exportTeamAccountExcel,
  generateMatchdayEligibilityPdf,
  generateMatchReportPdf,
  generateTeamAccountPdf,
  generateWeeklyBulletinPdf,
} from '../lib/reportsExport';
import type {
  DisciplinaryFine,
  League,
  Match,
  MatchEvent,
  MatchReport,
  Player,
  PlayerSuspension,
  PlayerTransfer,
  PublicSanctionBulletin,
  Team,
  Tournament,
  TournamentTeam,
} from '../types/database';

interface ReportsPanelProps {
  league: League;
}

export function ReportsPanel({ league }: ReportsPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamFilter, setSelectedTeamFilter] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [tournamentTeams, setTournamentTeams] = useState<TournamentTeam[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [reports, setReports] = useState<MatchReport[]>([]);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [fines, setFines] = useState<DisciplinaryFine[]>([]);
  const [suspensions, setSuspensions] = useState<PlayerSuspension[]>([]);
  const [transfers, setTransfers] = useState<PlayerTransfer[]>([]);
  const [bulletin, setBulletin] = useState<PublicSanctionBulletin[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState('');

  const loadData = useCallback(async () => {
    if (!supabase || !league.id) return;
    const [tRes, tmRes, plRes, ttRes, mRes, repRes, evRes, fRes, sRes, trRes, bulRes] =
      await Promise.all([
        supabase.from('tournaments').select('*').eq('league_id', league.id).order('created_at', { ascending: false }),
        supabase.from('teams').select('*').eq('league_id', league.id).order('name'),
        supabase.from('players').select('*').eq('league_id', league.id).order('last_name'),
        supabase.from('tournament_teams').select('*').eq('league_id', league.id),
        supabase.from('matches').select('*').eq('league_id', league.id).order('scheduled_at', { ascending: true }),
        supabase.from('match_reports').select('*').eq('league_id', league.id).eq('status', 'approved'),
        supabase.from('match_events').select('*').eq('league_id', league.id),
        supabase.from('disciplinary_fines').select('*').eq('league_id', league.id),
        supabase.from('player_suspensions').select('*').eq('league_id', league.id),
        supabase.from('player_transfers').select('*').eq('league_id', league.id),
        supabase.from('public_sanctions_bulletin').select('*').eq('league_id', league.id),
      ]);

    const loadedT = (tRes.data as Tournament[]) ?? [];
    setTournaments(loadedT);
    setTeams((tmRes.data as Team[]) ?? []);
    setPlayers((plRes.data as Player[]) ?? []);
    setTournamentTeams((ttRes.data as TournamentTeam[]) ?? []);
    setMatches((mRes.data as Match[]) ?? []);
    const loadedReps = (repRes.data as MatchReport[]) ?? [];
    setReports(loadedReps);
    setEvents((evRes.data as MatchEvent[]) ?? []);
    setFines((fRes.data as DisciplinaryFine[]) ?? []);
    setSuspensions((sRes.data as PlayerSuspension[]) ?? []);
    setTransfers((trRes.data as PlayerTransfer[]) ?? []);
    setBulletin((bulRes.data as PublicSanctionBulletin[]) ?? []);

    if (loadedT.length > 0 && !selectedTournamentId) {
      setSelectedTournamentId(loadedT[0].id);
    }
    if (loadedReps.length > 0 && !selectedMatchId) {
      setSelectedMatchId(loadedReps[0].match_id);
    }
  }, [league.id, selectedTournamentId, selectedMatchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeTournament = tournaments.find((t) => t.id === selectedTournamentId) ?? null;
  const tournamentMatches = matches.filter((m) => m.tournament_id === selectedTournamentId);
  const tournamentReports = reports.filter((r) => r.tournament_id === selectedTournamentId);
  const standings = activeTournament
    ? calculateStandings({
        tournament: activeTournament,
        tournamentTeams: tournamentTeams.filter((tt) => tt.tournament_id === selectedTournamentId),
        teams,
        matches: tournamentMatches,
        approvedReports: tournamentReports,
      })
    : [];

  const accountSummaries = buildTeamAccountSummaries({ teams, fines, transfers });
  const eligibilityRows = buildMatchdayEligibilityRows({
    players,
    teams,
    suspensions,
    fines,
    teamIdFilter: selectedTeamFilter || undefined,
  });

  function handleDownloadWeeklyBulletin() {
    const recentResults = tournamentReports.map((rep) => {
      const m = matches.find((item) => item.id === rep.match_id);
      const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
      const away = teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
      return {
        label: `${home} vs ${away}`,
        score: `${rep.home_score} - ${rep.away_score}`,
        date: m?.scheduled_at ? new Date(m.scheduled_at).toLocaleDateString() : 'Oficial',
      };
    });

    generateWeeklyBulletinPdf({
      league,
      tournamentName: activeTournament?.name ?? league.short_name,
      standings,
      recentResults,
      sanctions: bulletin,
    });
  }

  function handleDownloadOfficialMatchPdf() {
    const rep = reports.find((r) => r.match_id === selectedMatchId);
    const match = matches.find((m) => m.id === selectedMatchId);
    if (!rep || !match) return;
    const tour = tournaments.find((t) => t.id === match.tournament_id);
    const home = teams.find((t) => t.id === match.home_team_id)?.name ?? 'Local';
    const away = teams.find((t) => t.id === match.away_team_id)?.name ?? 'Visitante';
    generateMatchReportPdf({
      league,
      tournamentName: tour?.name ?? league.short_name,
      match,
      report: rep,
      homeTeamName: home,
      awayTeamName: away,
      events: events.filter((e) => e.report_id === rep.id),
      players,
    });
  }

  return (
    <div className="form-stack">
      <div className="card form-stack">
        <h3>
          <FileText size={16} /> Catálogo Oficial de Reportes PDF y Excel (REP-01)
        </h3>
        <div className="form-grid">
          <label className="field-label">
            Torneo de referencia
            <select
              className="field-select"
              value={selectedTournamentId}
              onChange={(e) => setSelectedTournamentId(e.target.value)}
            >
              <option value="">Seleccionar torneo</option>
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Filtrar habilitados por equipo
            <select
              className="field-select"
              value={selectedTeamFilter}
              onChange={(e) => setSelectedTeamFilter(e.target.value)}
            >
              <option value="">Todos los equipos</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid-cards">
          <div className="perm-group form-stack">
            <h4>1. Boletín Semanal Oficial (PDF)</h4>
            <p className="muted" style={{ margin: 0 }}>
              Incluye resultados aprobados, tabla de posiciones y listado de sancionados vigentes.
            </p>
            <div>
              <button
                type="button"
                className="btn-primary"
                onClick={handleDownloadWeeklyBulletin}
              >
                <Download size={14} /> Descargar Boletín PDF
              </button>
            </div>
          </div>

          <div className="perm-group form-stack">
            <h4>2. Acta Oficial de Partido (PDF)</h4>
            <select
              className="field-select"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
            >
              <option value="">Seleccionar acta aprobada</option>
              {reports.map((r) => {
                const m = matches.find((item) => item.id === r.match_id);
                const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
                const away = teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
                return (
                  <option key={r.id} value={r.match_id}>
                    {home} {r.home_score}-{r.away_score} {away}
                  </option>
                );
              })}
            </select>
            <div>
              <button
                type="button"
                className="btn-primary"
                disabled={!selectedMatchId}
                onClick={handleDownloadOfficialMatchPdf}
              >
                <Download size={14} /> Descargar Acta PDF
              </button>
            </div>
          </div>

          <div className="perm-group form-stack">
            <h4>3. Estado de Cuenta por Equipo (Multas y Traspasos)</h4>
            <p className="muted" style={{ margin: 0 }}>
              Saldos pendientes, multas pagadas e ingresos/aportes por traspasos ($10 / 50%).
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => exportTeamAccountExcel(accountSummaries, league.short_name)}
              >
                <FileSpreadsheet size={14} /> Excel (.xlsx)
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => generateTeamAccountPdf(league, accountSummaries)}
              >
                <Download size={14} /> PDF
              </button>
            </div>
          </div>

          <div className="perm-group form-stack">
            <h4>4. Listado de Habilitados y Suspendidos por Jornada</h4>
            <p className="muted" style={{ margin: 0 }}>
              Control reglamentario para delegados y árbitros antes de cada encuentro.
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => exportMatchdayEligibilityExcel(eligibilityRows, league.short_name)}
              >
                <FileSpreadsheet size={14} /> Excel (.xlsx)
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => generateMatchdayEligibilityPdf(league, eligibilityRows)}
              >
                <Download size={14} /> PDF
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h4>Vista previa: Estado de Cuenta por Equipo ({accountSummaries.length})</h4>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Multas pendientes</th>
                <th>Saldo pendiente</th>
                <th>Pagadas</th>
                <th>Ingreso traspasos (50%)</th>
              </tr>
            </thead>
            <tbody>
              {accountSummaries.map((s) => (
                <tr key={s.teamId}>
                  <td>
                    <strong>{s.teamName}</strong>
                  </td>
                  <td>{s.pendingFinesCount}</td>
                  <td>${s.pendingFinesAmount.toFixed(2)}</td>
                  <td>${s.paidFinesAmount.toFixed(2)}</td>
                  <td>${s.originClubShareEarned.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
