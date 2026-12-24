import { describe, it, expect } from 'vitest';
import {
  computeDisciplinePlan,
  DEFAULT_DISCIPLINE_SETTINGS,
  evaluatePlayerEligibility,
} from './disciplineEngine';
import { parseDisciplineMatrices } from './disciplineImport';
import type {
  Category,
  DisciplinaryFine,
  Match,
  MatchEvent,
  MatchReport,
  Player,
  PlayerSuspension,
  Team,
  Tournament,
} from '../types/database';

const baseCategories: Category[] = [
  {
    id: 'cat-ped',
    league_id: 'l-1',
    modality_id: 'm-1',
    name: 'Sub 10',
    slug: 'sub-10',
    birth_year_min: 2016,
    birth_year_max: 2017,
    female_extra_years: 1,
    players_on_field: 7,
    min_players_to_start: 5,
    match_periods: 2,
    period_duration_minutes: 25,
    ball_size: 'Nro 4',
    substitutions_limit: null,
    allows_reentry: true,
    has_offside: false,
    allows_goalkeeper_passback: false,
    disciplinary_mode: 'pedagogical',
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'cat-std',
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
    sort_order: 2,
    is_active: true,
  },
];

const tournaments: Tournament[] = [
  {
    id: 't-ped',
    league_id: 'l-1',
    season_id: 's-1',
    modality_id: 'm-1',
    category_id: 'cat-ped',
    division_id: null,
    name: 'Sub 10',
    slug: 'sub-10',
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
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 't-std',
    league_id: 'l-1',
    season_id: 's-1',
    modality_id: 'm-1',
    category_id: 'cat-std',
    division_id: null,
    name: 'Libre',
    slug: 'libre',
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
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Módulo 6 — Reglas disciplinarias, multas y bloqueos', () => {
  it('en Sub 8-10 pedagógico NO genera multa económica ni suspensión posterior', () => {
    const matches: Match[] = [
      {
        id: 'mp-1',
        league_id: 'l-1',
        tournament_id: 't-ped',
        stage_id: 'st-p',
        matchday_id: 'md-p',
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        leg_number: 1,
        scheduled_at: '2026-05-01T10:00:00Z',
        venue: null,
        referee_user_id: null,
        status: 'completed',
        status_reason: null,
        home_score: 1,
        away_score: 0,
      },
    ];
    const reports: MatchReport[] = [
      {
        id: 'rp-1',
        league_id: 'l-1',
        tournament_id: 't-ped',
        match_id: 'mp-1',
        referee_user_id: null,
        assistant_referees: null,
        home_coach_name: null,
        away_coach_name: null,
        home_score: 1,
        away_score: 0,
        is_forfeit: false,
        forfeit_winner_team_id: null,
        technical_blowout_sealed: false,
        mvp_player_id: null,
        incidents: null,
        status: 'approved',
        submitted_at: null,
        approved_at: '2026-05-01T12:00:00Z',
        approved_by: null,
        rejection_reason: null,
        created_at: '2026-05-01T12:00:00Z',
      },
    ];
    const events: MatchEvent[] = [
      {
        id: 'ep-1',
        league_id: 'l-1',
        report_id: 'rp-1',
        match_id: 'mp-1',
        team_id: 'team-1',
        player_id: 'kid-1',
        event_type: 'red_card',
        minute: 12,
        counts_for_match_score: true,
        notes: null,
      },
    ];

    const plan = computeDisciplinePlan({
      leagueId: 'l-1',
      settings: DEFAULT_DISCIPLINE_SETTINGS,
      tournaments,
      categories: baseCategories,
      matches,
      reports,
      events,
      existingFines: [],
      existingSuspensions: [],
    });

    expect(plan.newFines).toHaveLength(0);
    expect(plan.newSuspensions).toHaveLength(1);
    expect(plan.newSuspensions[0].is_pedagogical).toBe(true);
    expect(plan.newSuspensions[0].matches_total).toBe(0);
    expect(plan.newSuspensions[0].status).toBe('served');
  });

  it('aplica $1 amarilla, 3 amarillas = 1 partido, limpia al cambiar de fase y cumple suspensión en fase siguiente + forfait', () => {
    const matches: Match[] = [
      {
        id: 'm1',
        league_id: 'l-1',
        tournament_id: 't-std',
        stage_id: 'grupos',
        matchday_id: 'md1',
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        leg_number: 1,
        scheduled_at: '2026-05-01T15:00:00Z',
        venue: null,
        referee_user_id: null,
        status: 'completed',
        status_reason: null,
        home_score: 1,
        away_score: 0,
      },
      {
        id: 'm2',
        league_id: 'l-1',
        tournament_id: 't-std',
        stage_id: 'grupos',
        matchday_id: 'md2',
        home_team_id: 'team-1',
        away_team_id: 'team-3',
        leg_number: 1,
        scheduled_at: '2026-05-08T15:00:00Z',
        venue: null,
        referee_user_id: null,
        status: 'completed',
        status_reason: null,
        home_score: 2,
        away_score: 1,
      },
      {
        id: 'm3',
        league_id: 'l-1',
        tournament_id: 't-std',
        stage_id: 'grupos',
        matchday_id: 'md3',
        home_team_id: 'team-1',
        away_team_id: 'team-4',
        leg_number: 1,
        scheduled_at: '2026-05-15T15:00:00Z',
        venue: null,
        referee_user_id: null,
        status: 'completed',
        status_reason: null,
        home_score: 1,
        away_score: 1,
      },
      {
        id: 'm4',
        league_id: 'l-1',
        tournament_id: 't-std',
        stage_id: 'semifinal',
        matchday_id: 'md4',
        home_team_id: 'team-1',
        away_team_id: 'team-5',
        leg_number: 1,
        scheduled_at: '2026-05-22T15:00:00Z',
        venue: null,
        referee_user_id: null,
        status: 'forfeit',
        status_reason: null,
        home_score: 2,
        away_score: 0,
      },
    ];

    const reports: MatchReport[] = ['m1', 'm2', 'm3'].map((mid, i) => ({
      id: `r${i + 1}`,
      league_id: 'l-1',
      tournament_id: 't-std',
      match_id: mid,
      referee_user_id: null,
      assistant_referees: null,
      home_coach_name: null,
      away_coach_name: null,
      home_score: 1,
      away_score: 0,
      is_forfeit: false,
      forfeit_winner_team_id: null,
      technical_blowout_sealed: false,
      mvp_player_id: null,
      incidents: null,
      status: 'approved',
      submitted_at: null,
      approved_at: `2026-05-${String(1 + i * 7).padStart(2, '0')}T18:00:00Z`,
      approved_by: null,
      rejection_reason: null,
      created_at: '2026-05-01T00:00:00Z',
    }));

    const events: MatchEvent[] = [
      {
        id: 'e1',
        league_id: 'l-1',
        report_id: 'r1',
        match_id: 'm1',
        team_id: 'team-1',
        player_id: 'p1',
        event_type: 'yellow_card',
        minute: 10,
        counts_for_match_score: true,
        notes: null,
      },
      {
        id: 'e2',
        league_id: 'l-1',
        report_id: 'r2',
        match_id: 'm2',
        team_id: 'team-1',
        player_id: 'p1',
        event_type: 'yellow_card',
        minute: 20,
        counts_for_match_score: true,
        notes: null,
      },
      {
        id: 'e3',
        league_id: 'l-1',
        report_id: 'r3',
        match_id: 'm3',
        team_id: 'team-1',
        player_id: 'p1',
        event_type: 'yellow_card',
        minute: 30,
        counts_for_match_score: true,
        notes: null,
      },
    ];

    const firstPass = computeDisciplinePlan({
      leagueId: 'l-1',
      settings: DEFAULT_DISCIPLINE_SETTINGS,
      tournaments,
      categories: baseCategories,
      matches,
      reports,
      events,
      existingFines: [],
      existingSuspensions: [],
    });

    expect(firstPass.newFines).toHaveLength(3);
    expect(firstPass.newFines.every((f) => f.amount === 1)).toBe(true);
    expect(firstPass.newSuspensions).toHaveLength(1);
    expect(firstPass.newSuspensions[0].reason_type).toBe('yellow_accumulation');
    expect(firstPass.newSuspensions[0].matches_total).toBe(1);

    // Simular suspensión creada y verificar cumplimiento por forfait en fase siguiente (semifinal)
    const activeSusp: PlayerSuspension = {
      id: 'susp-1',
      ...firstPass.newSuspensions[0],
      matches_served: 0,
      end_date: null,
      served_match_ids: [],
      created_at: '2026-05-15T18:00:00Z',
    };

    const secondPass = computeDisciplinePlan({
      leagueId: 'l-1',
      settings: DEFAULT_DISCIPLINE_SETTINGS,
      tournaments,
      categories: baseCategories,
      matches,
      reports,
      events,
      existingFines: [],
      existingSuspensions: [activeSusp],
    });

    expect(secondPass.servedUpdates).toHaveLength(1);
    expect(secondPass.servedUpdates[0].newServedMatchIds).toEqual(['m4']);
    expect(secondPass.servedUpdates[0].newStatus).toBe('served');
  });

  it('bloquea alineación si hay suspensión o multa impaga y alerta hasta pagar', () => {
    const fines: DisciplinaryFine[] = [
      {
        id: 'f-1',
        league_id: 'l-1',
        tournament_id: 't-std',
        match_id: 'm1',
        match_event_id: null,
        player_id: 'p1',
        team_id: 'team-1',
        source_type: 'yellow_card',
        amount: 1,
        currency: 'USD',
        status: 'pending',
        notes: null,
        issued_at: '2026-05-01T00:00:00Z',
        paid_at: null,
        payment_method: null,
        payment_reference: null,
        receipt_path: null,
        confirmed_by: null,
        created_at: '2026-05-01T00:00:00Z',
      },
    ];

    const resUnpaid = evaluatePlayerEligibility('p1', [], fines);
    expect(resUnpaid.blocked).toBe(true);
    expect(resUnpaid.upcomingEnablementAlert).toContain('pendiente pagar $1.00');

    const resPaid = evaluatePlayerEligibility('p1', [], [{ ...fines[0], status: 'paid' }]);
    expect(resPaid.blocked).toBe(false);
    expect(resPaid.upcomingEnablementAlert).toBeNull();
  });

  it('valida importación masiva de multas y suspensiones desde Excel', () => {
    const players: Player[] = [
      {
        id: 'p1',
        league_id: 'l-1',
        modality_id: 'm-1',
        category_id: 'cat-std',
        division_id: null,
        current_team_id: 'team-1',
        first_name: 'Luis',
        last_name: 'Mendoza',
        document_type: 'CI',
        document_number: 'V-555',
        birth_date: null,
        nationality: 'Venezolana',
        gender: 'M',
        phone: null,
        email: null,
        emergency_contact_name: null,
        emergency_contact_phone: null,
        blood_type: null,
        jersey_number: 9,
        registration_date: '2026-01-01',
        registration_number: 'LF-2026-00001',
        qr_token: 'qr',
        photo_url: null,
        id_document_path: null,
        minor_authorization_path: null,
        sport_status: 'enabled',
        user_id: null,
        custom_fields: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    const teams: Team[] = [
      {
        id: 'team-1',
        league_id: 'l-1',
        season_id: 's-1',
        modality_id: 'm-1',
        category_id: 'cat-std',
        division_id: null,
        name: 'Equipo A',
        slug: 'equipo-a',
        crest_url: null,
        delegate_name: null,
        delegate_phone: null,
        delegate_email: null,
        coach_name: null,
        registration_status: 'active',
        primary_color: null,
        secondary_color: null,
        custom_fields: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const preview = parseDisciplineMatrices(
      [
        {
          name: 'Multas',
          rows: [
            ['Cedula / Documento', 'Equipo', 'Torneo', 'Concepto', 'Monto (USD)', 'Estado'],
            ['V-555', 'Equipo A', 'Libre', 'Comité Disciplinario', '5', 'Pendiente'],
          ],
        },
        {
          name: 'Suspensiones',
          rows: [
            ['Cedula / Documento', 'Equipo', 'Torneo', 'Tipo sancion', 'Motivo', 'Partidos'],
            ['V-555', 'Equipo A', 'Libre', 'Comité', 'Agresión verbal', '3'],
          ],
        },
      ],
      { players, teams, tournaments }
    );

    expect(preview.totalErrors).toBe(0);
    expect(preview.fines[0].amount).toBe(5);
    expect(preview.suspensions[0].matchesTotal).toBe(3);
  });
});
