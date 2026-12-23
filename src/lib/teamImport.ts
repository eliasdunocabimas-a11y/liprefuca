import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { slugify } from './audit';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Season,
  SportsModality,
  Team,
  TeamRegistrationStatus,
} from '../types/database';

export const REGISTRATION_STATUS_LABELS: Record<TeamRegistrationStatus, string> = {
  pending: 'Pendiente',
  active: 'Activo',
  suspended: 'Suspendido / Moroso',
  withdrawn: 'Retirado',
};

export const STANDARD_TEAM_FIELDS: Array<{ value: string; label: string }> = [
  { value: 'name', label: 'Nombre del equipo' },
  { value: 'modality', label: 'Modalidad deportiva' },
  { value: 'category', label: 'Categoría' },
  { value: 'division', label: 'División' },
  { value: 'season', label: 'Temporada' },
  { value: 'delegate_name', label: 'Nombre del delegado' },
  { value: 'delegate_phone', label: 'Teléfono del delegado' },
  { value: 'delegate_email', label: 'Correo del delegado' },
  { value: 'coach_name', label: 'Nombre del entrenador' },
  { value: 'registration_status', label: 'Estado de inscripción' },
  { value: 'primary_color', label: 'Color principal uniforme' },
  { value: 'secondary_color', label: 'Color secundario uniforme' },
];

export function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function parseRegistrationStatus(raw: string | undefined | null): TeamRegistrationStatus | null {
  if (!raw || !raw.trim()) return 'pending';
  const normalized = normalizeKey(raw);
  if (normalized === 'pendiente' || normalized === 'pending') return 'pending';
  if (normalized === 'activo' || normalized === 'habilitado' || normalized === 'active') return 'active';
  if (
    normalized === 'suspendido' ||
    normalized === 'moroso' ||
    normalized === 'suspendido / moroso' ||
    normalized === 'suspended'
  ) {
    return 'suspended';
  }
  if (normalized === 'retirado' || normalized === 'descalificado' || normalized === 'withdrawn') {
    return 'withdrawn';
  }
  return null;
}

export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  for (const line of lines) {
    const row: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        row.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

function sampleValueForField(targetField: string): string {
  switch (targetField) {
    case 'name':
      return 'Club Deportivo Cabimas';
    case 'modality':
      return 'Fútbol de Campo';
    case 'category':
      return 'Libre';
    case 'division':
      return 'Primera';
    case 'season':
      return 'Temporada 2025';
    case 'delegate_name':
      return 'Carlos Pérez';
    case 'delegate_phone':
      return '0414-0000000';
    case 'delegate_email':
      return 'delegado@club.com';
    case 'coach_name':
      return 'José Rodríguez';
    case 'registration_status':
      return 'Activo';
    case 'primary_color':
      return 'Rojo';
    case 'secondary_color':
      return 'Blanco';
    default:
      return '';
  }
}

export function buildCsvTemplateContent(columns: ImportColumnTemplate[]): string {
  const activeCols = [...columns]
    .filter((c) => c.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  const escapeCell = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const headerLine = activeCols.map((c) => escapeCell(c.header_label)).join(',');
  const sampleLine = activeCols.map((c) => escapeCell(sampleValueForField(c.target_field))).join(',');
  return `\uFEFF${headerLine}\r\n${sampleLine}\r\n`;
}

export async function downloadXlsxTemplate(
  columns: ImportColumnTemplate[],
  fileName = 'plantilla_equipos_liprefuca.xlsx'
): Promise<void> {
  const activeCols = [...columns]
    .filter((c) => c.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  const headerRow: Row = activeCols.map((c) => ({
    type: String,
    value: c.header_label,
    fontWeight: 'bold',
  }));
  const sampleRow: Row = activeCols.map((c) => ({
    type: String,
    value: sampleValueForField(c.target_field),
  }));

  await writeXlsxFile([headerRow, sampleRow], {
    sheet: 'Equipos',
  }).toFile(fileName);
}

export async function parseUploadedTeamFile(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvText(text);
  }
  const rawRows = await readSheet(file);
  return rawRows
    .map((row) =>
      row.map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim()))
    )
    .filter((row) => row.some((cell) => cell.length > 0));
}

export interface ValidatedTeamImportRow {
  rowNumber: number;
  name: string;
  slug: string;
  season_id: string;
  modality_id: string;
  category_id: string;
  division_id: string | null;
  delegate_name: string | null;
  delegate_phone: string | null;
  delegate_email: string | null;
  coach_name: string | null;
  registration_status: TeamRegistrationStatus;
  primary_color: string | null;
  secondary_color: string | null;
  custom_fields: Record<string, string>;
}

export interface TeamImportRowError {
  rowNumber: number;
  teamName: string;
  message: string;
}

export interface TeamImportValidationResult {
  validRows: ValidatedTeamImportRow[];
  errors: TeamImportRowError[];
  totalRows: number;
}

export interface TeamImportContext {
  leagueId: string;
  columns: ImportColumnTemplate[];
  seasons: Season[];
  modalities: SportsModality[];
  categories: Category[];
  divisions: Division[];
  existingTeams: Team[];
  fallbackSeasonId: string;
  fallbackModalityId: string;
  fallbackCategoryId: string;
}

