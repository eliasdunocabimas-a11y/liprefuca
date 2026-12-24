import {
  buildHeaderIndexMap,
  downloadMultiSheetXlsx,
  normalizeLookupKey,
  pickRowCell,
  readSpreadsheetNamedSheets,
} from './spreadsheet';
import type { AdCampaign, AdEvent, Match, Team } from '../types/database';

export function buildGraphicShareUrl(cardId: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?pieza=${cardId}`;
  }
  return `https://liprefuca.vercel.app/?pieza=${cardId}`;
}

export function buildVideoShareUrl(videoId: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?video=${videoId}`;
  }
  return `https://liprefuca.vercel.app/?video=${videoId}`;
}

export function toEmbedVideoInfo(rawUrl: string): {
  kind: 'iframe' | 'video' | 'link';
  src: string;
} {
  const url = rawUrl.trim();
  const ytWatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
  if (ytWatch?.[1]) {
    return { kind: 'iframe', src: `https://www.youtube.com/embed/${ytWatch[1]}` };
  }
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo?.[1]) {
    return { kind: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}` };
  }
  if (/\.(mp4|webm|ogg)(\?|$)/i.test(url) || url.includes('/storage/v1/object/public/')) {
    return { kind: 'video', src: url };
  }
  return { kind: 'link', src: url };
}

export function shouldTriggerEntryAd(params: {
  campaign: AdCampaign | undefined;
  isAuthenticated: boolean;
  onPublicView: boolean;
  sessionShownCampaignIds: string[];
  lastShownTimestampMs: number | null;
  nowMs?: number;
}): boolean {
  const {
    campaign,
    isAuthenticated,
    onPublicView,
    sessionShownCampaignIds,
    lastShownTimestampMs,
    nowMs = Date.now(),
  } = params;

  if (!campaign || isAuthenticated || !onPublicView) return false;
  if (campaign.status !== 'active' || campaign.placement !== 'entry_interstitial') return false;

  if (campaign.frequency_mode === 'once_per_session') {
    return !sessionShownCampaignIds.includes(campaign.id);
  }

  if (lastShownTimestampMs !== null) {
    const elapsedHours = (nowMs - lastShownTimestampMs) / (1000 * 3600);
    if (elapsedHours < campaign.frequency_hours) return false;
  }
  return true;
}

export interface CampaignMetricsSummary {
  campaignId: string;
  impressions: number;
  effectiveViews: number;
  clicks: number;
  effectiveRatePct: number;
  ctrPct: number;
}

export function aggregateAdMetrics(
  campaigns: AdCampaign[],
  events: AdEvent[]
): CampaignMetricsSummary[] {
  return campaigns.map((c) => {
    const campEvents = events.filter((e) => e.campaign_id === c.id);
    const impressions = campEvents.filter((e) => e.event_type === 'impression').length;
    const effectiveViews = campEvents.filter((e) => e.event_type === 'effective_view').length;
    const clicks = campEvents.filter((e) => e.event_type === 'click').length;
    return {
      campaignId: c.id,
      impressions,
      effectiveViews,
      clicks,
      effectiveRatePct: impressions > 0 ? Number(((effectiveViews / impressions) * 100).toFixed(1)) : 0,
      ctrPct: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(1)) : 0,
    };
  });
}

export interface ParsedVideoImportRow {
  rowNumber: number;
  title: string;
  categoryTag: 'partido' | 'jugada' | 'resumen';
  videoUrl: string;
  matchId: string | null;
  description: string | null;
  errors: string[];
}

export function parseVideosMatrix(
  rows: string[][],
  matches: Match[],
  teams: Team[]
): ParsedVideoImportRow[] {
  if (rows.length < 2) return [];
  const headerMap = buildHeaderIndexMap(rows[0]);
  const results: ParsedVideoImportRow[] = [];

  rows.slice(1).forEach((row, idx) => {
    if (row.every((c) => !c)) return;
    const title = pickRowCell(row, headerMap, ['titulo', 'nombre']);
    const tagRaw = normalizeLookupKey(pickRowCell(row, headerMap, ['tipo', 'categoria']));
    const videoUrl = pickRowCell(row, headerMap, ['url', 'enlace', 'link']);
    const homeName = pickRowCell(row, headerMap, ['equipo local', 'local']);
    const awayName = pickRowCell(row, headerMap, ['equipo visitante', 'visitante']);
    const description = pickRowCell(row, headerMap, ['descripcion', 'notas']) || null;

    const categoryTag: 'partido' | 'jugada' | 'resumen' = tagRaw.includes('jugad')
      ? 'jugada'
      : tagRaw.includes('resum')
        ? 'resumen'
        : 'partido';

    let matchId: string | null = null;
    if (homeName && awayName) {
      const home = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(homeName));
      const away = teams.find((t) => normalizeLookupKey(t.name) === normalizeLookupKey(awayName));
      if (home && away) {
        matchId =
          matches.find((m) => m.home_team_id === home.id && m.away_team_id === away.id)?.id ?? null;
      }
    }

    const errors: string[] = [];
    if (!title) errors.push('Falta el título.');
    if (!videoUrl) errors.push('Falta la URL del video.');

    results.push({
      rowNumber: idx + 2,
      title,
      categoryTag,
      videoUrl,
      matchId,
      description,
      errors,
    });
  });

  return results;
}

export async function parseVideosImportFile(
  file: File,
  matches: Match[],
  teams: Team[]
): Promise<ParsedVideoImportRow[]> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseVideosMatrix(sheets[0]?.rows ?? [], matches, teams);
}

export async function downloadVideosTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Videos',
        headers: ['Titulo', 'Tipo', 'URL', 'Equipo local', 'Equipo visitante', 'Descripcion'],
        sampleRows: [
          [
            'Resumen Jornada 1',
            'Resumen',
            'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            'Equipo A',
            'Equipo B',
            'Mejores jugadas del encuentro',
          ],
        ],
      },
    ],
    'plantilla_videos_liprefuca.xlsx'
  );
}

export interface ParsedSponsorImportRow {
  rowNumber: number;
  name: string;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contractAmount: number;
  paymentStatus: 'pending' | 'paid' | 'overdue';
  contractStart: string | null;
  contractEnd: string | null;
  errors: string[];
}

export function parseSponsorsMatrix(rows: string[][]): ParsedSponsorImportRow[] {
  if (rows.length < 2) return [];
  const headerMap = buildHeaderIndexMap(rows[0]);
  const parsed: ParsedSponsorImportRow[] = [];

  rows.slice(1).forEach((row, idx) => {
    if (row.every((c) => !c)) return;
    const name = pickRowCell(row, headerMap, ['patrocinador', 'nombre', 'empresa']);
    const contactName = pickRowCell(row, headerMap, ['contacto']) || null;
    const contactPhone = pickRowCell(row, headerMap, ['telefono']) || null;
    const contactEmail = pickRowCell(row, headerMap, ['correo', 'email']) || null;
    const amountRaw = pickRowCell(row, headerMap, ['monto (usd)', 'monto', 'contrato']);
    const payRaw = normalizeLookupKey(pickRowCell(row, headerMap, ['estado pago', 'pago']));
    const contractStart = pickRowCell(row, headerMap, ['inicio', 'fecha inicio']) || null;
    const contractEnd = pickRowCell(row, headerMap, ['fin', 'fecha fin']) || null;

    const paymentStatus: 'pending' | 'paid' | 'overdue' =
      payRaw === 'pagado' || payRaw === 'paid'
        ? 'paid'
        : payRaw === 'vencido' || payRaw === 'overdue'
          ? 'overdue'
          : 'pending';
    const contractAmount = Number(amountRaw) || 0;
    const errors: string[] = [];
    if (!name) errors.push('Falta el nombre del patrocinador.');

    parsed.push({
      rowNumber: idx + 2,
      name,
      contactName,
      contactPhone,
      contactEmail,
      contractAmount,
      paymentStatus,
      contractStart,
      contractEnd,
      errors,
    });
  });

  return parsed;
}

export async function parseSponsorsImportFile(file: File): Promise<ParsedSponsorImportRow[]> {
  const sheets = await readSpreadsheetNamedSheets(file);
  return parseSponsorsMatrix(sheets[0]?.rows ?? []);
}

export async function downloadSponsorsTemplateXlsx(): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Patrocinadores',
        headers: [
          'Patrocinador',
          'Contacto',
          'Telefono',
          'Correo',
          'Monto (USD)',
          'Estado pago',
          'Inicio',
          'Fin',
        ],
        sampleRows: [
          [
            'Comercial Cabimas C.A.',
            'María Soto',
            '0414-1234567',
            'mercadeo@comercial.com',
            250,
            'Pagado',
            '2026-01-01',
            '2026-06-30',
          ],
        ],
      },
    ],
    'plantilla_patrocinadores_liprefuca.xlsx'
  );
}
