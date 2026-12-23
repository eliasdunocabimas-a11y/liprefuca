import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  parseYesNo,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import type {
  LeagueMemberRecord,
  Match,
  MatchEventType,
  Matchday,
  Player,
  Team,
  Tournament,
} from '../types/database';

export interface ParsedMatchReportRow {
  rowNumber: number;
  tournamentName: string;
  matchdayName: string;
  homeTeamName: string;
  awayTeamName: string;
  matchId: string | null;
  tournamentId: string | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number;
  awayScore: number;
  isForfeit: boolean;
  forfeitWinnerTeamId: string | null;
  technicalBlowoutSealed: boolean;
  homeCoachName: string | null;
  awayCoachName: string | null;
  assistantReferees: string | null;
  mvpPlayerId: string | null;
  incidents: string | null;
  refereeUserId: string | null;
  errors: string[];
}

export interface ParsedMatchEventRow {
  rowNumber: number;
  matchKey: string;
  matchId: string | null;
  teamId: string | null;
  playerId: string | null;
  playerLabel: string;
  eventType: MatchEventType;
  minute: number | null;
  countsForMatchScore: boolean;
  errors: string[];
}

export interface MatchReportImportPreview {
  reports: ParsedMatchReportRow[];
  events: ParsedMatchEventRow[];
  totalErrors: number;
}

function parseEventType(raw: string): MatchEventType | null {
  const norm = normalizeLookupKey(raw);
  if (norm === 'gol' || norm === 'goal') return 'goal';
  if (norm === 'autogol' || norm === 'own_goal' || norm === 'gol en contra') return 'own_goal';
  if (norm === 'amarilla' || norm === 'tarjeta amarilla' || norm === 'yellow_card') {
    return 'yellow_card';
  }
  if (norm === 'doble amarilla' || norm === 'second_yellow' || norm === '2da amarilla') {
    return 'second_yellow';
  }
  if (norm === 'roja' || norm === 'tarjeta roja' || norm === 'roja directa' || norm === 'red_card') {
    return 'red_card';
  }
  if (norm === 'arquero' || norm === 'portero' || norm === 'goalkeeper_appearance') {
    return 'goalkeeper_appearance';
  }
  return null;
}

function buildMatchKey(tournamentId: string, homeTeamId: string, awayTeamId: string): string {
  return `${tournamentId}::${homeTeamId}::${awayTeamId}`;
}

