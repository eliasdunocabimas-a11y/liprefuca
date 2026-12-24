import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Copy, Download, FileSpreadsheet, Image, Link2, Plus, Trash2, Upload, Video } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import {
  buildGraphicShareUrl,
  buildVideoShareUrl,
  downloadVideosTemplateXlsx,
  parseVideosImportFile,
  toEmbedVideoInfo,
  type ParsedVideoImportRow,
} from '../lib/mediaAndAds';
import type {
  Match,
  MatchGraphicCard,
  MatchReport,
  MatchVideo,
  Team,
  Tournament,
} from '../types/database';

interface MediaAndGraphicsPanelProps {
  leagueId: string;
  actorUserId: string;
}

export function MediaAndGraphicsPanel({ leagueId, actorUserId }: MediaAndGraphicsPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [reports, setReports] = useState<MatchReport[]>([]);
  const [videos, setVideos] = useState<MatchVideo[]>([]);
  const [cards, setCards] = useState<MatchGraphicCard[]>([]);

  // Form Video
  const [vTitle, setVTitle] = useState('');
  const [vTag, setVTag] = useState<'partido' | 'jugada' | 'resumen'>('partido');
  const [vTourId, setVTourId] = useState('');
  const [vMatchId, setVMatchId] = useState('');
  const [vUrl, setVUrl] = useState('');
  const [vDesc, setVDesc] = useState('');
  const [vPublic, setVPublic] = useState(true);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Form Pieza Gráfica desde acta aprobada
  const [gMatchId, setGMatchId] = useState('');
  const [gHeadline, setGHeadline] = useState('Resultado Oficial');
  const [gHighlight, setGHighlight] = useState('');
  const [gAccent, setGAccent] = useState('#C8102E');
  const [gPublic, setGPublic] = useState(true);

  // Importador videos Excel
  const [videoImportRows, setVideoImportRows] = useState<ParsedVideoImportRow[] | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [tRes, tmRes, mRes, rRes, vRes, gRes] = await Promise.all([
      supabase.from('tournaments').select('*').eq('league_id', leagueId),
      supabase.from('teams').select('*').eq('league_id', leagueId),
      supabase.from('matches').select('*').eq('league_id', leagueId).order('scheduled_at', { ascending: false }),
      supabase.from('match_reports').select('*').eq('league_id', leagueId).eq('status', 'approved'),
      supabase.from('match_videos').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('match_graphic_cards').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
    ]);

    setTournaments((tRes.data as Tournament[]) ?? []);
    setTeams((tmRes.data as Team[]) ?? []);
    setMatches((mRes.data as Match[]) ?? []);
    const approvedReps = (rRes.data as MatchReport[]) ?? [];
    setReports(approvedReps);
    setVideos((vRes.data as MatchVideo[]) ?? []);
    setCards((gRes.data as MatchGraphicCard[]) ?? []);
    if (approvedReps.length > 0 && !gMatchId) {
      setGMatchId(approvedReps[0].match_id);
    }
  }, [leagueId, gMatchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleUploadVideoFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !supabase) return;
    if (file.size > 50 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'El archivo de video supera el máximo sugerido de 50 MB.' });
      return;
    }
    setUploadingVideo(true);
    setFeedback(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'mp4';
    const path = `${leagueId}/videos/${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('league-assets')
      .upload(path, file, { upsert: true, contentType: file.type || 'video/mp4' });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      const { data: urlData } = supabase.storage.from('league-assets').getPublicUrl(path);
      setVUrl(urlData.publicUrl);
      setFeedback({ type: 'success', text: 'Video subido y listo para guardar en el catálogo.' });
    }
    setUploadingVideo(false);
    eTargetReset(event);
  }

  function eTargetReset(event: ChangeEvent<HTMLInputElement>) {
    event.target.value = '';
  }

  async function handleCreateVideo(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !vTitle.trim() || !vUrl.trim()) return;
    setBusy(true);
    setFeedback(null);

    const { data, error } = await supabase
      .from('match_videos')
      .insert({
        league_id: leagueId,
        tournament_id: vTourId || null,
        match_id: vMatchId || null,
        title: vTitle.trim(),
        category_tag: vTag,
        video_url: vUrl.trim(),
        is_public: vPublic,
        description: vDesc.trim() || null,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'match_video',
        entityId: data.id,
        action: 'create',
        newData: { title: vTitle.trim(), category_tag: vTag },
      });
      setVTitle('');
      setVUrl('');
      setVDesc('');
      await loadData();
      setFeedback({ type: 'success', text: 'Video publicado con enlace compartible en el portal.' });
    }
    setBusy(false);
  }

  async function handleCreateGraphicCard(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !gMatchId) return;
    setBusy(true);
    setFeedback(null);

    const rep = reports.find((r) => r.match_id === gMatchId);
    const { data, error } = await supabase
      .from('match_graphic_cards')
      .insert({
        league_id: leagueId,
        match_id: gMatchId,
        report_id: rep?.id ?? null,
        headline: gHeadline.trim() || 'Resultado Oficial',
        highlight_note: gHighlight.trim() || null,
        accent_color: gAccent,
        is_public: gPublic,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'match_graphic_card',
        entityId: data.id,
        action: 'create',
        newData: { match_id: gMatchId, headline: gHeadline.trim() },
      });
      setGHighlight('');
      await loadData();
      setFeedback({
        type: 'success',
        text: 'Pieza gráfica creada. Copia su enlace para compartirla directamente en el portal LIPRE FUCA.',
      });
    }
    setBusy(false);
  }

  async function handleCopyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback({ type: 'success', text: `Enlace copiado: ${url}` });
    } catch {
      setFeedback({ type: 'success', text: `Comparte este enlace: ${url}` });
    }
  }

  async function handleDeleteVideo(id: string) {
    if (!supabase) return;
    await supabase.from('match_videos').delete().eq('id', id);
    await loadData();
  }

  async function handleDeleteCard(id: string) {
    if (!supabase) return;
    await supabase.from('match_graphic_cards').delete().eq('id', id);
    await loadData();
  }

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="grid-two">
        <form className="card form-stack" onSubmit={handleCreateVideo}>
          <h3>
            <Video size={16} /> Cargar Video / Jugada Destacada
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Pega un enlace externo (YouTube / Vimeo / MP4) o sube un archivo (máx. 50 MB). Solo se
            visualizan en el portal mediante su link, sin descargas.
          </p>
          <label className="field-label">
            Título del video o jugada
            <input
              className="field-input"
              value={vTitle}
              onChange={(e) => setVTitle(e.target.value)}
              required
              placeholder="Ej. Resumen Final Libre — Golazo al 78'"
            />
          </label>
          <div className="form-grid">
            <label className="field-label">
              Categoría
              <select
                className="field-select"
                value={vTag}
                onChange={(e) => setVTag(e.target.value as 'partido' | 'jugada' | 'resumen')}
              >
                <option value="partido">Partido completo</option>
                <option value="jugada">Jugada destacada</option>
                <option value="resumen">Resumen / Goles</option>
              </select>
            </label>
            <label className="field-label">
              Torneo (opcional)
              <select
                className="field-select"
                value={vTourId}
                onChange={(e) => setVTourId(e.target.value)}
              >
                <option value="">General de la liga</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field-label">
            Asociar a partido (opcional)
            <select
              className="field-select"
              value={vMatchId}
              onChange={(e) => setVMatchId(e.target.value)}
            >
              <option value="">Sin partido específico</option>
              {matches.map((m) => {
                const home = teams.find((t) => t.id === m.home_team_id)?.name ?? 'Local';
                const away = teams.find((t) => t.id === m.away_team_id)?.name ?? 'Visitante';
                return (
                  <option key={m.id} value={m.id}>
                    {home} vs {away}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="field-label">
            Enlace del video (URL YouTube / Vimeo / MP4)
            <input
              className="field-input"
              value={vUrl}
              onChange={(e) => setVUrl(e.target.value)}
              required
              placeholder="https://www.youtube.com/watch?v=..."
            />
          </label>
          <div className="row-actions">
            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> {uploadingVideo ? 'Subiendo...' : 'Subir archivo MP4 (opcional)'}
              <input
                type="file"
                accept="video/mp4,video/webm"
                style={{ display: 'none' }}
                disabled={uploadingVideo}
                onChange={handleUploadVideoFile}
              />
            </label>
            <label className="field-inline">
              <input
                type="checkbox"
                checked={vPublic}
                onChange={(e) => setVPublic(e.target.checked)}
              />
              Visible en Portal Público
            </label>
          </div>
          <label className="field-label">
            Descripción
            <input
              className="field-input"
              value={vDesc}
              onChange={(e) => setVDesc(e.target.value)}
            />
          </label>
          <div>
            <button type="submit" className="btn-primary" disabled={busy}>
              <Plus size={14} /> Publicar video
            </button>
          </div>
        </form>

        <form className="card form-stack" onSubmit={handleCreateGraphicCard}>
          <h3>
            <Image size={16} /> Crear Pieza Gráfica de Resultado (Enlace compartible)
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Genera una tarjeta oficial con datos del acta aprobada y comparte su enlace directo para
            verla en el portal de LIPRE FUCA (sin descarga de imagen).
          </p>
          <label className="field-label">
            Partido con acta aprobada
            <select
              className="field-select"
              value={gMatchId}
              onChange={(e) => setGMatchId(e.target.value)}
              required
            >
              <option value="">Seleccionar partido aprobado</option>
              {reports.map((r) => {
                const m = matches.find((item) => item.id === r.match_id);
                const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
                const away = teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
                return (
                  <option key={r.id} value={r.match_id}>
                    {home} {r.home_score} - {r.away_score} {away}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="form-grid">
            <label className="field-label">
              Título / Encabezado
              <input
                className="field-input"
                value={gHeadline}
                onChange={(e) => setGHeadline(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Color acento
              <input
                type="color"
                className="field-input"
                value={gAccent}
                onChange={(e) => setGAccent(e.target.value)}
              />
            </label>
          </div>
          <label className="field-label">
            Nota destacada (goleadores / figura)
            <input
              className="field-input"
              value={gHighlight}
              onChange={(e) => setGHighlight(e.target.value)}
              placeholder="Ej. Victoria clave en Cabimas"
            />
          </label>
          <label className="field-inline">
            <input
              type="checkbox"
              checked={gPublic}
              onChange={(e) => setGPublic(e.target.checked)}
            />
            Visible en Portal Público
          </label>
          <div>
            <button type="submit" className="btn-primary" disabled={busy || reports.length === 0}>
              <Link2 size={14} /> Generar enlace compartible
            </button>
          </div>
        </form>
      </div>

      <div className="card form-stack">
        <h4>Piezas Gráficas Publicadas ({cards.length})</h4>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Encabezado</th>
                <th>Partido</th>
                <th>Nota</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => {
                const m = matches.find((item) => item.id === c.match_id);
                const rep = reports.find((r) => r.match_id === c.match_id);
                const home = teams.find((t) => t.id === m?.home_team_id)?.name ?? 'Local';
                const away = teams.find((t) => t.id === m?.away_team_id)?.name ?? 'Visitante';
                const shareUrl = buildGraphicShareUrl(c.id);
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.headline}</strong>
                    </td>
                    <td>
                      {home} {rep ? `${rep.home_score}-${rep.away_score}` : 'vs'} {away}
                    </td>
                    <td>{c.highlight_note ?? '—'}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleCopyLink(shareUrl)}
                        >
                          <Copy size={13} /> Copiar enlace portal
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleDeleteCard(c.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {cards.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    No hay piezas gráficas creadas todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card form-stack">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h4>Videos Publicados ({videos.length}) y Carga Masiva</h4>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadVideosTemplateXlsx()}
            >
              <Download size={14} /> Plantilla videos (.xlsx)
            </button>
            <label className="btn-primary" style={{ cursor: 'pointer' }}>
              <FileSpreadsheet size={14} /> Importar Excel
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const rows = await parseVideosImportFile(file, matches, teams);
                  setVideoImportRows(rows);
                  eTargetReset(e);
                }}
              />
            </label>
          </div>
        </div>

        {videoImportRows && (
          <div className="perm-group form-stack">
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <strong>
                Vista previa videos: {videoImportRows.filter((r) => r.errors.length === 0).length}{' '}
                válido(s)
              </strong>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={async () => {
                    if (!supabase) return;
                    setBusy(true);
                    let count = 0;
                    for (const row of videoImportRows.filter((r) => r.errors.length === 0)) {
                      const { error } = await supabase.from('match_videos').insert({
                        league_id: leagueId,
                        match_id: row.matchId,
                        title: row.title,
                        category_tag: row.categoryTag,
                        video_url: row.videoUrl,
                        description: row.description,
                        is_public: true,
                        created_by: actorUserId,
                      });
                      if (!error) count += 1;
                    }
                    setVideoImportRows(null);
                    await loadData();
                    setFeedback({ type: 'success', text: `Se importaron ${count} video(s).` });
                    setBusy(false);
                  }}
                >
                  Confirmar importación
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setVideoImportRows(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Título</th>
                <th>Tipo</th>
                <th>Enlace portal</th>
                <th>Quitar</th>
              </tr>
            </thead>
            <tbody>
              {videos.map((v) => {
                const embed = toEmbedVideoInfo(v.video_url);
                return (
                  <tr key={v.id}>
                    <td>
                      <strong>{v.title}</strong> ({embed.kind})
                    </td>
                    <td>{v.category_tag}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleCopyLink(buildVideoShareUrl(v.id))}
                      >
                        <Copy size={13} /> Copiar enlace
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleDeleteVideo(v.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
