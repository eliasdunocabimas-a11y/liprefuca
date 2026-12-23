import { describe, it, expect } from 'vitest';
import { generateRoundRobinFixture } from './scheduleGenerator';

describe('scheduleGenerator', () => {
  it('genera cruces equilibrados para cantidad par de equipos en 1 vuelta', () => {
    const matches = generateRoundRobinFixture(['A', 'B', 'C', 'D'], false);
    // 4 equipos => 3 jornadas × 2 partidos = 6 partidos únicos
    expect(matches).toHaveLength(6);
    const pairKeys = new Set(matches.map((m) => [m.homeTeamId, m.awayTeamId].sort().join('-')));
    expect(pairKeys.size).toBe(6);
  });

  it('duplica el fixture invirtiendo localía en ida y vuelta', () => {
    const matches = generateRoundRobinFixture(['A', 'B', 'C'], true);
    // 3 equipos => 3 jornadas ida (3 partidos) + 3 jornadas vuelta (3 partidos) = 6
    expect(matches).toHaveLength(6);
    expect(matches.filter((m) => m.legNumber === 1)).toHaveLength(3);
    expect(matches.filter((m) => m.legNumber === 2)).toHaveLength(3);
  });
});
