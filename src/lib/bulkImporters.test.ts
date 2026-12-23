import { describe, it, expect } from 'vitest';
import { parseStructureMatrices } from './structureImport';
import { parseScheduleMatrix } from './scheduleImport';
import { parseMatchReportsMatrices } from './matchReportImport';
import type {
  LeagueMemberRecord,
  Match,
  Matchday,
  Player,
  SportsModality,
  Team,
  Tournament,
} from '../types/database';

const modalities: SportsModality[] = [
  {
    id: 'mod-1',
    league_id: 'l-1',
    code: 'futbol_campo',
    name: 'Fútbol de Campo',
    description: null,
    is_active: true,
  },
];

const teams: Team[] = [
  {
    id: 'team-a',
    league_id: 'l-1',
    name: 'Equipo A',
    slug: 'equipo-a',
    modality_id: 'mod-1',
    category_id: 'cat-1',
    division_id: null,
    season_id: 's-1',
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
  {
    id: 'team-b',
    league_id: 'l-1',
    name: 'Equipo B',
    slug: 'equipo-b',
    modality_id: 'mod-1',
    category_id: 'cat-1',
    division_id: null,
    season_id: 's-1',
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

const members: LeagueMemberRecord[] = [
  {
    id: 'mem-1',
    league_id: 'l-1',
    user_id: 'ref-1',
    role_id: 'role-ref',
    status: 'active',
    user_profiles: { id: 'ref-1', full_name: 'Árbitro Principal', email: 'arbitro@lipre.test' },
    roles: { id: 'role-ref', name: 'Árbitro', slug: 'arbitro' },
  },
];

describe('Importadores masivos de Estructura, Calendario y Actas', () => {
  it('valida hojas de Temporadas y Categorías en Estructura Deportiva', () => {
    const preview = parseStructureMatrices(
      [
        {
          name: 'Categorias',
          rows: [
            ['Modalidad', 'Categoría', 'Jugadores en cancha', 'Divisiones'],
            ['Fútbol de Campo', 'Sub 14', '11', 'Primera, Segunda'],
          ],
        },
        {
          name: 'Temporadas',
          rows: [
            ['Nombre', 'Estado'],
            ['Temporada 2026', 'Activa'],
          ],
        },
      ],
      modalities
    );

    expect(preview.totalErrors).toBe(0);
    expect(preview.categories[0].divisionsList).toEqual(['Primera', 'Segunda']);
    expect(preview.seasons[0].status).toBe('active');
  });

  it('parsea programación de calendario y asigna árbitro por correo', () => {
    const preview = parseScheduleMatrix(
      [
        [
          'Fase',
          'Jornada',
          'Número jornada',
          'Grupo',
          'Equipo local',
          'Equipo visitante',
          'Fecha y hora',
          'Cancha',
          'Árbitro (correo)',
        ],
        [
          'Fase de Grupos',
          'Jornada 1',
          '1',
          'Grupo A',
          'Equipo A',
          'Equipo B',
          '2026-04-10 16:00',
          'Estadio Cabimas',
          'arbitro@lipre.test',
        ],
      ],
      teams,
      members
    );

    expect(preview.errorCount).toBe(0);
    expect(preview.validCount).toBe(1);
    expect(preview.rows[0].refereeUserId).toBe('ref-1');
  });

  it('parsea actas de partidos con goles, tarjetas y observaciones', () => {
    const tournaments: Tournament[] = [
      {
        id: 't-1',
        league_id: 'l-1',
        season_id: 's-1',
        modality_id: 'mod-1',
        category_id: 'cat-1',
        division_id: null,
        name: 'Apertura Libre',
        slug: 'apertura-libre',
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
    ];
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
        home_team_id: 'team-a',
        away_team_id: 'team-b',
        leg_number: 1,
        scheduled_at: null,
        venue: null,
        referee_user_id: 'ref-1',
        status: 'scheduled',
        status_reason: null,
        home_score: null,
        away_score: null,
      },
    ];
    const players: Player[] = [
      {
        id: 'p-1',
        league_id: 'l-1',
        registration_number: 'LF-2026-00001',
        qr_token: 'qr-1',
        first_name: 'Carlos',
        last_name: 'Gómez',
        document_type: 'CI',
        document_number: 'V-111',
        birth_date: '2000-01-01',
        nationality: 'Venezolana',
        gender: 'M',
        phone: null,
        email: null,
        emergency_contact_name: null,
        emergency_contact_phone: null,
        blood_type: null,
        photo_url: null,
        id_document_path: null,
        minor_authorization_path: null,
        modality_id: 'mod-1',
        current_team_id: 'team-a',
        category_id: 'cat-1',
        division_id: null,
        jersey_number: 10,
        sport_status: 'enabled',
        user_id: null,
        custom_fields: {},
        registration_date: '2026-01-01',
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const preview = parseMatchReportsMatrices(
      [
        {
          name: 'Partidos',
          rows: [
            ['Torneo', 'Jornada', 'Equipo local', 'Equipo visitante', 'Goles local', 'Goles visitante', 'Observaciones'],
            ['Apertura Libre', 'Jornada 1', 'Equipo A', 'Equipo B', '1', '0', 'Juego limpio'],
          ],
        },
        {
          name: 'Eventos',
          rows: [
            ['Torneo', 'Equipo local', 'Equipo visitante', 'Equipo del jugador', 'Documento / Cedula', 'Tipo de evento', 'Minuto'],
            ['Apertura Libre', 'Equipo A', 'Equipo B', 'Equipo A', 'V-111', 'Gol', '23'],
            ['Apertura Libre', 'Equipo A', 'Equipo B', 'Equipo A', 'V-111', 'Tarjeta amarilla', '55'],
          ],
        },
      ],
      { tournaments, matchdays, teams, matches, players, members }
    );

    expect(preview.totalErrors).toBe(0);
    expect(preview.reports).toHaveLength(1);
    expect(preview.events).toHaveLength(2);
    expect(preview.events[0].eventType).toBe('goal');
    expect(preview.events[1].eventType).toBe('yellow_card');
  });
});
