import type {
  Match,
  MatchEvent,
  MatchReport,
  Player,
  PublicTeam,
  Tournament,
  TournamentTeam,
} from '../types/database';

export interface StandingRow {
  position: number;
  teamId: string;
  teamName: string;
  groupName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  needsPlayoff: boolean;
}

export interface PlayerStatRow {
  playerId: string;
  playerName: string;
  teamName: string;
  goals: number;
  yellowCards: number;
  secondYellows: number;
  redCards: number;
  mvpCount: number;
  goalkeeperMatches: number;
  goalkeeperGoalsAgainst: number;
}

export interface TeamStatRow {
  teamId: string;
  teamName: string;
  goalsScored: number;
  goalsConceded: number;
  yellowCards: number;
  redCards: number;
}

/**
 * Calcula la tabla de posiciones exclusivamente con actas aprobadas,
 * aplicando puntuación y criterios de desempate del Art. 17° y Art. 23° LIPREFUCA.
 */
export function calculateStandings(params: {
  tournament: Tournament;
  tournamentTeams: TournamentTeam[];
  teams: PublicTeam[];
  matches: Match[];
  approvedReports: MatchReport[];
  groupFilter?: string;
}): StandingRow[] {
  const { tournament, tournamentTeams, teams, matches, approvedReports, groupFilter } = params;

  const enrolled = tournamentTeams.filter(
    (tt) => !groupFilter || tt.group_name === groupFilter
  );

  const rowMap = new Map<string, StandingRow>();
  for (const tt of enrolled) {
    const team = teams.find((t) => t.id === tt.team_id);
    rowMap.set(tt.team_id, {
      position: 0,
      teamId: tt.team_id,
      teamName: team?.name ?? 'Equipo',
      groupName: tt.group_name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: tt.manual_point_adjustment,
      needsPlayoff: false,
    });
  }

  const reportByMatch = new Map<string, MatchReport>();
  for (const rep of approvedReports) {
    if (rep.status === 'approved') {
      reportByMatch.set(rep.match_id, rep);
    }
  }

  const h2hPoints = new Map<string, number>();
  const addH2H = (teamA: string, teamB: string, pts: number) => {
    const key = `${teamA}:${teamB}`;
    h2hPoints.set(key, (h2hPoints.get(key) ?? 0) + pts);
  };

  for (const match of matches) {
    const report = reportByMatch.get(match.id);
    if (!report) continue;

    const homeRow = rowMap.get(match.home_team_id);
    const awayRow = rowMap.get(match.away_team_id);
    if (!homeRow || !awayRow) continue;

    let homeGoals = report.home_score;
    let awayGoals = report.away_score;

    if (report.is_forfeit && report.forfeit_winner_team_id) {
      if (report.forfeit_winner_team_id === match.home_team_id) {
        homeGoals = tournament.forfeit_win_goals;
        awayGoals = tournament.forfeit_loss_goals;
      } else {
        homeGoals = tournament.forfeit_loss_goals;
        awayGoals = tournament.forfeit_win_goals;
      }
    }

    homeRow.played += 1;
    awayRow.played += 1;
    homeRow.goalsFor += homeGoals;
    homeRow.goalsAgainst += awayGoals;
    awayRow.goalsFor += awayGoals;
    awayRow.goalsAgainst += homeGoals;

    if (homeGoals > awayGoals) {
      homeRow.won += 1;
      awayRow.lost += 1;
      homeRow.points += tournament.points_win;
      awayRow.points += tournament.points_loss;
      addH2H(homeRow.teamId, awayRow.teamId, tournament.points_win);
      addH2H(awayRow.teamId, homeRow.teamId, tournament.points_loss);
    } else if (awayGoals > homeGoals) {
      awayRow.won += 1;
      homeRow.lost += 1;
      awayRow.points += tournament.points_win;
      homeRow.points += tournament.points_loss;
      addH2H(awayRow.teamId, homeRow.teamId, tournament.points_win);
      addH2H(homeRow.teamId, awayRow.teamId, tournament.points_loss);
    } else {
      homeRow.drawn += 1;
      awayRow.drawn += 1;
      homeRow.points += tournament.points_draw;
      awayRow.points += tournament.points_draw;
      addH2H(homeRow.teamId, awayRow.teamId, tournament.points_draw);
      addH2H(awayRow.teamId, homeRow.teamId, tournament.points_draw);
    }
  }

  const rows = Array.from(rowMap.values()).map((r) => ({
    ...r,
    goalDifference: r.goalsFor - r.goalsAgainst,
  }));

  // Ordenamiento Art. 23°: Puntos -> DG -> Enfrentamiento directo -> GF
  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;

    const aVsB = h2hPoints.get(`${a.teamId}:${b.teamId}`) ?? 0;
    const bVsA = h2hPoints.get(`${b.teamId}:${a.teamId}`) ?? 0;
    if (bVsA !== aVsB) return bVsA - aVsB;

    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.teamName.localeCompare(b.teamName);
  });

  return rows.map((row, idx) => {
    const prev = idx > 0 ? rows[idx - 1] : null;
    const next = idx < rows.length - 1 ? rows[idx + 1] : null;
    const isFullTieWith = (other: StandingRow | null) =>
      Boolean(
        other &&
          other.points === row.points &&
          other.goalDifference === row.goalDifference &&
          other.goalsFor === row.goalsFor &&
          (h2hPoints.get(`${row.teamId}:${other.teamId}`) ?? 0) ===
            (h2hPoints.get(`${other.teamId}:${row.teamId}`) ?? 0)
      );

    return {
      ...row,
      position: idx + 1,
      needsPlayoff: isFullTieWith(prev) || isFullTieWith(next),
    };
  });
}

