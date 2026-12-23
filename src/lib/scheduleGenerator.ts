import type { MatchStatus, StageType, TournamentFormat, TournamentStatus } from '../types/database';

export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  league: 'Todos contra todos',
  groups_knockout: 'Fase de grupos + Eliminatorias',
  knockout: 'Eliminación directa',
};

export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: 'Borrador',
  active: 'En curso',
  finished: 'Finalizado',
  archived: 'Archivado',
};

export const STAGE_TYPE_LABELS: Record<StageType, string> = {
  regular: 'Fase Regular',
  groups: 'Fase de Grupos',
  knockout: 'Eliminatorias / Cruzados',
  semifinal: 'Semifinales',
  final: 'Final',
};

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  scheduled: 'Programado',
  in_progress: 'En juego',
  completed: 'Finalizado',
  postponed: 'Aplazado',
  suspended: 'Suspendido',
  forfeit: 'Forfait (2×0)',
  cancelled: 'Anulado',
};

export interface RoundRobinMatch {
  roundNumber: number;
  legNumber: 1 | 2;
  homeTeamId: string;
  awayTeamId: string;
}

/**
 * Genera cruces round-robin equilibrados (método círculo) para un grupo o fase regular.
 * Soporta partidos de ida (1 vuelta) o ida y vuelta (2 vueltas).
 */
export function generateRoundRobinFixture(
  teamIds: string[],
  isHomeAndAway: boolean
): RoundRobinMatch[] {
  if (teamIds.length < 2) return [];

  const list: Array<string | null> = [...teamIds];
  if (list.length % 2 !== 0) {
    list.push(null); // Descansa (bye)
  }

  const n = list.length;
  const roundsCount = n - 1;
  const firstLegMatches: RoundRobinMatch[] = [];
  const rotation = [...list];

  for (let round = 1; round <= roundsCount; round += 1) {
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      if (a && b) {
        const swap = round % 2 === 0 && i === 0;
        firstLegMatches.push({
          roundNumber: round,
          legNumber: 1,
          homeTeamId: swap ? b : a,
          awayTeamId: swap ? a : b,
        });
      }
    }

    const fixed = rotation[0];
    const rest = rotation.slice(1);
    const last = rest.pop();
    if (last !== undefined) {
      rest.unshift(last);
    }
    rotation.splice(0, rotation.length, fixed, ...rest);
  }

  if (!isHomeAndAway) return firstLegMatches;

  const secondLegMatches: RoundRobinMatch[] = firstLegMatches.map((m) => ({
    roundNumber: m.roundNumber + roundsCount,
    legNumber: 2,
    homeTeamId: m.awayTeamId,
    awayTeamId: m.homeTeamId,
  }));

  return [...firstLegMatches, ...secondLegMatches];
}
