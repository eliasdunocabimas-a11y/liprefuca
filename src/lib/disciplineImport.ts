import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import type { FineSourceType, Player, SuspensionReasonType, Team, Tournament } from '../types/database';

export interface ParsedFineImportRow {
  rowNumber: number;
  playerId: string | null;
  playerLabel: string;
  teamId: string | null;
  tournamentId: string | null;
  sourceType: FineSourceType;
  amount: number;
  status: 'pending' | 'paid';
  paymentReference: string | null;
  notes: string | null;
  errors: string[];
}

export interface ParsedSuspensionImportRow {
  rowNumber: number;
  playerId: string | null;
  playerLabel: string;
  teamId: string | null;
  tournamentId: string | null;
  reasonType: SuspensionReasonType;
  reasonDetail: string;
  measureUnit: 'matches' | 'until_date';
  matchesTotal: number;
  endDate: string | null;
  errors: string[];
}

export interface DisciplineImportPreview {
  fines: ParsedFineImportRow[];
  suspensions: ParsedSuspensionImportRow[];
  totalErrors: number;
}

function parseFineSourceType(raw: string): FineSourceType {
  const norm = normalizeLookupKey(raw);
  if (norm.includes('doble') || norm.includes('second')) return 'second_yellow';
  if (norm.includes('roja') || norm.includes('red')) return 'red_card';
  if (norm.includes('amarilla') || norm.includes('yellow')) return 'yellow_card';
  if (norm.includes('comite') || norm.includes('committee')) return 'committee';
  return 'manual';
}

function parseSuspensionReason(raw: string): SuspensionReasonType {
  const norm = normalizeLookupKey(raw);
  if (norm.includes('doble')) return 'second_yellow';
  if (norm.includes('roja')) return 'red_card';
  if (norm.includes('acum')) return 'yellow_accumulation';
  if (norm.includes('comite')) return 'committee';
  return 'manual';
}

