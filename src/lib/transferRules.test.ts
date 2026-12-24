import { describe, it, expect } from 'vitest';
import {
  calculateTransferFeeSplit,
  DEFAULT_TRANSFER_SETTINGS,
  TRANSFER_STATUS_LABELS,
  validateTransferCandidate,
} from './transferRules';
import { parseTransferMatrix } from './transferImport';
import type { DisciplinaryFine, Match, Matchday, Player, Team, Tournament } from '../types/database';

const teamOrigin: Team = {
  id: 'team-1',
  league_id: 'l-1',
  season_id: 's-1',
  modality_id: 'm-1',
  category_id: 'cat-14',
  division_id: null,
  name: 'Real Cabimas Sub 14',
  slug: 'real-cabimas-sub14',
  club_name: 'Real Cabimas',
  crest_url: null,
  delegate_name: 'Pedro',
  delegate_phone: null,
  delegate_email: 'pedro@realcabimas.test',
  coach_name: null,
  registration_status: 'active',
  primary_color: null,
  secondary_color: null,
  custom_fields: {},
  created_at: '2026-01-01T00:00:00Z',
};

const teamSameClub: Team = {
  ...teamOrigin,
  id: 'team-2',
  category_id: 'cat-16',
  name: 'Real Cabimas Sub 16',
  slug: 'real-cabimas-sub16',
};

const teamOtherClub: Team = {
  ...teamOrigin,
  id: 'team-3',
  category_id: 'cat-14',
  name: 'Atlético Zulia',
  slug: 'atletico-zulia',
  club_name: 'Atlético Zulia',
  delegate_name: 'Luis',
  delegate_email: 'luis@zulia.test',
};

const tournamentOpen: Tournament = {
  id: 't-1',
  league_id: 'l-1',
  season_id: 's-1',
  modality_id: 'm-1',
  category_id: 'cat-14',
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
  annexes_closed: false,
  created_at: '2026-01-01T00:00:00Z',
};

describe('Módulo 7 — Traspasos, Solvencia, Cierre de Anexos y Tránsito', () => {
  it('calcula reparto $10 (50% liga / 50% club cedente) y define los 6 estados oficiales', () => {
    const split = calculateTransferFeeSplit('club_transfer', DEFAULT_TRANSFER_SETTINGS);
    expect(split).toEqual({ feeAmount: 10, leagueShare: 5, originClubShare: 5 });
    expect(Object.keys(TRANSFER_STATUS_LABELS)).toEqual([
      'draft',
      'requested',
      'pending_approval',
      'approved',
      'rejected',
      'cancelled',
    ]);
  });

  it('bloquea traspaso si jugador tiene multa impaga o si cerraron anexos (Jornada 1)', () => {
    const unpaidFine: DisciplinaryFine = {
      id: 'f-1',
      league_id: 'l-1',
      tournament_id: 't-1',
      match_id: null,
      match_event_id: null,
      player_id: 'p-1',
      team_id: 'team-1',
      source_type: 'yellow_card',
      amount: 1,
      currency: 'USD',
      status: 'pending',
      notes: null,
      issued_at: '2026-01-01T00:00:00Z',
      paid_at: null,
      payment_method: null,
      payment_reference: null,
      receipt_path: null,
      confirmed_by: null,
      created_at: '2026-01-01T00:00:00Z',
    };

    const resUnpaid = validateTransferCandidate({
      playerId: 'p-1',
      transferType: 'club_transfer',
      originTeam: teamOrigin,
      destinationTeam: teamOtherClub,
      tournament: tournamentOpen,
      matchdays: [],
      matches: [],
      suspensions: [],
      fines: [unpaidFine],
      settings: DEFAULT_TRANSFER_SETTINGS,
    });
    expect(resUnpaid.valid).toBe(false);
    expect(resUnpaid.solvencyVerified).toBe(false);

    const matchdays: Matchday[] = [
      {
        id: 'md-1',
        league_id: 'l-1',
        tournament_id: 't-1',
        stage_id: 'st-1',
        name: 'Jornada 1',
        matchday_number: 1,
        start_date: null,
        end_date: null,
      },
    ];
    const matches: Match[] = [
      {
        id: 'm-1',
        league_id: 'l-1',
        tournament_id: 't-1',
        stage_id: 'st-1',
        matchday_id: 'md-1',
        home_team_id: 'team-1',
        away_team_id: 'team-3',
        leg_number: 1,
        scheduled_at: null,
        venue: null,
        referee_user_id: null,
        status: 'completed',
        status_reason: null,
        home_score: 1,
        away_score: 0,
      },
    ];

    const resClosed = validateTransferCandidate({
      playerId: 'p-1',
      transferType: 'club_transfer',
      originTeam: teamOrigin,
      destinationTeam: teamOtherClub,
      tournament: tournamentOpen,
      matchdays,
      matches,
      suspensions: [],
      fines: [],
      settings: DEFAULT_TRANSFER_SETTINGS,
    });
    expect(resClosed.valid).toBe(false);
    expect(resClosed.errors.some((e) => e.includes('Cierre de anexos'))).toBe(true);
  });

  it('restringe jugador en tránsito (2 categorías) exclusivamente al mismo club y valida importación Excel', () => {
    const okTransit = validateTransferCandidate({
      playerId: 'p-1',
      transferType: 'same_club_transit',
      originTeam: teamOrigin,
      destinationTeam: teamSameClub,
      tournament: tournamentOpen,
      matchdays: [],
      matches: [],
      suspensions: [],
      fines: [],
      settings: DEFAULT_TRANSFER_SETTINGS,
    });
    expect(okTransit.valid).toBe(true);

    const badTransit = validateTransferCandidate({
      playerId: 'p-1',
      transferType: 'same_club_transit',
      originTeam: teamOrigin,
      destinationTeam: teamOtherClub,
      tournament: tournamentOpen,
      matchdays: [],
      matches: [],
      suspensions: [],
      fines: [],
      settings: DEFAULT_TRANSFER_SETTINGS,
    });
    expect(badTransit.valid).toBe(false);
    expect(badTransit.errors.some((e) => e.includes('mismo club'))).toBe(true);

    const player: Player = {
      id: 'p-1',
      league_id: 'l-1',
      modality_id: 'm-1',
      category_id: 'cat-14',
      division_id: null,
      current_team_id: 'team-1',
      first_name: 'Carlos',
      last_name: 'Mora',
      document_type: 'CI',
      document_number: 'V-777',
      birth_date: null,
      nationality: 'Venezolana',
      gender: 'M',
      phone: null,
      email: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_type: null,
      jersey_number: 7,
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
    };

    const preview = parseTransferMatrix(
      [
        ['Cedula / Documento', 'Tipo', 'Equipo destino', 'Torneo', 'Estado', 'Pago'],
        ['V-777', 'Traspaso', 'Atlético Zulia', 'Apertura', 'Pendiente de aprobacion', 'Pagado'],
      ],
      {
        players: [player],
        teams: [teamOrigin, teamSameClub, teamOtherClub],
        tournaments: [tournamentOpen],
        matchdays: [],
        matches: [],
        suspensions: [],
        fines: [],
        settings: DEFAULT_TRANSFER_SETTINGS,
      }
    );

    expect(preview.errorCount).toBe(0);
    expect(preview.validCount).toBe(1);
    expect(preview.rows[0].feeAmount).toBe(10);
  });
});
