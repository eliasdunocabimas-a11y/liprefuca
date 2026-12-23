import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ClipboardCheck, FileEdit, Plus, Send, Trash2, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import { MATCH_STATUS_LABELS } from '../lib/scheduleGenerator';
import type {
  Match,
  MatchEvent,
  MatchEventType,
  MatchReport,
  MatchReportAudit,
  Player,
  Team,
  Tournament,
} from '../types/database';

const EVENT_TYPE_LABELS: Record<MatchEventType, string> = {
  goal: 'Gol',
  own_goal: 'Autogol',
  yellow_card: 'Tarjeta amarilla',
  second_yellow: 'Doble amarilla (Expulsión)',
  red_card: 'Tarjeta roja directa',
  goalkeeper_appearance: 'Actuación de arquero',
};

const REPORT_STATUS_LABELS: Record<MatchReport['status'], string> = {
  draft: 'Borrador',
  submitted: 'Enviado a liga',
  approved: 'Aprobado',
  rejected: 'Rechazado',
};

interface RefereeAndReportsPanelProps {
  leagueId: string;
  actorUserId: string;
  canSubmit: boolean;
  canApprove: boolean;
  canAuditEdit: boolean;
}

export function RefereeAndReportsPanel({
  leagueId,
  actorUserId,
  canSubmit,
  canApprove,
  canAuditEdit,
}: RefereeAndReportsPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [reports, setReports] = useState<MatchReport[]>([]);
  const [audits, setAudits] = useState<MatchReportAudit[]>([]);

  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [activeReport, setActiveReport] = useState<MatchReport | null>(null);
  const [reportEvents, setReportEvents] = useState<MatchEvent[]>([]);

  // Campos del acta
  const [homeScore, setHomeScore] = useState('0');
  const [awayScore, setAwayScore] = useState('0');
  const [homeCoach, setHomeCoach] = useState('');
  const [awayCoach, setAwayCoach] = useState('');
  const [assistants, setAssistants] = useState('');
  const [isForfeit, setIsForfeit] = useState(false);
  const [forfeitWinnerId, setForfeitWinnerId] = useState('');
  const [blowoutSealed, setBlowoutSealed] = useState(false);
  const [mvpPlayerId, setMvpPlayerId] = useState('');
  const [incidents, setIncidents] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [auditEditReason, setAuditEditReason] = useState('');

  // Form nuevo evento
  const [evTeamId, setEvTeamId] = useState('');
  const [evPlayerId, setEvPlayerId] = useState('');
  const [evType, setEvType] = useState<MatchEventType>('goal');
  const [evMinute, setEvMinute] = useState('');
  const [evCountsForScore, setEvCountsForScore] = useState(true);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [tRes, teamRes, plRes, mRes, repRes, audRes] = await Promise.all([
      supabase.from('tournaments').select('*').eq('league_id', leagueId),
      supabase.from('teams').select('*').eq('league_id', leagueId),
      supabase.from('players').select('*').eq('league_id', leagueId).order('last_name'),
      supabase.from('matches').select('*').eq('league_id', leagueId).order('scheduled_at', { ascending: true }),
      supabase.from('match_reports').select('*').eq('league_id', leagueId),
      supabase
        .from('match_report_audits')
        .select('*')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    setTournaments((tRes.data as Tournament[]) ?? []);
    setTeams((teamRes.data as Team[]) ?? []);
    setPlayers((plRes.data as Player[]) ?? []);
    setMatches((mRes.data as Match[]) ?? []);
    setReports((repRes.data as MatchReport[]) ?? []);
    setAudits((audRes.data as MatchReportAudit[]) ?? []);
  }, [leagueId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openMatchReport(match: Match) {
    setSelectedMatch(match);
    setFeedback(null);
    setAuditEditReason('');
    setRejectionReason('');
    setEvTeamId(match.home_team_id);

    const existing = reports.find((r) => r.match_id === match.id) ?? null;
    setActiveReport(existing);

    if (existing) {
      setHomeScore(String(existing.home_score));
      setAwayScore(String(existing.away_score));
      setHomeCoach(existing.home_coach_name ?? '');
      setAwayCoach(existing.away_coach_name ?? '');
      setAssistants(existing.assistant_referees ?? '');
      setIsForfeit(existing.is_forfeit);
      setForfeitWinnerId(existing.forfeit_winner_team_id ?? '');
      setBlowoutSealed(existing.technical_blowout_sealed);
      setMvpPlayerId(existing.mvp_player_id ?? '');
      setIncidents(existing.incidents ?? '');

      if (supabase) {
        const { data } = await supabase
          .from('match_events')
          .select('*')
          .eq('report_id', existing.id)
          .order('minute', { ascending: true });
        setReportEvents((data as MatchEvent[]) ?? []);
      }
    } else {
      setHomeScore(String(match.home_score ?? 0));
      setAwayScore(String(match.away_score ?? 0));
      setHomeCoach('');
      setAwayCoach('');
      setAssistants('');
      setIsForfeit(false);
      setForfeitWinnerId('');
      setBlowoutSealed(false);
      setMvpPlayerId('');
      setIncidents('');
      setReportEvents([]);
    }
  }

  async function saveReportCore(nextStatus: MatchReport['status'], auditReason?: string) {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setFeedback(null);

    let finalHome = Number(homeScore) || 0;
    let finalAway = Number(awayScore) || 0;
    if (isForfeit && forfeitWinnerId) {
      finalHome = forfeitWinnerId === selectedMatch.home_team_id ? 2 : 0;
      finalAway = forfeitWinnerId === selectedMatch.away_team_id ? 2 : 0;
    }

    const isApprovedEdit = activeReport?.status === 'approved';
    if (isApprovedEdit && !auditReason?.trim()) {
      setFeedback({
        type: 'error',
        text: 'Debes indicar un motivo obligatorio en auditoría para corregir un informe ya aprobado.',
      });
      setBusy(false);
      return;
    }

    const payload = {
      league_id: leagueId,
      tournament_id: selectedMatch.tournament_id,
      match_id: selectedMatch.id,
      referee_user_id: selectedMatch.referee_user_id ?? actorUserId,
      assistant_referees: assistants.trim() || null,
      home_coach_name: homeCoach.trim() || null,
      away_coach_name: awayCoach.trim() || null,
      home_score: finalHome,
      away_score: finalAway,
      is_forfeit: isForfeit,
      forfeit_winner_team_id: isForfeit ? forfeitWinnerId || null : null,
      technical_blowout_sealed: blowoutSealed,
      mvp_player_id: mvpPlayerId || null,
      incidents: incidents.trim() || null,
      status: nextStatus,
      submitted_at:
        nextStatus === 'submitted' ? new Date().toISOString() : activeReport?.submitted_at ?? null,
      approved_at:
        nextStatus === 'approved' ? new Date().toISOString() : activeReport?.approved_at ?? null,
      approved_by: nextStatus === 'approved' ? actorUserId : activeReport?.approved_by ?? null,
      rejection_reason: nextStatus === 'rejected' ? rejectionReason.trim() || null : null,
    };

    let savedReport: MatchReport | null = null;
    if (activeReport) {
      const { data, error } = await supabase
        .from('match_reports')
        .update(payload)
        .eq('id', activeReport.id)
        .select('*')
        .single();
      if (error) {
        setFeedback({ type: 'error', text: error.message });
        setBusy(false);
        return;
      }
      savedReport = data as MatchReport;
    } else {
      const { data, error } = await supabase
        .from('match_reports')
        .insert(payload)
        .select('*')
        .single();
      if (error) {
        setFeedback({ type: 'error', text: error.message });
        setBusy(false);
        return;
      }
      savedReport = data as MatchReport;
    }

    if (isApprovedEdit && activeReport && savedReport && auditReason) {
      await supabase.from('match_report_audits').insert({
        league_id: leagueId,
        report_id: savedReport.id,
        match_id: selectedMatch.id,
        edited_by: actorUserId,
        reason: auditReason.trim(),
        old_snapshot: {
          home_score: activeReport.home_score,
          away_score: activeReport.away_score,
          incidents: activeReport.incidents,
        },
        new_snapshot: {
          home_score: savedReport.home_score,
          away_score: savedReport.away_score,
          incidents: savedReport.incidents,
        },
      });
    }

    if (nextStatus === 'approved') {
      await supabase
        .from('matches')
        .update({
          home_score: finalHome,
          away_score: finalAway,
          status: isForfeit ? 'forfeit' : 'completed',
          status_reason: isApprovedEdit ? `Corrección auditada: ${auditReason}` : null,
        })
        .eq('id', selectedMatch.id);
    }

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'match_report',
      entityId: savedReport.id,
      action: isApprovedEdit ? 'audit_edit' : nextStatus,
      newData: { home_score: finalHome, away_score: finalAway, status: nextStatus },
      reason: auditReason || rejectionReason || undefined,
    });

    setActiveReport(savedReport);
    await loadData();
    setFeedback({
      type: 'success',
      text:
        nextStatus === 'approved'
          ? 'Informe aprobado. Resultados, tabla de posiciones y estadísticas actualizados.'
          : `Informe guardado como "${REPORT_STATUS_LABELS[nextStatus]}".`,
    });
    setBusy(false);
  }

  async function handleAddEvent(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !activeReport || !selectedMatch || !evTeamId) return;
    setBusy(true);
    const { error } = await supabase.from('match_events').insert({
      league_id: leagueId,
      report_id: activeReport.id,
      match_id: selectedMatch.id,
      team_id: evTeamId,
      player_id: evPlayerId || null,
      event_type: evType,
      minute: evMinute ? Number(evMinute) : null,
      counts_for_match_score: evType === 'goal' || evType === 'own_goal' ? evCountsForScore : true,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      const { data } = await supabase
        .from('match_events')
        .select('*')
        .eq('report_id', activeReport.id)
        .order('minute', { ascending: true });
      setReportEvents((data as MatchEvent[]) ?? []);
      setEvMinute('');
    }
    setBusy(false);
  }

  async function handleDeleteEvent(eventId: string) {
    if (!supabase || !activeReport) return;
    setBusy(true);
    const { error } = await supabase.from('match_events').delete().eq('id', eventId);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      setReportEvents((prev) => prev.filter((e) => e.id !== eventId));
    }
    setBusy(false);
  }

  const visibleMatches = matches.filter((m) => {
    const rep = reports.find((r) => r.match_id === m.id);
    if (canApprove) return true;
    return m.referee_user_id === actorUserId || rep?.status === 'approved';
  });

  const matchPlayers = selectedMatch
    ? players.filter(
        (p) =>
          p.current_team_id === selectedMatch.home_team_id ||
          p.current_team_id === selectedMatch.away_team_id
      )
    : [];

  const isLockedApproved = activeReport?.status === 'approved' && !canAuditEdit;

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <h3>
          <ClipboardCheck size={16} /> Partidos Asignados, Actas y Resultados Aprobados
        </h3>
        <p className="muted">
          Los árbitros cargan el informe y lo envían a la liga; al aprobarse se actualizan tabla y
          estadísticas. Ningún informe aprobado puede editarse sin autorización ni registro en
          auditoría.
        </p>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Torneo</th>
                <th>Encuentro</th>
                <th>Estado partido</th>
                <th>Marcador</th>
                <th>Estado acta</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {visibleMatches.map((m) => {
                const tour = tournaments.find((t) => t.id === m.tournament_id);
                const home = teams.find((t) => t.id === m.home_team_id);
                const away = teams.find((t) => t.id === m.away_team_id);
                const rep = reports.find((r) => r.match_id === m.id);
                return (
                  <tr key={m.id}>
                    <td>{tour?.name ?? '—'}</td>
                    <td>
                      <strong>{home?.name ?? 'Local'}</strong> vs{' '}
                      <strong>{away?.name ?? 'Visitante'}</strong>
                    </td>
                    <td>{MATCH_STATUS_LABELS[m.status]}</td>
                    <td>
                      {rep?.status === 'approved'
                        ? `${rep.home_score} - ${rep.away_score}`
                        : 'Pendiente'}
                    </td>
                    <td>
                      <span className="badge-neutral">
                        {rep ? REPORT_STATUS_LABELS[rep.status] : 'Sin acta'}
                      </span>
                    </td>
                    <td>
                      {(canSubmit || canApprove || rep?.status === 'approved') && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => openMatchReport(m)}
                        >
                          <FileEdit size={14} /> {rep?.status === 'approved' ? 'Ver / Auditar' : 'Cargar Acta'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visibleMatches.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No hay partidos asignados o resultados aprobados todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedMatch && (
        <div className="card form-stack">
          <h3>
            Acta de Partido:{' '}
            {teams.find((t) => t.id === selectedMatch.home_team_id)?.name ?? 'Local'} vs{' '}
            {teams.find((t) => t.id === selectedMatch.away_team_id)?.name ?? 'Visitante'}
          </h3>

          <div className="form-grid">
            <label className="field-label">
              Goles Local (marcador oficial)
              <input
                type="number"
                className="field-input"
                value={homeScore}
                onChange={(e) => setHomeScore(e.target.value)}
                disabled={isLockedApproved || isForfeit}
              />
            </label>
            <label className="field-label">
              Goles Visitante (marcador oficial)
              <input
                type="number"
                className="field-input"
                value={awayScore}
                onChange={(e) => setAwayScore(e.target.value)}
                disabled={isLockedApproved || isForfeit}
              />
            </label>
            <label className="field-label">
              Entrenador local (Art. 7°)
              <input
                className="field-input"
                value={homeCoach}
                onChange={(e) => setHomeCoach(e.target.value)}
                disabled={isLockedApproved}
              />
            </label>
            <label className="field-label">
              Entrenador visitante (Art. 7°)
              <input
                className="field-input"
                value={awayCoach}
                onChange={(e) => setAwayCoach(e.target.value)}
                disabled={isLockedApproved}
              />
            </label>
            <label className="field-label">
              Árbitros / Mesa técnica
              <input
                className="field-input"
                value={assistants}
                onChange={(e) => setAssistants(e.target.value)}
                disabled={isLockedApproved}
              />
            </label>
            <label className="field-label">
              Figura del partido (opcional)
              <select
                className="field-select"
                value={mvpPlayerId}
                onChange={(e) => setMvpPlayerId(e.target.value)}
                disabled={isLockedApproved}
              >
                <option value="">Sin seleccionar</option>
                {matchPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="row-actions">
            <label className="field-inline">
              <input
                type="checkbox"
                checked={isForfeit}
                onChange={(e) => setIsForfeit(e.target.checked)}
                disabled={isLockedApproved}
              />
              Partido decidido por Forfait (2 × 0)
            </label>
            {isForfeit && (
              <select
                className="field-select"
                value={forfeitWinnerId}
                onChange={(e) => setForfeitWinnerId(e.target.value)}
                disabled={isLockedApproved}
              >
                <option value="">Equipo ganador por forfait</option>
                <option value={selectedMatch.home_team_id}>
                  {teams.find((t) => t.id === selectedMatch.home_team_id)?.name}
                </option>
                <option value={selectedMatch.away_team_id}>
                  {teams.find((t) => t.id === selectedMatch.away_team_id)?.name}
                </option>
              </select>
            )}
            <label className="field-inline">
              <input
                type="checkbox"
                checked={blowoutSealed}
                onChange={(e) => setBlowoutSealed(e.target.checked)}
                disabled={isLockedApproved}
              />
              Sellado por goleada técnica (9 goles diferencia — Art. 17°)
            </label>
          </div>

          <label className="field-label">
            Incidencias y observaciones
            <textarea
              className="field-input"
              rows={3}
              value={incidents}
              onChange={(e) => setIncidents(e.target.value)}
              disabled={isLockedApproved}
            />
          </label>

          {activeReport?.status === 'approved' && canAuditEdit && (
            <label className="field-label">
              Motivo obligatorio de corrección auditada
              <input
                className="field-input"
                value={auditEditReason}
                onChange={(e) => setAuditEditReason(e.target.value)}
                placeholder="Explica por qué se corrige un informe ya aprobado"
              />
            </label>
          )}

          <div className="row-actions">
            {!isLockedApproved && activeReport?.status !== 'approved' && canSubmit && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => saveReportCore('draft')}
                >
                  Guardar borrador
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => saveReportCore('submitted')}
                >
                  <Send size={14} /> Enviar a la liga
                </button>
              </>
            )}

            {canApprove && activeReport?.status !== 'approved' && (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => saveReportCore('approved')}
                >
                  <CheckCircle2 size={14} /> Aprobar informe
                </button>
                <input
                  className="field-input"
                  style={{ maxWidth: 220 }}
                  placeholder="Motivo si se rechaza..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => saveReportCore('rejected')}
                >
                  <XCircle size={14} /> Rechazar
                </button>
              </>
            )}

            {activeReport?.status === 'approved' && canAuditEdit && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => saveReportCore('approved', auditEditReason)}
              >
                Guardar corrección auditada
              </button>
            )}
          </div>

          {activeReport && (
            <div className="perm-group form-stack">
              <h4>Goles, Tarjetas y Participación de Arquero</h4>
              {!isLockedApproved && (
                <form className="form-grid" onSubmit={handleAddEvent}>
                  <label className="field-label">
                    Equipo
                    <select
                      className="field-select"
                      value={evTeamId}
                      onChange={(e) => setEvTeamId(e.target.value)}
                    >
                      <option value={selectedMatch.home_team_id}>
                        {teams.find((t) => t.id === selectedMatch.home_team_id)?.name}
                      </option>
                      <option value={selectedMatch.away_team_id}>
                        {teams.find((t) => t.id === selectedMatch.away_team_id)?.name}
                      </option>
                    </select>
                  </label>
                  <label className="field-label">
                    Jugador
                    <select
                      className="field-select"
                      value={evPlayerId}
                      onChange={(e) => setEvPlayerId(e.target.value)}
                    >
                      <option value="">Seleccionar jugador</option>
                      {players
                        .filter((p) => p.current_team_id === evTeamId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.jersey_number ?? '—'} {p.first_name} {p.last_name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field-label">
                    Evento
                    <select
                      className="field-select"
                      value={evType}
                      onChange={(e) => setEvType(e.target.value as MatchEventType)}
                    >
                      {Object.entries(EVENT_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    Minuto
                    <input
                      type="number"
                      className="field-input"
                      value={evMinute}
                      onChange={(e) => setEvMinute(e.target.value)}
                    />
                  </label>
                  {evType === 'goal' && (
                    <label className="field-inline" style={{ alignSelf: 'end', paddingBottom: '0.4rem' }}>
                      <input
                        type="checkbox"
                        checked={evCountsForScore}
                        onChange={(e) => setEvCountsForScore(e.target.checked)}
                      />
                      Cuenta al marcador (desmarcar tras sellado 9 goles)
                    </label>
                  )}
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button type="submit" className="btn-secondary" disabled={busy}>
                      <Plus size={14} /> Agregar evento
                    </button>
                  </div>
                </form>
              )}

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Min</th>
                      <th>Equipo</th>
                      <th>Jugador</th>
                      <th>Evento</th>
                      <th>Nota marcador</th>
                      {!isLockedApproved && <th>Quitar</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {reportEvents.map((ev) => {
                      const pl = players.find((p) => p.id === ev.player_id);
                      const tm = teams.find((t) => t.id === ev.team_id);
                      return (
                        <tr key={ev.id}>
                          <td>{ev.minute ?? '—'}&apos;</td>
                          <td>{tm?.name ?? '—'}</td>
                          <td>{pl ? `${pl.first_name} ${pl.last_name}` : '—'}</td>
                          <td>{EVENT_TYPE_LABELS[ev.event_type]}</td>
                          <td>
                            {ev.event_type === 'goal' && !ev.counts_for_match_score
                              ? 'Solo tabla goleadores (post goleada 9)'
                              : 'Oficial'}
                          </td>
                          {!isLockedApproved && (
                            <td>
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => handleDeleteEvent(ev.id)}
                                disabled={busy}
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {audits.length > 0 && (
        <div className="card">
          <h4>Historial de correcciones sobre actas aprobadas</h4>
          <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
            {audits.map((a) => (
              <li key={a.id}>
                {new Date(a.created_at).toLocaleString()} — Motivo: <strong>{a.reason}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