export function parseMatchReportsMatrices(
  sheets: Array<{ name: string; rows: string[][] }>,
  context: {
    tournaments: Tournament[];
    matchdays: Matchday[];
    teams: Team[];
    matches: Match[];
    players: Player[];
    members: LeagueMemberRecord[];
  }
): MatchReportImportPreview {
  const { tournaments, matchdays, teams, matches, players, members } = context;

  const reportSheet =
    sheets.find((s) => normalizeLookupKey(s.name).includes('partid')) ?? sheets[0];
  const eventSheet = sheets.find((s) => normalizeLookupKey(s.name).includes('event'));

  const reports: ParsedMatchReportRow[] = [];
  const events: ParsedMatchEventRow[] = [];
  const matchedKeysToMatchId = new Map<string, string>();

  if (reportSheet && reportSheet.rows.length >= 2) {
    const headerMap = buildHeaderIndexMap(reportSheet.rows[0]);
    reportSheet.rows.slice(1).forEach((row, idx) => {
      if (row.every((c) => !c)) return;

      const tournamentName = pickRowCell(row, headerMap, ['torneo']);
      const matchdayName = pickRowCell(row, headerMap, ['jornada']);
      const homeTeamName = pickRowCell(row, headerMap, ['equipo local', 'local']);
      const awayTeamName = pickRowCell(row, headerMap, ['equipo visitante', 'visitante']);
      const homeScoreRaw = pickRowCell(row, headerMap, ['goles local', 'marcador local']);
      const awayScoreRaw = pickRowCell(row, headerMap, ['goles visitante', 'marcador visitante']);
      const isForfeit = parseYesNo(pickRowCell(row, headerMap, ['forfait (si/no)', 'forfait']));
      const forfeitWinnerName = pickRowCell(row, headerMap, ['ganador forfait']);
      const blowoutSealed = parseYesNo(
        pickRowCell(row, headerMap, ['goleada tecnica 9+ (si/no)', 'goleada tecnica'])
      );
      const homeCoachName = pickRowCell(row, headerMap, ['dt local', 'tecnico local']) || null;
      const awayCoachName = pickRowCell(row, headerMap, ['dt visitante', 'tecnico visitante']) || null;
      const assistantReferees = pickRowCell(row, headerMap, ['asistentes', 'terna']) || null;
      const mvpDoc = pickRowCell(row, headerMap, ['mvp (cedula)', 'mvp', 'mejor jugador']);
      const incidents =
        pickRowCell(row, headerMap, ['observaciones', 'incidencias', 'observaciones / incidencias']) ||
        null;
      const refereeEmail = pickRowCell(row, headerMap, ['arbitro (correo)', 'arbitro']) || null;

      const tour =
        tournaments.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(tournamentName)) ??
        (tournaments.length === 1 && !tournamentName ? tournaments[0] : undefined);
      const home = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(homeTeamName));
      const away = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(awayTeamName));

      const matched = matches.find((m) => {
        if (tour && m.tournament_id !== tour.id) return false;
        if (!home || !away) return false;
        if (m.home_team_id !== home.id || m.away_team_id !== away.id) return false;
        if (matchdayName) {
          const md = matchdays.find((d) => d.id === m.matchday_id);
          return md ? normalizeLookupKey(md.name) === normalizeLookupKey(matchdayName) : false;
        }
        return true;
      });

      const refereeMember = refereeEmail
        ? members.find(
            (m) =>
              normalizeLookupKey(m.user_profiles?.email ?? '') === normalizeLookupKey(refereeEmail)
          )
        : undefined;

      const mvpPlayer = mvpDoc
        ? players.find(
            (p) => normalizeLookupKey(p.document_number) === normalizeLookupKey(mvpDoc)
          )
        : undefined;

      let forfeitWinnerTeamId: string | null = null;
      if (isForfeit && forfeitWinnerName && home && away) {
        if (normalizeLookupKey(forfeitWinnerName) === normalizeLookupKey(home.name)) {
          forfeitWinnerTeamId = home.id;
        } else if (normalizeLookupKey(forfeitWinnerName) === normalizeLookupKey(away.name)) {
          forfeitWinnerTeamId = away.id;
        }
      }

      const errors: string[] = [];
      if (!tour) errors.push(`Torneo no encontrado: "${tournamentName || 'vacío'}".`);
      if (!home) errors.push(`Equipo local no encontrado: "${homeTeamName || 'vacío'}".`);
      if (!away) errors.push(`Equipo visitante no encontrado: "${awayTeamName || 'vacío'}".`);
      if (tour && home && away && !matched) {
        errors.push(`No existe partido programado para ${home.name} vs ${away.name} en ${tour.name}.`);
      }
      if (isForfeit && !forfeitWinnerTeamId) {
        errors.push('En caso de forfait debes indicar exactamente qué equipo ganó.');
      }
      if (refereeEmail && !refereeMember) {
        errors.push(`Árbitro no encontrado: "${refereeEmail}".`);
      }
      if (mvpDoc && !mvpPlayer) {
        errors.push(`Jugador MVP (cédula "${mvpDoc}") no encontrado.`);
      }

      const homeScore =
        isForfeit && forfeitWinnerTeamId && home
          ? forfeitWinnerTeamId === home.id
            ? 2
            : 0
          : Number(homeScoreRaw) || 0;
      const awayScore =
        isForfeit && forfeitWinnerTeamId && away
          ? forfeitWinnerTeamId === away.id
            ? 2
            : 0
          : Number(awayScoreRaw) || 0;

      if (matched && tour && home && away) {
        matchedKeysToMatchId.set(buildMatchKey(tour.id, home.id, away.id), matched.id);
      }

      reports.push({
        rowNumber: idx + 2,
        tournamentName,
        matchdayName,
        homeTeamName,
        awayTeamName,
        matchId: matched?.id ?? null,
        tournamentId: tour?.id ?? null,
        homeTeamId: home?.id ?? null,
        awayTeamId: away?.id ?? null,
        homeScore,
        awayScore,
        isForfeit,
        forfeitWinnerTeamId,
        technicalBlowoutSealed: blowoutSealed,
        homeCoachName,
        awayCoachName,
        assistantReferees,
        mvpPlayerId: mvpPlayer?.id ?? null,
        incidents,
        refereeUserId: refereeMember?.user_id ?? matched?.referee_user_id ?? null,
        errors,
      });
    });
  }

  if (eventSheet && eventSheet.rows.length >= 2) {
    const headerMap = buildHeaderIndexMap(eventSheet.rows[0]);
    eventSheet.rows.slice(1).forEach((row, idx) => {
      if (row.every((c) => !c)) return;

      const tournamentName = pickRowCell(row, headerMap, ['torneo']);
      const homeTeamName = pickRowCell(row, headerMap, ['equipo local', 'local']);
      const awayTeamName = pickRowCell(row, headerMap, ['equipo visitante', 'visitante']);
      const playerTeamName = pickRowCell(row, headerMap, ['equipo del jugador', 'equipo']);
      const playerKey = pickRowCell(row, headerMap, [
        'documento / cedula',
        'cedula',
        'documento',
        'jugador',
      ]);
      const typeRaw = pickRowCell(row, headerMap, ['tipo de evento', 'evento', 'tipo']);
      const minuteRaw = pickRowCell(row, headerMap, ['minuto']);
      const countsRaw = pickRowCell(row, headerMap, ['suma al marcador (si/no)', 'suma al marcador']);

      const tour =
        tournaments.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(tournamentName)) ??
        (tournaments.length === 1 && !tournamentName ? tournaments[0] : undefined);
      const home = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(homeTeamName));
      const away = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(awayTeamName));
      const playerTeam = teams.find(
        (t) => normalizeLookupKey(t.name) === normalizeLookupKey(playerTeamName)
      );

      const matchId =
        tour && home && away
          ? matchedKeysToMatchId.get(buildMatchKey(tour.id, home.id, away.id)) ??
            matches.find(
              (m) =>
                m.tournament_id === tour.id &&
                m.home_team_id === home.id &&
                m.away_team_id === away.id
            )?.id ??
            null
          : null;

      const player = players.find((p) => {
        const docMatch = normalizeLookupKey(p.document_number) === normalizeLookupKey(playerKey);
        const nameMatch =
          normalizeLookupKey(`${p.first_name} ${p.last_name}`) === normalizeLookupKey(playerKey);
        return docMatch || nameMatch;
      });

      const eventType = parseEventType(typeRaw);
      const errors: string[] = [];
      if (!matchId) errors.push(`Partido no identificado para evento (${homeTeamName} vs ${awayTeamName}).`);
      if (!playerTeam) errors.push(`Equipo del jugador no encontrado: "${playerTeamName || 'vacío'}".`);
      if (!player) errors.push(`Jugador no encontrado ("${playerKey || 'vacío'}").`);
      if (!eventType) errors.push(`Tipo de evento inválido: "${typeRaw}".`);

      events.push({
        rowNumber: idx + 2,
        matchKey: `${homeTeamName} vs ${awayTeamName}`,
        matchId,
        teamId: playerTeam?.id ?? null,
        playerId: player?.id ?? null,
        playerLabel: player ? `${player.first_name} ${player.last_name}` : playerKey,
        eventType: eventType ?? 'goal',
        minute: minuteRaw ? Number(minuteRaw) || null : null,
        countsForMatchScore: countsRaw ? parseYesNo(countsRaw) : true,
        errors,
      });
    });
  }

  const totalErrors =
    reports.filter((r) => r.errors.length > 0).length +
    events.filter((e) => e.errors.length > 0).length;

  return { reports, events, totalErrors };
}

