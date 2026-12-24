import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import { calculateTransferFeeSplit, validateTransferCandidate } from './transferRules';
import type {
  DisciplinaryFine,
  Match,
  Matchday,
  Player,
  PlayerSuspension,
  Team,
  Tournament,
  TransferSettings,
  TransferStatus,
  TransferType,
} from '../types/database';

export interface ParsedTransferImportRow {
  rowNumber: number;
  playerId: string | null;
  playerLabel: string;
  transferType: TransferType;
  originTeamId: string | null;
  destinationTeamId: string | null;
  originCategoryId: string | null;
  destinationCategoryId: string | null;
  destinationDivisionId: string | null;
  tournamentId: string | null;
  status: TransferStatus;
  solvencyVerified: boolean;
  solvencyNotes: string;
  feeAmount: number;
  leagueShare: number;
  originClubShare: number;
  paymentStatus: 'pending' | 'paid';
  paymentReference: string | null;
  notes: string | null;
  errors: string[];
}

export interface TransferImportPreview {
  rows: ParsedTransferImportRow[];
  validCount: number;
  errorCount: number;
}

function parseTransferType(raw: string): TransferType {
  const norm = normalizeLookupKey(raw);
  if (norm.includes('transit')) return 'same_club_transit';
  return 'club_transfer';
}

function parseTransferStatus(raw: string): TransferStatus {
  const norm = normalizeLookupKey(raw);
  if (norm === 'borrador' || norm === 'draft') return 'draft';
  if (norm === 'solicitado' || norm === 'requested') return 'requested';
  if (norm === 'pendiente' || norm === 'pendiente de aprobacion' || norm === 'pending_approval') {
    return 'pending_approval';
  }
  if (norm === 'aprobado' || norm === 'approved') return 'approved';
  if (norm === 'rechazado' || norm === 'rejected') return 'rejected';
  if (norm === 'anulado' || norm === 'cancelled') return 'cancelled';
  return 'pending_approval';
}

export function parseTransferMatrix(
  rows: string[][],
  context: {
    players: Player[];
    teams: Team[];
    tournaments: Tournament[];
    matchdays: Matchday[];
    matches: Match[];
    suspensions: PlayerSuspension[];
    fines: DisciplinaryFine[];
    settings: Omit<TransferSettings, 'league_id'>;
  }
): TransferImportPreview {
  if (rows.length < 2) return { rows: [], validCount: 0, errorCount: 0 };

  const headerMap = buildHeaderIndexMap(rows[0]);
  const parsed: ParsedTransferImportRow[] = [];

  rows.slice(1).forEach((row, idx) => {
    if (row.every((c) => !c)) return;

    const playerKey = pickRowCell(row, headerMap, ['cedula / documento', 'cedula', 'jugador']);
    const typeRaw = pickRowCell(row, headerMap, ['tipo', 'tipo traspaso']);
    const destTeamName = pickRowCell(row, headerMap, ['equipo destino', 'destino']);
    const tourName = pickRowCell(row, headerMap, ['torneo']);
    const statusRaw = pickRowCell(row, headerMap, ['estado']);
    const payRaw = pickRowCell(row, headerMap, ['pago']);
    const payRef = pickRowCell(row, headerMap, ['referencia pago', 'referencia']) || null;
    const notes = pickRowCell(row, headerMap, ['observaciones', 'notas']) || null;

    const player = context.players.find(
      (p) =>
        normalizeLookupKey(p.document_number) === normalizeLookupKey(playerKey) ||
        normalizeLookupKey(`${p.first_name} ${p.last_name}`) === normalizeLookupKey(playerKey)
    );
    const originTeam = player?.current_team_id
      ? context.teams.find((t) => t.id === player.current_team_id) ?? null
      : null;
    const destTeam =
      context.teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(destTeamName)) ??
      null;
    const tournament = tourName
      ? context.tournaments.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(tourName)) ??
        null
      : null;

    const transferType = parseTransferType(typeRaw);
    const status = parseTransferStatus(statusRaw);
    const payNorm = normalizeLookupKey(payRaw);
    const paymentStatus: 'pending' | 'paid' =
      payNorm === 'pagado' || payNorm === 'paid' ? 'paid' : 'pending';

    const errors: string[] = [];
    if (!player) errors.push(`Jugador no encontrado: "${playerKey || 'vacío'}".`);
    if (tourName && !tournament) errors.push(`Torneo no encontrado: "${tourName}".`);

    let solvencyVerified = false;
    let solvencyNotes = 'Sin verificar';
    if (player) {
      const check = validateTransferCandidate({
        playerId: player.id,
        transferType,
        originTeam,
        destinationTeam: destTeam,
        tournament,
        matchdays: context.matchdays,
        matches: context.matches,
        suspensions: context.suspensions,
        fines: context.fines,
        settings: context.settings,
      });
      solvencyVerified = check.solvencyVerified;
      solvencyNotes = check.solvencySummary;
      errors.push(...check.errors);
    }

    const split = calculateTransferFeeSplit(transferType, context.settings);

    parsed.push({
      rowNumber: idx + 2,
      playerId: player?.id ?? null,
      playerLabel: player ? `${player.first_name} ${player.last_name}` : playerKey,
      transferType,
      originTeamId: originTeam?.id ?? null,
      destinationTeamId: destTeam?.id ?? null,
      originCategoryId: player?.category_id ?? originTeam?.category_id ?? null,
      destinationCategoryId: destTeam?.category_id ?? null,
      destinationDivisionId: destTeam?.division_id ?? null,
      tournamentId: tournament?.id ?? null,
      status,
      solvencyVerified,
      solvencyNotes,
      feeAmount: split.feeAmount,
      leagueShare: split.leagueShare,
      originClubShare: split.originClubShare,
      paymentStatus,
      paymentReference: payRef,
      notes,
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

export async function parseTransferImportFile(
  file: File,
  context: {
    players: Player[];
    teams: Team[];
    tournaments: Tournament[];
    matchdays: Matchday[];
    matches: Match[];
    suspensions: PlayerSuspension[];
    fines: DisciplinaryFine[];
    settings: Omit<TransferSettings, 'league_id'>;
  }
): Promise<TransferImportPreview> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseTransferMatrix(sheets[0]?.rows ?? [], context);
}

export async function downloadTransferTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Traspasos',
        headers: [
          'Cedula / Documento',
          'Tipo',
          'Equipo destino',
          'Torneo',
          'Estado',
          'Pago',
          'Referencia pago',
          'Observaciones',
        ],
        sampleRows: [
          [
            'V-20123456',
            'Traspaso',
            'Equipo B',
            'Torneo Apertura Libre',
            'Pendiente de aprobacion',
            'Pagado',
            'PM-99123',
            'Traspaso antes de Jornada 1',
          ],
        ],
      },
    ],
    'plantilla_traspasos_liprefuca.xlsx'
  );
}
