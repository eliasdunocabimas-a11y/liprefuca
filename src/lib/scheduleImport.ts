import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import type { LeagueMemberRecord, MatchStatus, Team } from '../types/database';

export interface ParsedScheduleRow {
  rowNumber: number;
  stageName: string;
  matchdayName: string;
  matchdayNumber: number;
  groupName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  scheduledAtIso: string | null;
  venue: string | null;
  legNumber: 1 | 2;
  refereeEmail: string | null;
  refereeUserId: string | null;
  status: MatchStatus;
  errors: string[];
}

export interface ScheduleImportPreview {
  rows: ParsedScheduleRow[];
  validCount: number;
  errorCount: number;
}

function parseMatchStatus(raw: string): MatchStatus {
  const norm = normalizeLookupKey(raw);
  if (norm === 'aplazado' || norm === 'postponed') return 'postponed';
  if (norm === 'suspendido' || norm === 'suspended') return 'suspended';
  if (norm === 'finalizado' || norm === 'completado' || norm === 'completed') return 'completed';
  if (norm === 'forfait') return 'forfeit';
  if (norm === 'cancelado' || norm === 'cancelled') return 'cancelled';
  if (norm === 'en juego' || norm === 'in_progress') return 'in_progress';
  return 'scheduled';
}

function parseScheduledIso(raw: string): { iso: string | null; invalid: boolean } {
  if (!raw.trim()) return { iso: null, invalid: false };
  const normalized = raw.trim().replace(' ', 'T');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return { iso: null, invalid: true };
  }
  return { iso: parsed.toISOString(), invalid: false };
}

export function parseScheduleMatrix(
  rows: string[][],
  teams: Team[],
  members: LeagueMemberRecord[]
): ScheduleImportPreview {
  if (rows.length < 2) {
    return { rows: [], validCount: 0, errorCount: 0 };
  }

  const headerMap = buildHeaderIndexMap(rows[0]);
  const parsed: ParsedScheduleRow[] = [];

  rows.slice(1).forEach((row, idx) => {
    if (row.every((c) => !c)) return;

    const stageName = pickRowCell(row, headerMap, ['fase']) || 'Fase de Grupos';
    const matchdayName = pickRowCell(row, headerMap, ['jornada']);
    const matchdayNumberRaw = pickRowCell(row, headerMap, ['numero jornada', 'nro jornada']);
    const groupName = pickRowCell(row, headerMap, ['grupo']) || 'Único';
    const homeTeamName = pickRowCell(row, headerMap, ['equipo local', 'local']);
    const awayTeamName = pickRowCell(row, headerMap, ['equipo visitante', 'visitante']);
    const scheduledRaw = pickRowCell(row, headerMap, ['fecha y hora', 'fecha', 'programacion']);
    const venue = pickRowCell(row, headerMap, ['cancha', 'estadio']) || null;
    const legRaw = pickRowCell(row, headerMap, ['vuelta', 'ida/vuelta']);
    const refereeEmail = pickRowCell(row, headerMap, ['arbitro (correo)', 'arbitro', 'correo arbitro']) || null;
    const status = parseMatchStatus(pickRowCell(row, headerMap, ['estado']));

    const homeTeam = teams.find(
      (t) => normalizeLookupKey(t.name) === normalizeLookupKey(homeTeamName)
    );
    const awayTeam = teams.find(
      (t) => normalizeLookupKey(t.name) === normalizeLookupKey(awayTeamName)
    );

    const refereeMember = refereeEmail
      ? members.find(
          (m) =>
            normalizeLookupKey(m.user_profiles?.email ?? '') === normalizeLookupKey(refereeEmail)
        )
      : undefined;

    const matchdayNumber =
      Number(matchdayNumberRaw) ||
      Number(matchdayName.replace(/\D+/g, '')) ||
      1;
    const resolvedMatchdayName = matchdayName || `Jornada ${matchdayNumber}`;
    const legNumber: 1 | 2 = legRaw.trim() === '2' ? 2 : 1;
    const dateCheck = parseScheduledIso(scheduledRaw);

    const errors: string[] = [];
    if (!homeTeam) errors.push(`Equipo local no encontrado: "${homeTeamName || 'vacío'}".`);
    if (!awayTeam) errors.push(`Equipo visitante no encontrado: "${awayTeamName || 'vacío'}".`);
    if (homeTeam && awayTeam && homeTeam.id === awayTeam.id) {
      errors.push('Local y visitante no pueden ser el mismo equipo.');
    }
    if (dateCheck.invalid) {
      errors.push(`Fecha/hora inválida ("${scheduledRaw}"). Usa formato YYYY-MM-DD HH:mm.`);
    }
    if (refereeEmail && !refereeMember) {
      errors.push(`Árbitro no encontrado en miembros activos: "${refereeEmail}".`);
    }

    parsed.push({
      rowNumber: idx + 2,
      stageName,
      matchdayName: resolvedMatchdayName,
      matchdayNumber,
      groupName,
      homeTeamName,
      awayTeamName,
      homeTeamId: homeTeam?.id ?? null,
      awayTeamId: awayTeam?.id ?? null,
      scheduledAtIso: dateCheck.iso,
      venue,
      legNumber,
      refereeEmail,
      refereeUserId: refereeMember?.user_id ?? null,
      status,
      errors,
    });
  });

  const errorCount = parsed.filter((r) => r.errors.length > 0).length;
  return {
    rows: parsed,
    validCount: parsed.length - errorCount,
    errorCount,
  };
}

export async function parseScheduleImportFile(
  file: File,
  teams: Team[],
  members: LeagueMemberRecord[]
): Promise<ScheduleImportPreview> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseScheduleMatrix(sheets[0]?.rows ?? [], teams, members);
}

export async function downloadScheduleTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Calendario',
        headers: [
          'Fase',
          'Jornada',
          'Número jornada',
          'Grupo',
          'Equipo local',
          'Equipo visitante',
          'Fecha y hora',
          'Cancha',
          'Vuelta',
          'Árbitro (correo)',
          'Estado',
        ],
        sampleRows: [
          [
            'Fase de Grupos',
            'Jornada 1',
            1,
            'Grupo A',
            'Equipo A',
            'Equipo B',
            '2026-03-15 15:30',
            'Estadio Venoil',
            1,
            'arbitro@liprefuca.com',
            'Programado',
          ],
        ],
      },
    ],
    'plantilla_calendario_partidos.xlsx'
  );
}
