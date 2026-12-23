import { describe, it, expect } from 'vitest';
import {
  buildPlayerCsvTemplateContent,
  calculateAgeYears,
  parsePlayerSportStatus,
  validateAndMapPlayerRows,
} from './playerImport';
import { parseCsvText } from './teamImport';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Player,
  SportsModality,
  Team,
} from '../types/database';

const leagueId = 'league-1';
const modality: SportsModality = {
  id: 'mod-1',
  league_id: leagueId,
  code: 'football_11',
  name: 'Fútbol de Campo',
  description: null,
  is_active: true,
};
const category: Category = {
  id: 'cat-1',
  league_id: leagueId,
  modality_id: modality.id,
  name: 'Libre',
  slug: 'libre',
  birth_year_min: null,
  birth_year_max: 2010,
  female_extra_years: 2,
  players_on_field: 11,
  min_players_to_start: 7,
  match_periods: 2,
  period_duration_minutes: 35,
  ball_size: '5',
  substitutions_limit: 8,
  allows_reentry: false,
  has_offside: true,
  allows_goalkeeper_passback: false,
  disciplinary_mode: 'standard',
  sort_order: 1,
  is_active: true,
};
const division: Division = {
  id: 'div-1',
  league_id: leagueId,
  category_id: category.id,
  name: 'Primera',
  slug: 'primera',
  period_duration_override_minutes: 40,
  promotion_slots: 0,
  relegation_slots: 2,
  sort_order: 1,
  is_active: true,
};
const team: Team = {
  id: 'team-1',
  league_id: leagueId,
  season_id: 'season-1',
  modality_id: modality.id,
  category_id: category.id,
  division_id: division.id,
  name: 'Deportivo Cabimas',
  slug: 'deportivo-cabimas',
  crest_url: null,
  coach_name: null,
  primary_color: null,
  secondary_color: null,
  registration_status: 'active',
  delegate_name: null,
  delegate_phone: null,
  delegate_email: null,
  custom_fields: {},
  created_at: '2026-01-01',
};

const columns: ImportColumnTemplate[] = [
  {
    id: 'p1',
    league_id: leagueId,
    entity_type: 'players',
    column_key: 'nombres',
    header_label: 'Nombres',
    target_field: 'first_name',
    is_required: true,
    is_active: true,
    is_system_protected: true,
    sort_order: 1,
  },
  {
    id: 'p2',
    league_id: leagueId,
    entity_type: 'players',
    column_key: 'apellidos',
    header_label: 'Apellidos',
    target_field: 'last_name',
    is_required: true,
    is_active: true,
    is_system_protected: true,
    sort_order: 2,
  },
  {
    id: 'p3',
    league_id: leagueId,
    entity_type: 'players',
    column_key: 'documento_identidad',
    header_label: 'Documento',
    target_field: 'document_number',
    is_required: true,
    is_active: true,
    is_system_protected: true,
    sort_order: 3,
  },
  {
    id: 'p4',
    league_id: leagueId,
    entity_type: 'players',
    column_key: 'equipo',
    header_label: 'Equipo',
    target_field: 'team',
    is_required: false,
    is_active: true,
    is_system_protected: false,
    sort_order: 4,
  },
  {
    id: 'p5',
    league_id: leagueId,
    entity_type: 'players',
    column_key: 'posicion',
    header_label: 'Posición',
    target_field: 'custom:posicion',
    is_required: false,
    is_active: true,
    is_system_protected: false,
    sort_order: 5,
  },
];

describe('playerImport personalización, sin equipo y duplicados', () => {
  it('calcula edad y mapea estado deportivo', () => {
    expect(calculateAgeYears('2000-01-01')).toBeGreaterThanOrEqual(25);
    expect(parsePlayerSportStatus('Habilitado')).toBe('enabled');
    expect(parsePlayerSportStatus('Suspendido')).toBe('suspended');
    expect(parsePlayerSportStatus('Inactivo')).toBe('inactive');
  });

  it('genera plantilla CSV con columnas personalizadas', () => {
    const csv = buildPlayerCsvTemplateContent(columns);
    expect(csv).toContain('Nombres,Apellidos,Documento,Equipo,Posición');
  });

  it('permite jugadores sin equipo, guarda campos personalizados y rechaza documentos duplicados', () => {
    const existing: Player = {
      id: 'pl-existing',
      league_id: leagueId,
      modality_id: modality.id,
      category_id: category.id,
      division_id: division.id,
      current_team_id: team.id,
      first_name: 'Pedro',
      last_name: 'Díaz',
      document_type: 'CI',
      document_number: 'V-11111111',
      birth_date: '1998-02-02',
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
      qr_token: '00000000-0000-0000-0000-000000000001',
      photo_url: null,
      id_document_path: null,
      minor_authorization_path: null,
      sport_status: 'enabled',
      user_id: null,
      custom_fields: {},
      created_at: '2026-01-01',
    };

    const csvText = [
      'Nombres,Apellidos,Documento,Equipo,Posición',
      'Luis,Suárez,V-22222222,,Delantero',
      'Carlos,Mendoza,V-33333333,Deportivo Cabimas,Portero',
      'Otro,Jugador,V-11111111,Deportivo Cabimas,Defensa',
      'Repetido,Archivo,V-22222222,,Medio',
    ].join('\n');

    const result = validateAndMapPlayerRows(parseCsvText(csvText), {
      leagueId,
      columns,
      modalities: [modality],
      categories: [category],
      divisions: [division],
      teams: [team],
      existingPlayers: [existing],
      fallbackModalityId: modality.id,
      fallbackCategoryId: category.id,
    });

    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0].current_team_id).toBeNull();
    expect(result.validRows[0].custom_fields).toEqual({ posicion: 'Delantero' });
    expect(result.validRows[1].current_team_id).toBe(team.id);
    expect(result.errors).toHaveLength(2);
  });
});
