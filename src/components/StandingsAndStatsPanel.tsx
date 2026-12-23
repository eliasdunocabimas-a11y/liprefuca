import { useEffect, useState } from 'react';
import { Award, BarChart3 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateStandings, calculateTournamentStats } from '../lib/standings';
import type {
  Match,
  MatchEvent,
  MatchReport,
  Player,
  PublicTeam,
  Tournament,
  TournamentTeam,
} from '../types/database';

interface StandingsAndStatsPanelProps {
  leagueId: string;
  includePlayerNames?: boolean;
}

export function StandingsAndStatsPanel({
  leagueId,
  includePlayerNames = true,
}: StandingsAndStatsPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');

  const [teams, setTeams] = useState<PublicTeam[]>([]);
  const [tournamentTeams, setTournamentTeams] = useState<TournamentTeam[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [reports, setReports] = useState<MatchReport[]>([]);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [players, setPlayers] = useState<
    Array<Pick<Player, 'id' | 'first_name' | 'last_name' | 'current_team_id'>>
  >([]);

  useEffect(() => {
    if (!supabase || !leagueId) return;
    Promise.all([
      supabase
        .from('tournaments')
        .select('*')
        .eq('league_id', leagueId)
        .in('status', ['active', 'finished'])
        .order('created_at', { ascending: false }),
      supabase.from('public_teams').select('*').eq('league_id', leagueId),
    ]).then(([tRes, teamRes]) => {
      const list = (tRes.data as Tournament[]) ?? [];
      setTournaments(list);
      setTeams((teamRes.data as PublicTeam[]) ?? []);
      if (list.length > 0 && !list.some((t) => t.id === selectedTournamentId)) {
        setSelectedTournamentId(list[0].id);
      }
    });
  }, [leagueId, selectedTournamentId]);

  useEffect(() => {
    if (!supabase || !selectedTournamentId) return;
    Promise.all([
      supabase.from('tournament_teams').select('*').eq('tournament_id', selectedTournamentId),
      supabase.from('matches').select('*').eq('tournament_id', selectedTournamentId),
      supabase
        .from('match_reports')
        .select('*')
        .eq('tournament_id', selectedTournamentId)
        .eq('status', 'approved'),
      supabase
        .from('public_player_cards')
        .select('player_id, full_name, team_name')
        .eq('league_id', leagueId),
    ]).then(([ttRes, mRes, repRes, plRes]) => {
      const loadedReps = (repRes.data as MatchReport[]) ?? [];
      setTournamentTeams((ttRes.data as TournamentTeam[]) ?? []);
      setMatches((mRes.data as Match[]) ?? []);
      setReports(loadedReps);
      const cardPlayers = ((plRes.data as Array<{ player_id: string; full_name: string }>) ?? []).map(
        (c) => ({
          id: c.player_id,
          first_name: c.full_name,
          last_name: '',
          current_team_id: null,
        })
      );
      setPlayers(cardPlayers);

      if (supabase && loadedReps.length > 0) {
        supabase
          .from('match_events')
          .select('*')
          .in(
            'report_id',
            loadedReps.map((r) => r.id)
          )
          .then(({ data }) => setEvents((data as MatchEvent[]) ?? []));
      } else {
        setEvents([]);
      }
    });
  }, [leagueId, selectedTournamentId, includePlayerNames]);

  const activeTournament = tournaments.find((t) => t.id === selectedTournamentId) ?? null;
  const groups = Array.from(new Set(tournamentTeams.map((tt) => tt.group_name)));

  const standings = activeTournament
    ? calculateStandings({
        tournament: activeTournament,
        tournamentTeams,
        teams,
        matches,
        approvedReports: reports,
        groupFilter: groupFilter === 'all' ? undefined : groupFilter,
      })
    : [];

  const { playerStats, teamStats } = calculateTournamentStats({
    matches,
    approvedReports: reports,
    events,
    players,
    teams,
  });

  const topScorers = [...playerStats]
    .filter((p) => p.goals > 0)
    .sort((a, b) => b.goals - a.goals);

  const goalkeepers = [...playerStats]
    .filter((p) => p.goalkeeperMatches > 0)
    .sort((a, b) => a.goalkeeperGoalsAgainst - b.goalkeeperGoalsAgainst);

  return (
    <div className="form-stack">
      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3>
              <BarChart3 size={16} /> Tabla de Posiciones y Estadísticas
            </h3>
            <p className="muted">
              Calculado automáticamente a partir de actas aprobadas (Art. 17° y Art. 23°).
            </p>
          </div>
          <div className="row-actions">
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
            {groups.length > 1 && (
              <select
                className="field-select"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
              >
                <option value="all">Todos los grupos</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pos</th>
                <th>Equipo</th>
                <th>Grupo</th>
                <th>PJ</th>
                <th>PG</th>
                <th>PE</th>
                <th>PP</th>
                <th>GF</th>
                <th>GC</th>
                <th>DG</th>
                <th>Pts</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => (
                <tr key={row.teamId}>
                  <td>
                    <strong>{row.position}</strong>
                  </td>
                  <td>
                    <strong>{row.teamName}</strong>{' '}
                    {row.needsPlayoff && <span className="badge-neutral">Empate (Playoff)</span>}
                  </td>
                  <td>{row.groupName}</td>
                  <td>{row.played}</td>
                  <td>{row.won}</td>
                  <td>{row.drawn}</td>
                  <td>{row.lost}</td>
                  <td>{row.goalsFor}</td>
                  <td>{row.goalsAgainst}</td>
                  <td>{row.goalDifference}</td>
                  <td>
                    <strong>{row.points}</strong>
                  </td>
                </tr>
              ))}
              {standings.length === 0 && (
                <tr>
                  <td colSpan={11} className="muted">
                    No hay equipos o actas aprobadas para este torneo todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-two">
        <div className="card">
          <h4>
            <Award size={15} /> Máximos Goleadores
          </h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Jugador</th>
                  <th>Equipo</th>
                  <th>Goles</th>
                </tr>
              </thead>
              <tbody>
                {topScorers.map((p) => (
                  <tr key={p.playerId}>
                    <td>{p.playerName}</td>
                    <td>{p.teamName}</td>
                    <td>
                      <strong>{p.goals}</strong>
                    </td>
                  </tr>
                ))}
                {topScorers.length === 0 && (
                  <tr>
                    <td colSpan={3} className="muted">
                      Sin goles registrados en actas aprobadas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h4>Porteros menos goleados y Tarjetas por equipo</h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Arquero</th>
                  <th>PJ</th>
                  <th>GC</th>
                </tr>
              </thead>
              <tbody>
                {goalkeepers.map((g) => (
                  <tr key={g.playerId}>
                    <td>
                      {g.playerName} ({g.teamName})
                    </td>
                    <td>{g.goalkeeperMatches}</td>
                    <td>{g.goalkeeperGoalsAgainst}</td>
                  </tr>
                ))}
                {goalkeepers.length === 0 && (
                  <tr>
                    <td colSpan={3} className="muted">
                      Sin actuaciones de arquero registradas aún.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {teamStats.length > 0 && (
            <div className="table-wrap" style={{ marginTop: '1rem' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Equipo</th>
                    <th>TA</th>
                    <th>TR</th>
                  </tr>
                </thead>
                <tbody>
                  {teamStats.map((ts) => (
                    <tr key={ts.teamId}>
                      <td>{ts.teamName}</td>
                      <td>{ts.yellowCards}</td>
                      <td>{ts.redCards}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
