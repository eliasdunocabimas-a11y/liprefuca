import { describe, it, expect } from 'vitest';
import {
  aggregateAdMetrics,
  parseSponsorsMatrix,
  parseVideosMatrix,
  shouldTriggerEntryAd,
  toEmbedVideoInfo,
} from './mediaAndAds';
import type { AdCampaign, AdEvent } from '../types/database';

const sampleAd: AdCampaign = {
  id: 'ad-1',
  league_id: 'l-1',
  sponsor_id: 'sp-1',
  title: 'Patrocinador Oficial',
  placement: 'entry_interstitial',
  image_url: 'https://cdn.example/ad.png',
  target_url: 'https://example.com',
  cta_text: 'Visitar',
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  status: 'active',
  skip_after_seconds: 5,
  launch_delay_seconds: 5,
  effective_view_seconds: 3,
  frequency_mode: 'once_per_session',
  frequency_hours: 24,
  created_at: '2026-01-01T00:00:00Z',
};

describe('Módulo 9 — Multimedia, Piezas Gráficas, Patrocinadores y Publicidad', () => {
  it('convierte URLs de YouTube/Vimeo para reproducción embebida sin descargas', () => {
    expect(toEmbedVideoInfo('https://www.youtube.com/watch?v=abc12345')).toEqual({
      kind: 'iframe',
      src: 'https://www.youtube.com/embed/abc12345',
    });
    expect(toEmbedVideoInfo('https://vimeo.com/98765432')).toEqual({
      kind: 'iframe',
      src: 'https://player.vimeo.com/video/98765432',
    });
  });

  it('solo lanza publicidad de entrada a invitados y una vez por sesión (PUB-01B)', () => {
    expect(
      shouldTriggerEntryAd({
        campaign: sampleAd,
        isAuthenticated: true,
        onPublicView: true,
        sessionShownCampaignIds: [],
        lastShownTimestampMs: null,
      })
    ).toBe(false);

    expect(
      shouldTriggerEntryAd({
        campaign: sampleAd,
        isAuthenticated: false,
        onPublicView: true,
        sessionShownCampaignIds: [],
        lastShownTimestampMs: null,
      })
    ).toBe(true);

    expect(
      shouldTriggerEntryAd({
        campaign: sampleAd,
        isAuthenticated: false,
        onPublicView: true,
        sessionShownCampaignIds: ['ad-1'],
        lastShownTimestampMs: null,
      })
    ).toBe(false);
  });

  it('distingue impresiones, visualizaciones efectivas (>=3s) y clics', () => {
    const events: AdEvent[] = [
      { id: '1', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'impression', visitor_session_key: 's1', created_at: '' },
      { id: '2', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'impression', visitor_session_key: 's2', created_at: '' },
      { id: '3', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'effective_view', visitor_session_key: 's1', created_at: '' },
      { id: '4', league_id: 'l-1', campaign_id: 'ad-1', event_type: 'click', visitor_session_key: 's1', created_at: '' },
    ];
    const [summary] = aggregateAdMetrics([sampleAd], events);
    expect(summary.impressions).toBe(2);
    expect(summary.effectiveViews).toBe(1);
    expect(summary.clicks).toBe(1);
    expect(summary.effectiveRatePct).toBe(50);
    expect(summary.ctrPct).toBe(50);
  });

  it('valida importación masiva de videos y patrocinadores desde Excel', () => {
    const vids = parseVideosMatrix(
      [
        ['Titulo', 'Tipo', 'URL'],
        ['Golazo', 'Jugada', 'https://youtu.be/xyz98765'],
      ],
      [],
      []
    );
    expect(vids[0].errors).toHaveLength(0);
    expect(vids[0].categoryTag).toBe('jugada');

    const sponsors = parseSponsorsMatrix([
      ['Patrocinador', 'Monto (USD)', 'Estado pago'],
      ['Comercial Zulia', '150', 'Pagado'],
    ]);
    expect(sponsors[0].errors).toHaveLength(0);
    expect(sponsors[0].paymentStatus).toBe('paid');
    expect(sponsors[0].contractAmount).toBe(150);
  });
});