export function validateAndMapTeamRows(
  matrix: string[][],
  ctx: TeamImportContext
): TeamImportValidationResult {
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, teamName: '—', message: 'El archivo debe contener encabezado y al menos una fila de datos.' }],
      totalRows: 0,
    };
  }

  const headers = matrix[0].map((h) => normalizeKey(h));
  const activeCols = ctx.columns.filter((c) => c.is_active);

  const colIndexByTarget = new Map<string, number>();
  const customCols: Array<{ col: ImportColumnTemplate; index: number }> = [];

  for (const col of activeCols) {
    const idx = headers.findIndex(
      (h) => h === normalizeKey(col.header_label) || h === normalizeKey(col.column_key)
    );
    if (idx >= 0) {
      if (col.target_field.startsWith('custom:')) {
        customCols.push({ col, index: idx });
      } else {
        colIndexByTarget.set(col.target_field, idx);
      }
    }
  }

  const missingHeaders = activeCols
    .filter((c) => c.is_required)
    .filter((c) => !headers.some((h) => h === normalizeKey(c.header_label) || h === normalizeKey(c.column_key)))
    .map((c) => c.header_label);

  if (missingHeaders.length > 0) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          teamName: 'Encabezado',
          message: `Faltan columnas obligatorias en el archivo: ${missingHeaders.join(', ')}`,
        },
      ],
      totalRows: matrix.length - 1,
    };
  }

  const existingKeys = new Set(
    ctx.existingTeams.map((t) => `${t.season_id}:${t.category_id}:${t.slug}`)
  );
  const seenInFile = new Set<string>();

  const validRows: ValidatedTeamImportRow[] = [];
  const errors: TeamImportRowError[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    const rowNumber = i + 1;
    const readField = (target: string): string => {
      const idx = colIndexByTarget.get(target);
      return idx !== undefined ? (row[idx] ?? '').trim() : '';
    };

    const rowErrors: string[] = [];

    for (const col of activeCols) {
      if (!col.is_required) continue;
      const idx = headers.findIndex(
        (h) => h === normalizeKey(col.header_label) || h === normalizeKey(col.column_key)
      );
      const val = idx >= 0 ? (row[idx] ?? '').trim() : '';
      if (!val) {
        rowErrors.push(`Campo obligatorio vacío: "${col.header_label}"`);
      }
    }

    const name = readField('name');
    const slug = slugify(name);

    const modText = readField('modality');
    const modality = modText
      ? ctx.modalities.find((m) => normalizeKey(m.name) === normalizeKey(modText) || normalizeKey(m.code) === normalizeKey(modText))
      : ctx.modalities.find((m) => m.id === ctx.fallbackModalityId);
    if (!modality) {
      rowErrors.push(`Modalidad no encontrada: "${modText}"`);
    }

    const catText = readField('category');
    const category = catText
      ? ctx.categories.find(
          (c) =>
            normalizeKey(c.name) === normalizeKey(catText) &&
            (!modality || c.modality_id === modality.id)
        )
      : ctx.categories.find((c) => c.id === ctx.fallbackCategoryId);
    if (!category) {
      rowErrors.push(`Categoría no encontrada: "${catText}"`);
    }

    const seasonText = readField('season');
    const season = seasonText
      ? ctx.seasons.find((s) => normalizeKey(s.name) === normalizeKey(seasonText))
      : ctx.seasons.find((s) => s.id === ctx.fallbackSeasonId);
    if (!season) {
      rowErrors.push(`Temporada no encontrada: "${seasonText}"`);
    }

    const divText = readField('division');
    let divisionId: string | null = null;
    if (category) {
      const catDivs = ctx.divisions.filter((d) => d.category_id === category.id);
      if (divText) {
        const matchDiv = catDivs.find((d) => normalizeKey(d.name) === normalizeKey(divText));
        if (!matchDiv) {
          rowErrors.push(`División "${divText}" no existe en "${category.name}"`);
        } else {
          divisionId = matchDiv.id;
        }
      } else if (catDivs.length > 0) {
        const unica = catDivs.find((d) => d.slug === 'unica');
        divisionId = (unica ?? catDivs[0]).id;
      }
    }

    const statusText = readField('registration_status');
    const parsedStatus = parseRegistrationStatus(statusText);
    if (!parsedStatus) {
      rowErrors.push(`Estado de inscripción inválido: "${statusText}"`);
    }

    if (season && category && slug) {
      const dedupeKey = `${season.id}:${category.id}:${slug}`;
      if (existingKeys.has(dedupeKey)) {
        rowErrors.push(`El equipo "${name}" ya está registrado en esta temporada y categoría`);
      } else if (seenInFile.has(dedupeKey)) {
        rowErrors.push(`Equipo duplicado dentro del archivo: "${name}"`);
      } else {
        seenInFile.add(dedupeKey);
      }
    }

    if (rowErrors.length > 0 || !season || !modality || !category || !parsedStatus || !name) {
      errors.push({
        rowNumber,
        teamName: name || '(sin nombre)',
        message: rowErrors.join('; '),
      });
      continue;
    }

    const customFields: Record<string, string> = {};
    for (const { col, index } of customCols) {
      const customKey = col.target_field.replace(/^custom:/, '');
      const val = (row[index] ?? '').trim();
      if (val) customFields[customKey] = val;
    }

    validRows.push({
      rowNumber,
      name,
      slug,
      season_id: season.id,
      modality_id: modality.id,
      category_id: category.id,
      division_id: divisionId,
      delegate_name: readField('delegate_name') || null,
      delegate_phone: readField('delegate_phone') || null,
      delegate_email: readField('delegate_email') || null,
      coach_name: readField('coach_name') || null,
      registration_status: parsedStatus,
      primary_color: readField('primary_color') || null,
      secondary_color: readField('secondary_color') || null,
      custom_fields: customFields,
    });
  }

  return {
    validRows,
    errors,
    totalRows: matrix.length - 1,
  };
}
