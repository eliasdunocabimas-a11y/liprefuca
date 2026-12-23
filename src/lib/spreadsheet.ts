import readXlsxFile, { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';

export function normalizeCellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

export function normalizeLookupKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function parseCsvMatrix(rawText: string): string[][] {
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

export async function readSpreadsheetNamedSheets(
  file: File
): Promise<Array<{ name: string; rows: string[][] }>> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    return [{ name: 'CSV', rows: parseCsvMatrix(text) }];
  }

  try {
    const sheets = await readXlsxFile(file);
    return sheets.map((sheet) => ({
      name: sheet.sheet,
      rows: sheet.data.map((row) => row.map((cell) => normalizeCellText(cell))),
    }));
  } catch {
    const data = await readSheet(file);
    return [
      {
        name: 'Hoja1',
        rows: data.map((row) => row.map((cell) => normalizeCellText(cell))),
      },
    ];
  }
}

export function buildHeaderIndexMap(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    const key = normalizeLookupKey(h);
    if (key) map.set(key, idx);
  });
  return map;
}

export function pickRowCell(
  row: string[],
  headerMap: Map<string, number>,
  aliases: string[]
): string {
  for (const alias of aliases) {
    const idx = headerMap.get(normalizeLookupKey(alias));
    if (idx !== undefined) {
      return (row[idx] ?? '').trim();
    }
  }
  return '';
}

export async function downloadMultiSheetXlsx(
  sheets: Array<{ sheet: string; headers: string[]; sampleRows: Array<Array<string | number>> }>,
  fileName: string
): Promise<void> {
  const formatted = sheets.map((s) => {
    const headerRow: Row = s.headers.map((h) => ({ value: h, fontWeight: 'bold' as const }));
    const dataRows: Row[] = s.sampleRows.map((r) => r.map((v) => ({ value: v })));
    return {
      sheet: s.sheet,
      data: [headerRow, ...dataRows],
    };
  });

  await writeXlsxFile(formatted).toFile(fileName);
}

export function parseYesNo(raw: string): boolean {
  const norm = normalizeLookupKey(raw);
  return norm === 'si' || norm === 'yes' || norm === 'true' || norm === '1' || norm === 'x';
}