export function calculateTournamentStats(params: {
  matches: Match[];
  approvedReports: MatchReport[];
  events: MatchEvent[];
  players: Array<Pick<Player, 'id' | 'first_name' | 'last_name' | 'current_team_id'>>;
  teams: PublicTeam[];
}): { playerStats: PlayerStatRow[]; teamStats: TeamStatRow[] } {
  const { matches, approvedReports, events, players, teams } = params;
  const approvedById = new Map(
    approvedReports.filter((r) => r.status === 'approved').map((r) => [r.id, r])
  );
  const matchById = new Map(matches.map((m) => [m.id, m]));

  const playerMap = new Map<string, PlayerStatRow>();
  const ensurePlayer = (playerId: string, fallbackTeamId?: string): PlayerStatRow => {
    const existing = playerMap.get(playerId);
    if (existing) return existing;
    const p = players.find((pl) => pl.id === playerId);
    const team = teams.find((t) => t.id === (p?.current_team_id ?? fallbackTeamId));
    const created: PlayerStatRow = {
      playerId,
      playerName: p ? `${p.first_name} ${p.last_name}` : 'Jugador',
      teamName: team?.name ?? '—',
      goals: 0,
      yellowCards: 0,
      secondYellows: 0,
      redCards: 0,
      mvpCount: 0,
      goalkeeperMatches: 0,
      goalkeeperGoalsAgainst: 0,
    };
    playerMap.set(playerId, created);
    return created;
  };

  const teamMap = new Map<string, TeamStatRow>();
  const ensureTeam = (teamId: string): TeamStatRow => {
    const existing = teamMap.get(teamId);
    if (existing) return existing;
    const team = teams.find((t) => t.id === teamId);
    const created: TeamStatRow = {
      teamId,
      teamName: team?.name ?? 'Equipo',
      goalsScored: 0,
      goalsConceded: 0,
      yellowCards: 0,
      redCards: 0,
    };
    teamMap.set(teamId, created);
    return created;
  };

  for (const rep of approvedById.values()) {
    const match = matchById.get(rep.match_id);
    if (!match) continue;
    const homeTeam = ensureTeam(match.home_team_id);
    const awayTeam = ensureTeam(match.away_team_id);
    homeTeam.goalsScored += rep.home_score;
    homeTeam.goalsConceded += rep.away_score;
    awayTeam.goalsScored += rep.away_score;
    awayTeam.goalsConceded += rep.home_score;

    if (rep.mvp_player_id) {
      ensurePlayer(rep.mvp_player_id).mvpCount += 1;
    }
  }

  for (const ev of events) {
    const rep = approvedById.get(ev.report_id);
    if (!rep) continue;
    const match = matchById.get(ev.match_id);
    const teamStat = ensureTeam(ev.team_id);

    if (ev.event_type === 'yellow_card') {
      teamStat.yellowCards += 1;
      if (ev.player_id) ensurePlayer(ev.player_id, ev.team_id).yellowCards += 1;
    } else if (ev.event_type === 'second_yellow') {
      teamStat.yellowCards += 2;
      teamStat.redCards += 1;
      if (ev.player_id) {
        const ps = ensurePlayer(ev.player_id, ev.team_id);
        ps.secondYellows += 1;
        ps.redCards += 1;
      }
    } else if (ev.event_type === 'red_card') {
      teamStat.redCards += 1;
      if (ev.player_id) ensurePlayer(ev.player_id, ev.team_id).redCards += 1;
    } else if (ev.event_type === 'goal') {
      // Todos los goles (incluso tras goleada técnica de 9) suman al máximo goleador (Art. 17° Par. 1)
      if (ev.player_id) ensurePlayer(ev.player_id, ev.team_id).goals += 1;
    } else if (ev.event_type === 'goalkeeper_appearance' && ev.player_id && match) {
      const ps = ensurePlayer(ev.player_id, ev.team_id);
      ps.goalkeeperMatches += 1;
      const conceded = ev.team_id === match.home_team_id ? rep.away_score : rep.home_score;
      ps.goalkeeperGoalsAgainst += conceded;
    }
  }

  return {
    playerStats: Array.from(playerMap.values()),
    teamStats: Array.from(teamMap.values()),
  };
}
