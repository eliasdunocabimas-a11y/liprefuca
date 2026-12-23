import { describe, it, expect } from 'vitest';
import { calculateStandings, calculateTournamentStats } from './standings';
import type {
  Match,
  MatchEvent,
  MatchReport,
  PublicTeam,
  Tournament,
  TournamentTeam,
} from '../types/database';

const tournament: Tournament = {
  id: 't1',
  league_id: 'l1',
  season_id: 's1',
  modality_id: 'm1',
  category_id: 'c1',
  division_id: null,
  name: 'Apertura',
  slug: 'apertura',
  format: 'league',
  points_win: 3,
  points_draw: 1,
  points_loss: 0,
  forfeit_win_goals: 2,
  forfeit_loss_goals: 0,
  abandonment_point_deduction: 3,
  technical_blowout_diff: 9,
  is_home_and_away: false,
  status: 'active',
  rules_notes: null,
  created_at: '2026-01-01',
};

const makeTeam = (id: string, name: string): PublicTeam => ({
  id,
  league_id: 'l1',
  season_id: 's1',
  modality_id: 'm1',
  category_id: 'c1',
  division_id: null,
  name,
  slug: id,
  crest_url: null,
  coach_name: null,
  primary_color: null,
  secondary_color: null,
  registration_status: 'active',
});

