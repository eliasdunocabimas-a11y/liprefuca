import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import type { Season, SportsModality } from '../types/database';

export interface ParsedSeasonImportRow {
  rowNumber: number;
  name: string;
  startDate: string | null;
  endDate: string | null;
  status: Season['status'];
  errors: string[];
}

export interface ParsedCategoryImportRow {
  rowNumber: number;
  modalityName: string;
  modalityId: string | null;
  name: string;
  birthYearMin: number | null;
  birthYearMax: number | null;
  playersOnField: number | null;
  matchPeriods: number;
  periodDurationMinutes: number | null;
  disciplinaryMode: 'pedagogical' | 'standard';
  divisionsList: string[];
  errors: string[];
}

export interface StructureImportPreview {
  seasons: ParsedSeasonImportRow[];
  categories: ParsedCategoryImportRow[];
  totalErrors: number;
}

function parseSeasonStatus(raw: string): Season['status'] {
  const norm = normalizeLookupKey(raw);
  if (norm === 'borrador' || norm === 'draft') return 'draft';
  if (norm === 'finalizada' || norm === 'finished') return 'finished';
  if (norm === 'archivada' || norm === 'archived') return 'archived';
  return 'active';
}

function parseDisciplinaryMode(raw: string): 'pedagogical' | 'standard' {
  const norm = normalizeLookupKey(raw);
  if (norm.includes('pedagog')) return 'pedagogical';
  return 'standard';
}

export function parseStructureMatrices(
  sheets: Array<{ name: string; rows: string[][] }>,
  modalities: SportsModality[]
): StructureImportPreview {
  const seasons: ParsedSeasonImportRow[] = [];
  const categories: ParsedCategoryImportRow[] = [];

  for (const sheet of sheets) {
    if (sheet.rows.length < 2) continue;
    const headerMap = buildHeaderIndexMap(sheet.rows[0]);
    const isSeasonSheet =
      normalizeLookupKey(sheet.name).includes('temporad') ||
      (headerMap.has('estado') && !headerMap.has('modalidad') && !headerMap.has('categoria'));

    if (isSeasonSheet) {
      sheet.rows.slice(1).forEach((row, idx) => {
        if (row.every((c) => !c)) return;
        const name = pickRowCell(row, headerMap, ['nombre', 'temporada']);
        const startDate = pickRowCell(row, headerMap, ['fecha inicio', 'inicio']) || null;
        const endDate = pickRowCell(row, headerMap, ['fecha fin', 'fin']) || null;
        const status = parseSeasonStatus(pickRowCell(row, headerMap, ['estado']));
        const errors: string[] = [];
        if (!name) errors.push('Falta el nombre de la temporada.');
        seasons.push({
          rowNumber: idx + 2,
          name,
          startDate,
          endDate,
          status,
          errors,
        });
      });
      continue;
    }

    sheet.rows.slice(1).forEach((row, idx) => {
      if (row.every((c) => !c)) return;
      const modalityName = pickRowCell(row, headerMap, ['modalidad', 'modalidad deportiva']);
      const name = pickRowCell(row, headerMap, ['categoria', 'nombre']);
      const minRaw = pickRowCell(row, headerMap, ['ano nac. min', 'año nac. min', 'ano min']);
      const maxRaw = pickRowCell(row, headerMap, ['ano nac. max', 'año nac. max', 'ano max']);
      const playersRaw = pickRowCell(row, headerMap, ['jugadores en cancha', 'jugadores']);
      const periodsRaw = pickRowCell(row, headerMap, ['tiempos']);
      const durationRaw = pickRowCell(row, headerMap, ['minutos por tiempo', 'minutos']);
      const modeRaw = pickRowCell(row, headerMap, ['modo disciplinario', 'disciplina']);
      const divisionsRaw = pickRowCell(row, headerMap, ['divisiones']);

      const mod = modalities.find(
        (m) =>
          normalizeLookupKey(m.name) === normalizeLookupKey(modalityName) ||
          normalizeLookupKey(m.code) === normalizeLookupKey(modalityName)
      );

      const errors: string[] = [];
      if (!name) errors.push('Falta el nombre de la categoría.');
      if (!mod) errors.push(`Modalidad no encontrada: "${modalityName || 'vacía'}".`);

      const divisionsList = divisionsRaw
        ? divisionsRaw
            .split(/[,;|]/)
            .map((d) => d.trim())
            .filter(Boolean)
        : ['Única'];

      categories.push({
        rowNumber: idx + 2,
        modalityName,
        modalityId: mod?.id ?? null,
        name,
        birthYearMin: minRaw ? Number(minRaw) || null : null,
        birthYearMax: maxRaw ? Number(maxRaw) || null : null,
        playersOnField: playersRaw ? Number(playersRaw) || null : null,
        matchPeriods: periodsRaw ? Number(periodsRaw) || 2 : 2,
        periodDurationMinutes: durationRaw ? Number(durationRaw) || null : null,
        disciplinaryMode: parseDisciplinaryMode(modeRaw),
        divisionsList,
        errors,
      });
    });
  }

  const totalErrors =
    seasons.reduce((acc, s) => acc + (s.errors.length > 0 ? 1 : 0), 0) +
    categories.reduce((acc, c) => acc + (c.errors.length > 0 ? 1 : 0), 0);

  return { seasons, categories, totalErrors };
}

export async function parseStructureImportFile(
  file: File,
  modalities: SportsModality[]
): Promise<StructureImportPreview> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseStructureMatrices(sheets, modalities);
}

export async function downloadStructureTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Categorias',
        headers: [
          'Modalidad',
          'Categoría',
          'Año nac. min',
          'Año nac. max',
          'Jugadores en cancha',
          'Tiempos',
          'Minutos por tiempo',
          'Modo disciplinario',
          'Divisiones',
        ],
        sampleRows: [
          ['Fútbol de Campo', 'Sub 12', 2013, 2014, 9, 2, 25, 'standard', 'Única'],
          ['Fútbol de Campo', 'Libre', 1990, 2007, 11, 2, 35, 'standard', 'Primera, Segunda'],
        ],
      },
      {
        sheet: 'Temporadas',
        headers: ['Nombre', 'Fecha inicio', 'Fecha fin', 'Estado'],
        sampleRows: [['Temporada 2026', '2026-02-01', '2026-11-30', 'Activa']],
      },
    ],
    'plantilla_estructura_liprefuca.xlsx'
  );
}
