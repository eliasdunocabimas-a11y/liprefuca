import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { normalizeKey, parseCsvText } from './teamImport';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Player,
  PlayerDocumentType,
  PlayerSportStatus,
  SportsModality,
  Team,
} from '../types/database';

export const PLAYER_SPORT_STATUS_LABELS: Record<PlayerSportStatus, string> = {
  enabled: 'Habilitado',
  suspended: 'Suspendido',
  inactive: 'Inactivo',
};

export const STANDARD_PLAYER_FIELDS: Array<{ value: string; label: string }> = [
  { value: 'first_name', label: 'Nombres' },
  { value: 'last_name', label: 'Apellidos' },
  { value: 'document_type', label: 'Tipo de documento (CI/Pasaporte/Licencia)' },
  { value: 'document_number', label: 'Documento de identidad' },
  { value: 'birth_date', label: 'Fecha de nacimiento (AAAA-MM-DD)' },
  { value: 'nationality', label: 'Nacionalidad' },
  { value: 'gender', label: 'Género (M / F)' },
  { value: 'phone', label: 'Teléfono' },
  { value: 'email', label: 'Correo electrónico' },
  { value: 'emergency_contact_name', label: 'Nombre contacto de emergencia' },
  { value: 'emergency_contact_phone', label: 'Teléfono contacto de emergencia' },
  { value: 'blood_type', label: 'Tipo de sangre' },
  { value: 'team', label: 'Equipo actual (opcional)' },
  { value: 'modality', label: 'Modalidad' },
  { value: 'category', label: 'Categoría' },
  { value: 'division', label: 'División' },
  { value: 'jersey_number', label: 'Número de camiseta' },
  { value: 'sport_status', label: 'Estado deportivo' },
];

export function calculateAgeYears(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const parsed = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function parseDocumentType(raw: string | undefined | null): PlayerDocumentType {
  const norm = normalizeKey(raw ?? '');
  if (norm === 'pasaporte' || norm === 'passport') return 'Pasaporte';
  if (norm === 'licencia' || norm === 'license') return 'Licencia';
  return 'CI';
}

export function parsePlayerSportStatus(raw: string | undefined | null): PlayerSportStatus | null {
  if (!raw || !raw.trim()) return 'enabled';
  const norm = normalizeKey(raw);
  if (norm === 'habilitado' || norm === 'activo' || norm === 'enabled') return 'enabled';
  if (norm === 'suspendido' || norm === 'suspended') return 'suspended';
  if (norm === 'inactivo' || norm === 'inactive') return 'inactive';
  return null;
}

function normalizeBirthDate(raw: string | undefined | null): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function sampleValueForPlayerField(targetField: string): string {
  switch (targetField) {
    case 'first_name':
      return 'Juan Carlos';
    case 'last_name':
      return 'Pérez Gómez';
    case 'document_type':
      return 'CI';
    case 'document_number':
      return 'V-25123456';
    case 'birth_date':
      return '2004-05-14';
    case 'nationality':
      return 'Venezolana';
    case 'gender':
      return 'M';
    case 'phone':
      return '0414-0000000';
    case 'email':
      return 'jugador@correo.com';
    case 'emergency_contact_name':
      return 'María Gómez';
    case 'emergency_contact_phone':
      return '0414-1111111';
    case 'blood_type':
      return 'O+';
    case 'team':
      return '';
    case 'modality':
      return 'Fútbol de Campo';
    case 'category':
      return 'Libre';
    case 'division':
      return 'Primera';
    case 'jersey_number':
      return '10';
    case 'sport_status':
      return 'Habilitado';
    default:
      return '';
  }
}

export function buildPlayerCsvTemplateContent(columns: ImportColumnTemplate[]): string {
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
  const sampleLine = activeCols
    .map((c) => escapeCell(sampleValueForPlayerField(c.target_field)))
    .join(',');
  return `\uFEFF${headerLine}\r\n${sampleLine}\r\n`;
}

export async function downloadPlayerXlsxTemplate(
  columns: ImportColumnTemplate[],
  fileName = 'plantilla_jugadores_liprefuca.xlsx'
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
    value: sampleValueForPlayerField(c.target_field),
  }));

  await writeXlsxFile([headerRow, sampleRow], {
    sheet: 'Jugadores',
  }).toFile(fileName);
}

export async function parseUploadedPlayerFile(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || file.type === 'text/csv') {
    return parseCsvText(await file.text());
  }
  const rawRows = await readSheet(file);
  return rawRows
    .map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) return cell.toISOString().slice(0, 10);
        return String(cell).trim();
      })
    )
    .filter((row) => row.some((cell) => cell.length > 0));
}

export interface ValidatedPlayerImportRow {
  rowNumber: number;
  first_name: string;
  last_name: string;
  document_type: PlayerDocumentType;
  document_number: string;
  birth_date: string | null;
  nationality: string;
  gender: 'M' | 'F' | null;
  phone: string | null;
  email: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  blood_type: string | null;
  current_team_id: string | null;
  modality_id: string | null;
  category_id: string | null;
  division_id: string | null;
  jersey_number: number | null;
  sport_status: PlayerSportStatus;
  custom_fields: Record<string, string>;
}

export interface PlayerImportRowError {
  rowNumber: number;
  playerLabel: string;
  message: string;
}

export interface PlayerImportValidationResult {
  validRows: ValidatedPlayerImportRow[];
  errors: PlayerImportRowError[];
  totalRows: number;
}