export async function parseMatchReportsFile(
  file: File,
  context: {
    tournaments: Tournament[];
    matchdays: Matchday[];
    teams: Team[];
    matches: Match[];
    players: Player[];
    members: LeagueMemberRecord[];
  }
): Promise<MatchReportImportPreview> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseMatchReportsMatrices(sheets, context);
}

export async function downloadMatchReportsTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Partidos',
        headers: [
          'Torneo',
          'Jornada',
          'Equipo local',
          'Equipo visitante',
          'Goles local',
          'Goles visitante',
          'Forfait (Si/No)',
          'Ganador forfait',
          'Goleada tecnica 9+ (Si/No)',
          'DT local',
          'DT visitante',
          'Asistentes',
          'MVP (Cedula)',
          'Observaciones',
          'Arbitro (correo)',
        ],
        sampleRows: [
          [
            'Torneo Apertura Libre',
            'Jornada 1',
            'Equipo A',
            'Equipo B',
            2,
            1,
            'No',
            '',
            'No',
            'José Pérez',
            'Carlos Díaz',
            'Línea 1 / Línea 2',
            'V-20123456',
            'Partido sin incidentes mayores',
            'arbitro@liprefuca.com',
          ],
        ],
      },
      {
        sheet: 'Eventos',
        headers: [
          'Torneo',
          'Equipo local',
          'Equipo visitante',
          'Equipo del jugador',
          'Documento / Cedula',
          'Tipo de evento',
          'Minuto',
          'Suma al marcador (Si/No)',
        ],
        sampleRows: [
          [
            'Torneo Apertura Libre',
            'Equipo A',
            'Equipo B',
            'Equipo A',
            'V-20123456',
            'Gol',
            18,
            'Si',
          ],
          [
            'Torneo Apertura Libre',
            'Equipo A',
            'Equipo B',
            'Equipo B',
            'V-22654321',
            'Tarjeta amarilla',
            42,
            'Si',
          ],
        ],
      },
    ],
    'plantilla_actas_arbitrales.xlsx'
  );
}
