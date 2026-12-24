import { describe, it, expect } from 'vitest';
import { generateRoundRobinFixture } from './scheduleGenerator';
import { calculateStandings, calculateTournamentStats } from './standings';
import {
  computeDisciplinePlan,
  DEFAULT_DISCIPLINE_SETTINGS,
  evaluatePlayerEligibility,
} from './disciplineEngine';
import { DEFAULT_TRANSFER_SETTINGS, validateTransferCandidate } from './transferRules';
import { buildMatchdayEligibilityRows, buildTeamAccountSummaries } from './reportsExport';
import { aggregateAdMetrics, shouldTriggerEntryAd } from './mediaAndAds';
import type {
  AdCampaign,
  AdEvent,
  Category,
  DisciplinaryFine,
  Match,
  Matchday,
  MatchEvent,
  MatchReport,
  Player,
  PlayerSuspension,
  PlayerTransfer,
  Team,
  Tournament,
  TournamentTeam,
} from '../types/database';

describe('Módulo 10 — Prueba Integral End-to-End de LIPRE FUCA (Módulos 1 al 9)', () => {
  it('ejecuta flujo completo desde fixture hasta tabla, sanciones, traspasos, reportes y publicidad', () => {
    const categoryLibre: Category = {
      id: 'cat-libre',
      league_id: 'l-1',
      modality_id: 'm-1',
      name: 'Libre',
      slug: 'libre',
      birth_year_min: null,
      birth_year_max: null,
      female_extra_years: 0,
      players_on_field: 11,
      min_players_to_start: 7,
      match_periods: 2,
      period_duration_minutes: 35,
      ball_size: 'Nro 5',
      substitutions_limit: 5,
      allows_reentry: false,
      has_offside: true,
      allows_goalkeeper_passback: false,
      disciplinary_mode: 'standard',
      sort_order: 1,
      is_active: true,
    };

    const tournament: Tournament = {
      id: 't-1',
      league_id: 'l-1',
      season_id: 's-1',
      modality_id: 'm-1',
      category_id: 'cat-libre',
      division_id: null,
      name: 'Apertura 2026',
      slug: 'apertura-2026',
      format: 'groups_knockout',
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
      annexes_closed: false,
      created_at: '2026-01-01T00:00:00Z',
    };

    const teams: Team[] = ['Club A', 'Club B', 'Club C'].map((name, i) => ({
      id: `team-${i + 1}`,
      league_id: 'l-1',
      season_id: 's-1',
      modality_id: 'm-1',
      category_id: 'cat-libre',
      division_id: null,
      name,
      slug: `club-${i + 1}`,
      club_name: name,
      crest_url: null,
      delegate_name: null,
      delegate_phone: null,
      delegate_email: null,
      coach_name: null,
      registration_status: 'active',
      primary_color: '#C8102E',
      secondary_color: '#FFFFFF',
      custom_fields: {},
      created_at: '2026-01-01T00:00:00Z',
    }));

    const tournamentTeams: TournamentTeam[] = teams.map((t) => ({
      id: `tt-${t.id}`,
      league_id: 'l-1',
      tournament_id: tournament.id,
      team_id: t.id,
      group_name: 'Grupo A',
      status: 'active',
      forfeit_count: 0,
      manual_point_adjustment: 0,
    }));

    const players: Player[] = [
      {
        id: 'p-1',
        league_id: 'l-1',
        modality_id: 'm-1',
        category_id: 'cat-libre',
        division_id: null,
        current_team_id: 'team-1',
        first_name: 'Andrés',
        last_name: 'Silva',
        document_type: 'CI',
        document_number: 'V-1000',
        birth_date: '1998-05-10',
        nationality: 'Venezolana',
        gender: 'M',
        phone: null,
        email: null,
        emergency_contact_name: null,
        emergency_contact_phone: null,
        blood_type: 'O+',
        jersey_number: 9,
        registration_date: '2026-01-01',
        registration_number: 'LF-2026-00001',
        qr_token: 'qr-1',
        photo_url: null,
        id_document_path: null,
        minor_authorization_path: null,
        sport_status: 'enabled',
        user_id: null,
        custom_fields: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    // 1. Generar fixture Round-Robin
    const rounds = generateRoundRobinFixture(
      teams.map((t) => t.id),
      false
    );
    expect(rounds).toHaveLength(3);

    const matchdays: Matchday[] = rounds.map((r) => ({
      id: `md-${r.roundNumber}`,
      league_id: 'l-1',
      tournament_id: tournament.id,
      stage_id: 'st-grupos',
      name: `Jornada ${r.roundNumber}`,
      matchday_number: r.roundNumber,
      start_date: null,
      end_date: null,
    }));

    // 2. Partido Jornada 1 finalizado con acta aprobada, goles y tarjeta roja directa
    const match1: Match = {
      id: 'm-1',
      league_id: 'l-1',
      tournament_id: tournament.id,
      stage_id: 'st-grupos',
      matchday_id: 'md-1',
      home_team_id: 'team-1',
      away_team_id: 'team-2',
      leg_number: 1,
      scheduled_at: '2026-04-01T15:00:00Z',
      venue: 'Estadio Venoil',
      referee_user_id: null,
      status: 'completed',
      status_reason: null,
      home_score: 2,
      away_score: 0,
    };

    const report1: MatchReport = {
      id: 'rep-1',
      league_id: 'l-1',
      tournament_id: tournament.id,
      match_id: 'm-1',
      referee_user_id: null,
      assistant_referees: null,
      home_coach_name: null,
      away_coach_name: null,
      home_score: 2,
      away_score: 0,
      is_forfeit: false,
      forfeit_winner_team_id: null,
      technical_blowout_sealed: false,
      mvp_player_id: 'p-1',
      incidents: null,
      status: 'approved',
      submitted_at: '2026-04-01T17:00:00Z',
      approved_at: '2026-04-01T17:30:00Z',
      approved_by: 'admin-1',
      rejection_reason: null,
      created_at: '2026-04-01T17:00:00Z',
    };

    const events1: MatchEvent[] = [
      {
        id: 'ev-1',
        league_id: 'l-1',
        report_id: 'rep-1',
        match_id: 'm-1',
        team_id: 'team-1',
        player_id: 'p-1',
        event_type: 'goal',
        minute: 12,
        counts_for_match_score: true,
        notes: null,
      },
      {
        id: 'ev-2',
        league_id: 'l-1',
        report_id: 'rep-1',
        match_id: 'm-1',
        team_id: 'team-1',
        player_id: 'p-1',
        event_type: 'red_card',
        minute: 65,
        counts_for_match_score: true,
        notes: null,
      },
    ];

    // 3. Posiciones y goleador
    const standings = calculateStandings({
      tournament,
      tournamentTeams,
      teams,
      matches: [match1],
      approvedReports: [report1],
    });
    expect(standings[0].teamId).toBe('team-1');
    expect(standings[0].points).toBe(3);

    const stats = calculateTournamentStats({
      matches: [match1],
      approvedReports: [report1],
      events: events1,
      players,
      teams,
    });
    expect(stats.playerStats[0].goals).toBe(1);
    expect(stats.playerStats[0].redCards).toBe(1);

    // 4. Disciplina genera multa $2 y suspensión de 2 partidos
    const discPlan = computeDisciplinePlan({
      leagueId: 'l-1',
      settings: DEFAULT_DISCIPLINE_SETTINGS,
      tournaments: [tournament],
      categories: [categoryLibre],
      matches: [match1],
      reports: [report1],
      events: events1,
      existingFines: [],
      existingSuspensions: [],
    });
    expect(discPlan.newFines).toHaveLength(1);
    expect(discPlan.newFines[0].amount).toBe(2);
    expect(discPlan.newSuspensions[0].matches_total).toBe(2);

    const activeFine: DisciplinaryFine = {
      id: 'fine-1',
      ...discPlan.newFines[0],
      currency: 'USD',
      status: 'pending',
      issued_at: '2026-04-01T18:00:00Z',
      paid_at: null,
      payment_method: null,
      payment_reference: null,
      receipt_path: null,
      confirmed_by: null,
      created_at: '2026-04-01T18:00:00Z',
    };
    const activeSusp: PlayerSuspension = {
      id: 'susp-1',
      ...discPlan.newSuspensions[0],
      matches_served: 0,
      end_date: null,
      served_match_ids: [],
      created_at: '2026-04-01T18:00:00Z',
    };

    // 5. Bloqueo de alineación y traspaso por solvencia + cierre de anexos (Jornada 1 finalizada)
    expect(evaluatePlayerEligibility('p-1', [activeSusp], [activeFine]).blocked).toBe(true);
    const transferBlock = validateTransferCandidate({
      playerId: 'p-1',
      transferType: 'club_transfer',
      originTeam: teams[0],
      destinationTeam: teams[2],
      tournament,
      matchdays,
      matches: [match1],
      suspensions: [activeSusp],
      fines: [activeFine],
      settings: DEFAULT_TRANSFER_SETTINGS,
    });
    expect(transferBlock.valid).toBe(false);

    // 6. Reportes por jornada y estado de cuenta
    const eligReport = buildMatchdayEligibilityRows({
      players,
      teams,
      suspensions: [activeSusp],
      fines: [activeFine],
    });
    expect(eligReport[0].statusLabel).toBe('BLOQUEADO');

    const accountReport = buildTeamAccountSummaries({
      teams,
      fines: [activeFine],
      transfers: [] as PlayerTransfer[],
    });
    expect(accountReport[0].pendingFinesAmount).toBe(2);

    // 7. Publicidad entrada solo invitados y métricas diferenciadas
    const ad: AdCampaign = {
      id: 'ad-1',
      league_id: 'l-1',
      sponsor_id: 'sp-1',
      title: 'Sponsor',
      placement: 'entry_interstitial',
      image_url: 'https://cdn/ad.jpg',
      target_url: null,
      cta_text: null,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      status: 'active',
      skip_after_seconds: 5,
      launch_delay_seconds: 5,
      effective_view_seconds: 3,
      frequency_mode: 'once_per_session',
      frequency_hours: 24,
      created_at: '2026-01-01T00:00:00Z',
    };
    expect(
      shouldTriggerEntryAd({
        campaign: ad,
        isAuthenticated: false,
        onPublicView: true,
        sessionShownCampaignIds: [],
        lastShownTimestampMs: null,
      })
    ).toBe(true);
    const adEvents: AdEvent[] = [
      { id: '1', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'impression', visitor_session_key: 'a', created_at: '' },
      { id: '2', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'effective_view', visitor_session_key: 'a', created_at: '' },
    ];
    expect(aggregateAdMetrics([ad], adEvents)[0].effectiveRatePct).toBe(100);
  });
});