export function parseDisciplineMatrices(
  sheets: Array<{ name: string; rows: string[][] }>,
  context: { players: Player[]; teams: Team[]; tournaments: Tournament[] }
): DisciplineImportPreview {
  const { players, teams, tournaments } = context;
  const fines: ParsedFineImportRow[] = [];
  const suspensions: ParsedSuspensionImportRow[] = [];

  for (const sheet of sheets) {
    if (sheet.rows.length < 2) continue;
    const headerMap = buildHeaderIndexMap(sheet.rows[0]);
    const isFineSheet =
      normalizeLookupKey(sheet.name).includes('multa') ||
      headerMap.has('monto') ||
      headerMap.has('monto (usd)');

    if (isFineSheet) {
      sheet.rows.slice(1).forEach((row, idx) => {
        if (row.every((c) => !c)) return;
        const playerKey = pickRowCell(row, headerMap, ['cedula / documento', 'cedula', 'jugador']);
        const teamName = pickRowCell(row, headerMap, ['equipo']);
        const tourName = pickRowCell(row, headerMap, ['torneo']);
        const sourceRaw = pickRowCell(row, headerMap, ['concepto', 'tipo', 'motivo']);
        const amountRaw = pickRowCell(row, headerMap, ['monto (usd)', 'monto']);
        const statusRaw = pickRowCell(row, headerMap, ['estado']);
        const paymentRef = pickRowCell(row, headerMap, ['referencia / comprobante', 'referencia']) || null;
        const notes = pickRowCell(row, headerMap, ['observaciones', 'notas']) || null;

        const player = players.find(
          (p) =>
            normalizeLookupKey(p.document_number) === normalizeLookupKey(playerKey) ||
            normalizeLookupKey(`${p.first_name} ${p.last_name}`) === normalizeLookupKey(playerKey)
        );
        const team =
          teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(teamName)) ??
          teams.find((t) => t.id === player?.current_team_id);
        const tour = tourName
          ? tournaments.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(tourName))
          : undefined;

        const amount = Number(amountRaw);
        const statusNorm = normalizeLookupKey(statusRaw);
        const status: 'pending' | 'paid' =
          statusNorm === 'pagada' || statusNorm === 'pagado' || statusNorm === 'paid'
            ? 'paid'
            : 'pending';

        const errors: string[] = [];
        if (!player) errors.push(`Jugador no encontrado: "${playerKey || 'vacío'}".`);
        if (Number.isNaN(amount) || amount < 0) errors.push(`Monto inválido ("${amountRaw}").`);

        fines.push({
          rowNumber: idx + 2,
          playerId: player?.id ?? null,
          playerLabel: player ? `${player.first_name} ${player.last_name}` : playerKey,
          teamId: team?.id ?? null,
          tournamentId: tour?.id ?? null,
          sourceType: parseFineSourceType(sourceRaw),
          amount: Number.isNaN(amount) ? 0 : amount,
          status,
          paymentReference: paymentRef,
          notes,
          errors,
        });
      });
      continue;
    }

    sheet.rows.slice(1).forEach((row, idx) => {
      if (row.every((c) => !c)) return;
      const playerKey = pickRowCell(row, headerMap, ['cedula / documento', 'cedula', 'jugador']);
      const teamName = pickRowCell(row, headerMap, ['equipo']);
      const tourName = pickRowCell(row, headerMap, ['torneo']);
      const reasonRaw = pickRowCell(row, headerMap, ['tipo sancion', 'tipo']);
      const detail = pickRowCell(row, headerMap, ['motivo', 'detalle']) || 'Sanción registrada por lote';
      const matchesRaw = pickRowCell(row, headerMap, ['partidos', 'partidos suspension']);
      const endDate = pickRowCell(row, headerMap, ['hasta fecha', 'fecha fin']) || null;

      const player = players.find(
        (p) =>
          normalizeLookupKey(p.document_number) === normalizeLookupKey(playerKey) ||
          normalizeLookupKey(`${p.first_name} ${p.last_name}`) === normalizeLookupKey(playerKey)
      );
      const team =
        teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(teamName)) ??
        teams.find((t) => t.id === player?.current_team_id);
      const tour = tourName
        ? tournaments.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(tourName))
        : undefined;

      const measureUnit: 'matches' | 'until_date' = endDate ? 'until_date' : 'matches';
      const matchesTotal = measureUnit === 'matches' ? Math.max(1, Number(matchesRaw) || 1) : 0;

      const errors: string[] = [];
      if (!player) errors.push(`Jugador no encontrado: "${playerKey || 'vacío'}".`);

      suspensions.push({
        rowNumber: idx + 2,
        playerId: player?.id ?? null,
        playerLabel: player ? `${player.first_name} ${player.last_name}` : playerKey,
        teamId: team?.id ?? null,
        tournamentId: tour?.id ?? null,
        reasonType: parseSuspensionReason(reasonRaw),
        reasonDetail: detail,
        measureUnit,
        matchesTotal,
        endDate,
        errors,
      });
    });
  }

  const totalErrors =
    fines.filter((f) => f.errors.length > 0).length +
    suspensions.filter((s) => s.errors.length > 0).length;

  return { fines, suspensions, totalErrors };
}

export async function parseDisciplineImportFile(
  file: File,
  context: { players: Player[]; teams: Team[]; tournaments: Tournament[] }
): Promise<DisciplineImportPreview> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseDisciplineMatrices(sheets, context);
}

export async function downloadDisciplineTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Multas',
        headers: [
          'Cedula / Documento',
          'Equipo',
          'Torneo',
          'Concepto',
          'Monto (USD)',
          'Estado',
          'Referencia / Comprobante',
          'Observaciones',
        ],
        sampleRows: [
          [
            'V-20123456',
            'Equipo A',
            'Torneo Apertura Libre',
            'Comité Disciplinario',
            5,
            'Pendiente',
            '',
            'Resolución Comité Jornada 3',
          ],
        ],
      },
      {
        sheet: 'Suspensiones',
        headers: [
          'Cedula / Documento',
          'Equipo',
          'Torneo',
          'Tipo sancion',
          'Motivo',
          'Partidos',
          'Hasta fecha',
        ],
        sampleRows: [
          [
            'V-20123456',
            'Equipo A',
            'Torneo Apertura Libre',
            'Comité',
            'Conducta antideportiva - Comité Disciplinario',
            3,
            '',
          ],
        ],
      },
    ],
    'plantilla_disciplina_multas.xlsx'
  );
}
