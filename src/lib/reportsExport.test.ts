import { describe, it, expect } from 'vitest';
import { buildMatchdayEligibilityRows, buildTeamAccountSummaries } from './reportsExport';
import type { DisciplinaryFine, Player, PlayerSuspension, PlayerTransfer, Team } from '../types/database';

const teamA: Team = {
  id: 'team-a',
  league_id: 'l-1',
  season_id: 's-1',
  modality_id: 'm-1',
  category_id: 'c-1',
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
};

const player1: Player = {
  id: 'p-1',
  league_id: 'l-1',
  modality_id: 'm-1',
  category_id: 'c-1',
  division_id: null,
  current_team_id: 'team-a',
  first_name: 'José',
  last_name: 'Rivas',
  document_type: 'CI',
  document_number: 'V-101',
  birth_date: null,
  nationality: 'Venezolana',
  gender: 'M',
  phone: null,
  email: null,
  emergency_contact_name: null,
  emergency_contact_phone: null,
  blood_type: null,
  jersey_number: 8,
  registration_date: '2026-01-01',
  registration_number: 'LF-2026-00001',
  qr_token: 'qr-1',
  photo_url: null,
  id_document_path: null,
  minor_authorization_path: null,
  sport_status: 'suspended',
  user_id: null,
  custom_fields: {},
  created_at: '2026-01-01T00:00:00Z',
};

describe('Módulo 8 — Generadores de Reportes PDF / Excel', () => {
  it('calcula estado de cuenta por equipo consolidando multas y reparto 50% de traspasos', () => {
    const fines: DisciplinaryFine[] = [
      {
        id: 'f-1',
        league_id: 'l-1',
        tournament_id: null,
        match_id: null,
        match_event_id: null,
        player_id: 'p-1',
        team_id: 'team-a',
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
      },
      {
        id: 'f-2',
        league_id: 'l-1',
        tournament_id: null,
        match_id: null,
        match_event_id: null,
        player_id: 'p-1',
        team_id: 'team-a',
        source_type: 'red_card',
        amount: 2,
        currency: 'USD',
        status: 'paid',
        notes: null,
        issued_at: '2026-01-01T00:00:00Z',
        paid_at: '2026-01-02T00:00:00Z',
        payment_method: 'Pago Móvil',
        payment_reference: 'PM-1',
        receipt_path: null,
        confirmed_by: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const transfers: PlayerTransfer[] = [
      {
        id: 'tr-1',
        league_id: 'l-1',
        tournament_id: null,
        player_id: 'p-1',
        transfer_type: 'club_transfer',
        origin_team_id: 'team-a',
        destination_team_id: 'team-b',
        origin_category_id: 'c-1',
        destination_category_id: 'c-1',
        destination_division_id: null,
        status: 'approved',
        solvency_verified: true,
        solvency_notes: null,
        fee_amount: 10,
        league_fee_share: 5,
        origin_club_fee_share: 5,
        payment_status: 'paid',
        payment_reference: 'PM-2',
        requested_by: null,
        requested_at: null,
        reviewed_by: null,
        reviewed_at: null,
        decision_reason: null,
        notes: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const summaries = buildTeamAccountSummaries({ teams: [teamA], fines, transfers });
    expect(summaries).toHaveLength(1);
    expect(summaries[0].pendingFinesAmount).toBe(1);
    expect(summaries[0].paidFinesAmount).toBe(2);
    expect(summaries[0].originClubShareEarned).toBe(5);
  });

  it('marca como BLOQUEADO en reporte de habilitados por jornada a quien tenga sanción o multa', () => {
    const suspensions: PlayerSuspension[] = [
      {
        id: 's-1',
        league_id: 'l-1',
        tournament_id: null,
        stage_id: null,
        match_id: null,
        match_event_id: null,
        player_id: 'p-1',
        team_id: 'team-a',
        reason_type: 'second_yellow',
        reason_detail: 'Doble amarilla',
        measure_unit: 'matches',
        matches_total: 1,
        matches_served: 0,
        end_date: null,
        is_pedagogical: false,
        status: 'active',
        served_match_ids: [],
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const rows = buildMatchdayEligibilityRows({
      players: [player1],
      teams: [teamA],
      suspensions,
      fines: [],
    });

    expect(rows[0].statusLabel).toBe('BLOQUEADO');
    expect(rows[0].reason).toContain('Doble amarilla');
  });
});