export interface PlayerImportContext {
  leagueId: string;
  columns: ImportColumnTemplate[];
  modalities: SportsModality[];
  categories: Category[];
  divisions: Division[];
  teams: Team[];
  existingPlayers: Player[];
  fallbackModalityId: string;
  fallbackCategoryId: string;
}

export function validateAndMapPlayerRows(
  matrix: string[][],
  ctx: PlayerImportContext
): PlayerImportValidationResult {
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          playerLabel: '—',
          message: 'El archivo debe contener encabezado y al menos una fila de datos.',
        },
      ],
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
          playerLabel: 'Encabezado',
          message: `Faltan columnas obligatorias en el archivo: ${missingHeaders.join(', ')}`,
        },
      ],
      totalRows: matrix.length - 1,
    };
  }

  const existingDocs = new Set(ctx.existingPlayers.map((p) => p.document_number.trim().toLowerCase()));
  const seenDocsInFile = new Set<string>();

  const validRows: ValidatedPlayerImportRow[] = [];
  const errors: PlayerImportRowError[] = [];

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

    const firstName = readField('first_name');
    const lastName = readField('last_name');
    const documentNumber = readField('document_number');
    const docKey = documentNumber.trim().toLowerCase();

    if (docKey) {
      if (existingDocs.has(docKey)) {
        rowErrors.push(`Documento duplicado: "${documentNumber}" ya existe en la liga`);
      } else if (seenDocsInFile.has(docKey)) {
        rowErrors.push(`Documento duplicado dentro del archivo: "${documentNumber}"`);
      } else {
        seenDocsInFile.add(docKey);
      }
    }

    const rawBirthDate = readField('birth_date');
    const birthDate = normalizeBirthDate(rawBirthDate);
    if (rawBirthDate && !birthDate) {
      rowErrors.push(`Fecha de nacimiento inválida: "${rawBirthDate}"`);
    }

    const rawGender = normalizeKey(readField('gender'));
    let gender: 'M' | 'F' | null = null;
    if (rawGender === 'm' || rawGender === 'masculino') gender = 'M';
    else if (rawGender === 'f' || rawGender === 'femenino') gender = 'F';
    else if (rawGender) {
      rowErrors.push(`Género inválido "${rawGender}" (usa M o F)`);
    }

    const teamText = readField('team');
    let matchedTeam: Team | null = null;
    if (teamText) {
      matchedTeam =
        ctx.teams.find((t) => normalizeKey(t.name) === normalizeKey(teamText)) ?? null;
      if (!matchedTeam) {
        rowErrors.push(`Equipo no encontrado: "${teamText}"`);
      }
    }

    const modText = readField('modality');
    const modalityId = modText
      ? ctx.modalities.find(
          (m) => normalizeKey(m.name) === normalizeKey(modText) || normalizeKey(m.code) === normalizeKey(modText)
        )?.id ?? null
      : matchedTeam?.modality_id ?? (ctx.fallbackModalityId || null);

    if (modText && !modalityId) {
      rowErrors.push(`Modalidad no encontrada: "${modText}"`);
    }

    const catText = readField('category');
    const categoryId = catText
      ? ctx.categories.find(
          (c) =>
            normalizeKey(c.name) === normalizeKey(catText) &&
            (!modalityId || c.modality_id === modalityId)
        )?.id ?? null
      : matchedTeam?.category_id ?? (ctx.fallbackCategoryId || null);

    if (catText && !categoryId) {
      rowErrors.push(`Categoría no encontrada: "${catText}"`);
    }

    const divText = readField('division');
    let divisionId: string | null = matchedTeam?.division_id ?? null;
    if (divText && categoryId) {
      const catDivs = ctx.divisions.filter((d) => d.category_id === categoryId);
      const matchDiv = catDivs.find((d) => normalizeKey(d.name) === normalizeKey(divText));
      if (!matchDiv) {
        rowErrors.push(`División "${divText}" no existe en la categoría`);
      } else {
        divisionId = matchDiv.id;
      }
    }

    const rawJersey = readField('jersey_number');
    let jerseyNumber: number | null = null;
    if (rawJersey) {
      const parsed = Number(rawJersey);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 999) {
        rowErrors.push(`Dorsal inválido: "${rawJersey}"`);
      } else {
        jerseyNumber = parsed;
      }
    }

    const statusText = readField('sport_status');
    const sportStatus = parsePlayerSportStatus(statusText);
    if (!sportStatus) {
      rowErrors.push(`Estado deportivo inválido: "${statusText}"`);
    }

    if (rowErrors.length > 0 || !firstName || !lastName || !documentNumber || !sportStatus) {
      errors.push({
        rowNumber,
        playerLabel: `${firstName} ${lastName}`.trim() || documentNumber || '(sin nombre)',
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
      first_name: firstName,
      last_name: lastName,
      document_type: parseDocumentType(readField('document_type')),
      document_number: documentNumber,
      birth_date: birthDate,
      nationality: readField('nationality') || 'Venezolana',
      gender,
      phone: readField('phone') || null,
      email: readField('email') || null,
      emergency_contact_name: readField('emergency_contact_name') || null,
      emergency_contact_phone: readField('emergency_contact_phone') || null,
      blood_type: readField('blood_type') || null,
      current_team_id: matchedTeam?.id ?? null,
      modality_id: modalityId,
      category_id: categoryId,
      division_id: divisionId,
      jersey_number: jerseyNumber,
      sport_status: sportStatus,
      custom_fields: customFields,
    });
  }

  return {
    validRows,
    errors,
    totalRows: matrix.length - 1,
  };
}
