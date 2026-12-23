import { describe, it, expect } from 'vitest';
import {
  buildCsvTemplateContent,
  parseCsvText,
  parseRegistrationStatus,
  validateAndMapTeamRows,
} from './teamImport';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Season,
  SportsModality,
  Team,
} from '../types/database';

const leagueId = 'league-1';
const season: Season = {
  id: 'season-1',
  league_id: leagueId,
  name: 'Temporada 2025',
  slug: 'temporada-2025',
  start_date: '2025-01-01',
  end_date: null,
  status: 'active',
  is_current: true,
};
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

const customColumns: ImportColumnTemplate[] = [
  {
    id: 'c1',
    league_id: leagueId,
    entity_type: 'teams',
    column_key: 'nombre_equipo',
    header_label: 'Nombre Equipo',
    target_field: 'name',
    is_required: true,
    is_active: true,
    is_system_protected: true,
    sort_order: 1,
  },
  {
    id: 'c2',
    league_id: leagueId,
    entity_type: 'teams',
    column_key: 'modalidad',
    header_label: 'Modalidad',
    target_field: 'modality',
    is_required: true,
    is_active: true,
    is_system_protected: false,
    sort_order: 2,
  },
  {
    id: 'c3',
    league_id: leagueId,
    entity_type: 'teams',
    column_key: 'categoria',
    header_label: 'Categoría',
    target_field: 'category',
    is_required: true,
    is_active: true,
    is_system_protected: false,
    sort_order: 3,
  },
  {
    id: 'c4',
    league_id: leagueId,
    entity_type: 'teams',
    column_key: 'estado_inscripcion',
    header_label: 'Estado',
    target_field: 'registration_status',
    is_required: false,
    is_active: true,
    is_system_protected: false,
    sort_order: 4,
  },
  {
    id: 'c5',
    league_id: leagueId,
    entity_type: 'teams',
    column_key: 'sede_propia',
    header_label: 'Sede Propia',
    target_field: 'custom:sede_propia',
    is_required: false,
    is_active: true,
    is_system_protected: false,
    sort_order: 5,
  },
];

describe('teamImport personalización y validación', () => {
  it('mapea los 4 estados de inscripción en español e inglés', () => {
    expect(parseRegistrationStatus('Pendiente')).toBe('pending');
    expect(parseRegistrationStatus('Activo')).toBe('active');
    expect(parseRegistrationStatus('Suspendido / Moroso')).toBe('suspended');
    expect(parseRegistrationStatus('Retirado')).toBe('withdrawn');
    expect(parseRegistrationStatus('Inventado')).toBeNull();
  });

  it('genera plantilla CSV con columnas personalizadas activas', () => {
    const csv = buildCsvTemplateContent(customColumns);
    expect(csv).toContain('Nombre Equipo,Modalidad,Categoría,Estado,Sede Propia');
    expect(csv).toContain('Club Deportivo Cabimas');
  });

  it('valida filas válidas, campos personalizados y detecta duplicados', () => {
    const existingTeam: Team = {
      id: 't-existing',
      league_id: leagueId,
      season_id: season.id,
      modality_id: modality.id,
      category_id: category.id,
      division_id: division.id,
      name: 'Equipo Existente',
      slug: 'equipo-existente',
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

    const csvText = [
      'Nombre Equipo;Modalidad;Categoría;Estado;Sede Propia',
      'Atlético Zulia;Fútbol de Campo;Libre;Activo;Estadio Municipal',
      'Atlético Zulia;Fútbol de Campo;Libre;Activo;Estadio Municipal',
      'Equipo Existente;Fútbol de Campo;Libre;Pendiente;Cancha 2',
      'Club Nuevo;Fútbol de Campo;Libre;Invalido;Cancha 3',
    ].join('\n');

    const matrix = parseCsvText(csvText);
    const result = validateAndMapTeamRows(matrix, {
      leagueId,
      columns: customColumns,
      seasons: [season],
      modalities: [modality],
      categories: [category],
      divisions: [division],
      existingTeams: [existingTeam],
      fallbackSeasonId: season.id,
      fallbackModalityId: modality.id,
      fallbackCategoryId: category.id,
    });

    expect(result.totalRows).toBe(4);
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0].name).toBe('Atlético Zulia');
    expect(result.validRows[0].custom_fields).toEqual({ sede_propia: 'Estadio Municipal' });
    expect(result.errors).toHaveLength(3);
  });
});