describe('standings y estadísticas LIPREFUCA', () => {
  it('calcula tabla con actas aprobadas, aplica desempate directo y descuento por abandono', () => {
    const teams = [makeTeam('A', 'Club A'), makeTeam('B', 'Club B'), makeTeam('C', 'Club C')];
    const tTeams: TournamentTeam[] = [
      { id: 'tt1', league_id: 'l1', tournament_id: 't1', team_id: 'A', group_name: 'Único', status: 'active', forfeit_count: 0, manual_point_adjustment: 0 },
      { id: 'tt2', league_id: 'l1', tournament_id: 't1', team_id: 'B', group_name: 'Único', status: 'active', forfeit_count: 0, manual_point_adjustment: 0 },
      { id: 'tt3', league_id: 'l1', tournament_id: 't1', team_id: 'C', group_name: 'Único', status: 'active', forfeit_count: 0, manual_point_adjustment: -3 },
    ];

    const matches: Match[] = [
      { id: 'm1', league_id: 'l1', tournament_id: 't1', stage_id: 'st1', matchday_id: 'md1', home_team_id: 'A', away_team_id: 'B', leg_number: 1, scheduled_at: null, venue: null, referee_user_id: null, status: 'completed', status_reason: null, home_score: 1, away_score: 0 },
      { id: 'm2', league_id: 'l1', tournament_id: 't1', stage_id: 'st1', matchday_id: 'md2', home_team_id: 'B', away_team_id: 'C', leg_number: 1, scheduled_at: null, venue: null, referee_user_id: null, status: 'completed', status_reason: null, home_score: 2, away_score: 1 },
      { id: 'm3', league_id: 'l1', tournament_id: 't1', stage_id: 'st1', matchday_id: 'md3', home_team_id: 'C', away_team_id: 'A', leg_number: 1, scheduled_at: null, venue: null, referee_user_id: null, status: 'completed', status_reason: null, home_score: 1, away_score: 0 },
    ];

    const reports: MatchReport[] = [
      { id: 'r1', league_id: 'l1', tournament_id: 't1', match_id: 'm1', referee_user_id: null, assistant_referees: null, home_coach_name: null, away_coach_name: null, home_score: 1, away_score: 0, is_forfeit: false, forfeit_winner_team_id: null, technical_blowout_sealed: false, mvp_player_id: null, incidents: null, status: 'approved', submitted_at: null, approved_at: null, approved_by: null, rejection_reason: null, created_at: '2026-01-01' },
      { id: 'r2', league_id: 'l1', tournament_id: 't1', match_id: 'm2', referee_user_id: null, assistant_referees: null, home_score: 2, away_score: 1, home_coach_name: null, away_coach_name: null, is_forfeit: false, forfeit_winner_team_id: null, technical_blowout_sealed: false, mvp_player_id: null, incidents: null, status: 'approved', submitted_at: null, approved_at: null, approved_by: null, rejection_reason: null, created_at: '2026-01-01' },
      { id: 'r3', league_id: 'l1', tournament_id: 't1', match_id: 'm3', referee_user_id: null, assistant_referees: null, home_coach_name: null, away_coach_name: null, home_score: 1, away_score: 0, is_forfeit: false, forfeit_winner_team_id: null, technical_blowout_sealed: false, mvp_player_id: null, incidents: null, status: 'approved', submitted_at: null, approved_at: null, approved_by: null, rejection_reason: null, created_at: '2026-01-01' },
    ];

    const table = calculateStandings({
      tournament,
      tournamentTeams: tTeams,
      teams,
      matches,
      approvedReports: reports,
    });

    // A y B empatan en 3 pts y DG 0; A ganó el duelo directo 1-0 -> A queda 1° y B 2°. C tiene -3 pts de sanción -> 0 pts.
    expect(table.map((r) => r.teamId)).toEqual(['A', 'B', 'C']);
    expect(table[0].points).toBe(3);
    expect(table[2].points).toBe(0);
  });

  it('cuenta goles posteriores al sellado por goleada técnica (9 goles) para el máximo goleador', () => {
    const teams = [makeTeam('A', 'Club A'), makeTeam('B', 'Club B')];
    const matches: Match[] = [
      { id: 'm1', league_id: 'l1', tournament_id: 't1', stage_id: 'st1', matchday_id: 'md1', home_team_id: 'A', away_team_id: 'B', leg_number: 1, scheduled_at: null, venue: null, referee_user_id: null, status: 'completed', status_reason: null, home_score: 9, away_score: 0 },
    ];
    const reports: MatchReport[] = [
      { id: 'r1', league_id: 'l1', tournament_id: 't1', match_id: 'm1', referee_user_id: null, assistant_referees: null, home_coach_name: null, away_coach_name: null, home_score: 9, away_score: 0, is_forfeit: false, forfeit_winner_team_id: null, technical_blowout_sealed: true, mvp_player_id: 'p1', incidents: null, status: 'approved', submitted_at: null, approved_at: null, approved_by: null, rejection_reason: null, created_at: '2026-01-01' },
    ];
    const events: MatchEvent[] = [
      { id: 'e1', league_id: 'l1', report_id: 'r1', match_id: 'm1', team_id: 'A', player_id: 'p1', event_type: 'goal', minute: 10, counts_for_match_score: true, notes: null },
      { id: 'e2', league_id: 'l1', report_id: 'r1', match_id: 'm1', team_id: 'A', player_id: 'p1', event_type: 'goal', minute: 75, counts_for_match_score: false, notes: 'Post goleada técnica' },
      { id: 'e3', league_id: 'l1', report_id: 'r1', match_id: 'm1', team_id: 'A', player_id: 'gk1', event_type: 'goalkeeper_appearance', minute: null, counts_for_match_score: true, notes: null },
    ];

    const { playerStats } = calculateTournamentStats({
      matches,
      approvedReports: reports,
      events,
      players: [
        { id: 'p1', first_name: 'Luis', last_name: 'Goleador', current_team_id: 'A' },
        { id: 'gk1', first_name: 'Mario', last_name: 'Arquero', current_team_id: 'A' },
      ],
      teams,
    });

    const scorer = playerStats.find((s) => s.playerId === 'p1');
    const gk = playerStats.find((s) => s.playerId === 'gk1');
    expect(scorer?.goals).toBe(2);
    expect(scorer?.mvpCount).toBe(1);
    expect(gk?.goalkeeperMatches).toBe(1);
    expect(gk?.goalkeeperGoalsAgainst).toBe(0);
  });
});
