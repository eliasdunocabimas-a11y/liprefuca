import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileEdit,
  FileSpreadsheet,
  Plus,
  Send,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import { MATCH_STATUS_LABELS } from '../lib/scheduleGenerator';
import { evaluatePlayerEligibility } from '../lib/disciplineEngine';
import { syncDisciplineForLeague } from '../lib/disciplineService';
import { generateMatchReportPdf } from '../lib/reportsExport';
import {
  downloadMatchReportsTemplateXlsx,
  parseMatchReportsFile,
  type MatchReportImportPreview,
} from '../lib/matchReportImport';
import type {
  DisciplinaryFine,
  LeagueMemberRecord,
  Match,
  Matchday,
  MatchEvent,
  MatchEventType,
  MatchReport,
  MatchReportAudit,
  Player,
  PlayerSuspension,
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
  refereeEditWindowHours: number;
}

export function RefereeAndReportsPanel({
  leagueId,
  actorUserId,
  canSubmit,
  canApprove,
  canAuditEdit,
  refereeEditWindowHours,
}: RefereeAndReportsPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matchdays, setMatchdays] = useState<Matchday[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [members, setMembers] = useState<LeagueMemberRecord[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [reports, setReports] = useState<MatchReport[]>([]);
  const [audits, setAudits] = useState<MatchReportAudit[]>([]);
  const [fines, setFines] = useState<DisciplinaryFine[]>([]);
  const [suspensions, setSuspensions] = useState<PlayerSuspension[]>([]);

  const [reportImportPreview, setReportImportPreview] = useState<MatchReportImportPreview | null>(null);
  const [reportImportFileName, setReportImportFileName] = useState('');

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
    const [tRes, mdRes, teamRes, plRes, memRes, mRes, repRes, audRes, fRes, sRes] = await Promise.all([
      supabase.from('tournaments').select('*').eq('league_id', leagueId),
      supabase.from('matchdays').select('*').eq('league_id', leagueId),
      supabase.from('teams').select('*').eq('league_id', leagueId),
      supabase.from('players').select('*').eq('league_id', leagueId).order('last_name'),
      supabase
        .from('league_members')
        .select('id, league_id, user_id, role_id, status, user_profiles(id, full_name, email), roles(id, name, slug)')
        .eq('league_id', leagueId)
        .eq('status', 'active'),
      supabase.from('matches').select('*').eq('league_id', leagueId).order('scheduled_at', { ascending: true }),
      supabase.from('match_reports').select('*').eq('league_id', leagueId),
      supabase
        .from('match_report_audits')
        .select('*')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase.from('disciplinary_fines').select('*').eq('league_id', leagueId),
      supabase.from('player_suspensions').select('*').eq('league_id', leagueId),
    ]);

    setTournaments((tRes.data as Tournament[]) ?? []);
    setMatchdays((mdRes.data as Matchday[]) ?? []);
    setTeams((teamRes.data as Team[]) ?? []);
    setPlayers((plRes.data as Player[]) ?? []);
    setMembers((memRes.data as unknown as LeagueMemberRecord[]) ?? []);
    setMatches((mRes.data as Match[]) ?? []);
    setReports((repRes.data as MatchReport[]) ?? []);
    setAudits((audRes.data as MatchReportAudit[]) ?? []);
    setFines((fRes.data as DisciplinaryFine[]) ?? []);
    setSuspensions((sRes.data as PlayerSuspension[]) ?? []);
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
    if (isApprovedEdit && (!auditReason?.trim() || auditReason.trim().length < 3)) {
      setFeedback({
        type: 'error',
        text: 'Debes indicar un motivo obligatorio (mínimo 3 caracteres) para modificar un informe ya aprobado.',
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
        nextStatus === 'approved'
          ? activeReport?.approved_at ?? new Date().toISOString()
          : activeReport?.approved_at ?? null,
      approved_by:
        nextStatus === 'approved'
          ? activeReport?.approved_by ?? actorUserId
          : activeReport?.approved_by ?? null,
      rejection_reason: nextStatus === 'rejected' ? rejectionReason.trim() || null : null,
      ...(isApprovedEdit ? { last_edit_reason: auditReason?.trim() } : {}),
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
      await syncDisciplineForLeague(leagueId, actorUserId);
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
    if (evPlayerId && activeReport.status !== 'approved') {
      const elig = evaluatePlayerEligibility(evPlayerId, suspensions, fines);
      if (elig.blocked) {
        setFeedback({
          type: 'error',
          text: `Jugador BLOQUEADO (DISC-06): ${elig.reasons.join(' | ')}`,
        });
        return;
      }
    }
    if (activeReport.status === 'approved' && auditEditReason.trim().length < 3) {
      setFeedback({
        type: 'error',
        text: 'Debes indicar primero el motivo obligatorio para agregar eventos a un acta aprobada.',
      });
      return;
    }
    setBusy(true);
    const { data: insertedEv, error } = await supabase
      .from('match_events')
      .insert({
        league_id: leagueId,
        report_id: activeReport.id,
        match_id: selectedMatch.id,
        team_id: evTeamId,
        player_id: evPlayerId || null,
        event_type: evType,
        minute: evMinute ? Number(evMinute) : null,
        counts_for_match_score: evType === 'goal' || evType === 'own_goal' ? evCountsForScore : true,
      })
      .select('*')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      if (activeReport.status === 'approved' && insertedEv) {
        await supabase.from('match_report_audits').insert({
          league_id: leagueId,
          report_id: activeReport.id,
          match_id: selectedMatch.id,
          edited_by: actorUserId,
          reason: auditEditReason.trim(),
          old_snapshot: { evento_previo: 'ninguno' },
          new_snapshot: {
            accion: 'agregar_evento',
            tipo: evType,
            minuto: evMinute || null,
            player_id: evPlayerId || null,
          },
        });
      }
      const { data } = await supabase
        .from('match_events')
        .select('*')
        .eq('report_id', activeReport.id)
        .order('minute', { ascending: true });
      setReportEvents((data as MatchEvent[]) ?? []);
      setEvMinute('');
      await loadData();
    }
    setBusy(false);
  }

  async function handleDeleteEvent(eventId: string) {
    if (!supabase || !activeReport || !selectedMatch) return;
    if (activeReport.status === 'approved' && auditEditReason.trim().length < 3) {
      setFeedback({
        type: 'error',
        text: 'Debes indicar primero el motivo obligatorio para quitar eventos de un acta aprobada.',
      });
      return;
    }
    const targetEv = reportEvents.find((e) => e.id === eventId);
    setBusy(true);
    const { error } = await supabase.from('match_events').delete().eq('id', eventId);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      if (activeReport.status === 'approved' && targetEv) {
        await supabase.from('match_report_audits').insert({
          league_id: leagueId,
          report_id: activeReport.id,
          match_id: selectedMatch.id,
          edited_by: actorUserId,
          reason: auditEditReason.trim(),
          old_snapshot: {
            accion: 'eliminar_evento',
            tipo: targetEv.event_type,
            minuto: targetEv.minute,
            player_id: targetEv.player_id,
          },
          new_snapshot: { eliminado: true },
        });
      }
      setReportEvents((prev) => prev.filter((e) => e.id !== eventId));
      await loadData();
    }
    setBusy(false);
  }

  async function handleConfirmReportBulkImport() {
    if (!supabase || !reportImportPreview) return;
    setBusy(true);
    setFeedback(null);

    const validReports = reportImportPreview.reports.filter(
      (r) => r.errors.length === 0 && r.matchId && r.tournamentId
    );
    const validEvents = reportImportPreview.events.filter(
      (e) => e.errors.length === 0 && e.matchId && e.teamId
    );

    const nowIso = new Date().toISOString();
    const targetStatus: MatchReport['status'] = canApprove ? 'approved' : 'submitted';
    const matchToReportId = new Map<string, string>();
    let savedReports = 0;

    for (const r of validReports) {
      const { data: repData, error: repErr } = await supabase
        .from('match_reports')
        .upsert(
          {
            league_id: leagueId,
            tournament_id: r.tournamentId,
            match_id: r.matchId,
            referee_user_id: r.refereeUserId ?? actorUserId,
            assistant_referees: r.assistantReferees,
            home_coach_name: r.homeCoachName,
            away_coach_name: r.awayCoachName,
            home_score: r.homeScore,
            away_score: r.awayScore,
            is_forfeit: r.isForfeit,
            forfeit_winner_team_id: r.forfeitWinnerTeamId,
            technical_blowout_sealed: r.technicalBlowoutSealed,
            mvp_player_id: r.mvpPlayerId,
            incidents: r.incidents,
            status: targetStatus,
            submitted_at: nowIso,
            approved_at: canApprove ? nowIso : null,
            approved_by: canApprove ? actorUserId : null,
          },
          { onConflict: 'match_id' }
        )
        .select('id')
        .single();

      if (!repErr && repData) {
        savedReports += 1;
        matchToReportId.set(r.matchId!, repData.id);
        if (canApprove) {
          await supabase
            .from('matches')
            .update({
              home_score: r.homeScore,
              away_score: r.awayScore,
              status: r.isForfeit ? 'forfeit' : 'completed',
            })
            .eq('id', r.matchId!);
        }
      }
    }

    let savedEvents = 0;
    for (const ev of validEvents) {
      const reportId =
        matchToReportId.get(ev.matchId!) ??
        reports.find((r) => r.match_id === ev.matchId)?.id;
      if (!reportId) continue;

      const { error: evErr } = await supabase.from('match_events').insert({
        league_id: leagueId,
        report_id: reportId,
        match_id: ev.matchId,
        team_id: ev.teamId,
        player_id: ev.playerId,
        event_type: ev.eventType,
        minute: ev.minute,
        counts_for_match_score: ev.countsForMatchScore,
      });
      if (!evErr) savedEvents += 1;
    }

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'match_report_import',
      entityId: leagueId,
      action: 'bulk_import',
      newData: {
        file: reportImportFileName,
        savedReports,
        savedEvents,
        status: targetStatus,
      },
    });

    if (targetStatus === 'approved') {
      await syncDisciplineForLeague(leagueId, actorUserId);
    }

    setReportImportPreview(null);
    await loadData();
    setFeedback({
      type: 'success',
      text:
        targetStatus === 'approved'
          ? `Importadas ${savedReports} acta(s) aprobadas directamente y ${savedEvents} evento(s). El árbitro asignado mantiene ${refereeEditWindowHours} h para modificaciones con motivo.`
          : `Importadas ${savedReports} acta(s) enviadas a revisión y ${savedEvents} evento(s).`,
    });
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

  const baseTs = activeReport?.approved_at ?? activeReport?.submitted_at ?? activeReport?.created_at ?? null;
  const editDeadline =
    baseTs && refereeEditWindowHours > 0
      ? new Date(new Date(baseTs).getTime() + refereeEditWindowHours * 3600 * 1000)
      : null;
  const isRefereeEditWindowActive = Boolean(
    activeReport?.status === 'approved' &&
      canSubmit &&
      activeReport.referee_user_id === actorUserId &&
      editDeadline &&
      Date.now() <= editDeadline.getTime()
  );
  const canModifyApproved = canAuditEdit || isRefereeEditWindowActive;
  const isLockedApproved = activeReport?.status === 'approved' && !canModifyApproved;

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

      <div className="card form-stack">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3>
              <FileSpreadsheet size={16} /> Carga masiva de Actas, Goles y Tarjetas (Excel / CSV)
            </h3>
            <p className="muted" style={{ margin: 0 }}>
              Sube partidos con su marcador, goleadores, tarjetas amarillas/rojas e incidencias.{' '}
              {canApprove
                ? 'Con tu permiso de aprobación se cargan Aprobadadas Directamente.'
                : 'Se enviarán a la liga para su aprobación.'}
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadMatchReportsTemplateXlsx()}
            >
              <Download size={14} /> Descargar plantilla (.xlsx)
            </button>
            <label className="btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Seleccionar archivo
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={async (e: ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setReportImportFileName(file.name);
                  setFeedback(null);
                  const preview = await parseMatchReportsFile(file, {
                    tournaments,
                    matchdays,
                    teams,
                    matches,
                    players,
                    members,
                  });
                  setReportImportPreview(preview);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {reportImportPreview && (
          <div className="perm-group form-stack">
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <strong>
                Vista previa ({reportImportFileName}): {reportImportPreview.reports.length}{' '}
                acta(s) y {reportImportPreview.events.length} evento(s) —{' '}
                {reportImportPreview.totalErrors} error(es)
              </strong>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={handleConfirmReportBulkImport}
                >
                  {canApprove
                    ? 'Confirmar e Importar (Aprobado directo)'
                    : 'Confirmar y Enviar a Liga'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setReportImportPreview(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>

            {reportImportPreview.totalErrors > 0 && (
              <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#991b1b' }}>
                {reportImportPreview.reports
                  .filter((r) => r.errors.length > 0)
                  .map((r) => (
                    <li key={`mr-${r.rowNumber}`}>
                      Partido fila {r.rowNumber}: {r.errors.join(' ')}
                    </li>
                  ))}
                {reportImportPreview.events
                  .filter((ev) => ev.errors.length > 0)
                  .map((ev) => (
                    <li key={`me-${ev.rowNumber}`}>
                      Evento fila {ev.rowNumber}: {ev.errors.join(' ')}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {selectedMatch && (
        <div className="card form-stack">
          <h3>
            Acta de Partido:{' '}
            {teams.find((t) => t.id === selectedMatch.home_team_id)?.name ?? 'Local'} vs{' '}
            {teams.find((t) => t.id === selectedMatch.away_team_id)?.name ?? 'Visitante'}
          </h3>

          {activeReport?.status === 'approved' && (
            <div className="perm-group">
              <div className="row-actions">
                <Clock size={15} />
                {isRefereeEditWindowActive && editDeadline ? (
                  <span>
                    <strong>Ventana de modificación del árbitro activa</strong> hasta el{' '}
                    <strong>{editDeadline.toLocaleString()}</strong> (configurada en{' '}
                    {refereeEditWindowHours} h). Para guardar cambios debes indicar el motivo.
                  </span>
                ) : canAuditEdit ? (
                  <span>
                    <strong>Modo corrección auditada (Directiva/Admin):</strong> cualquier cambio
                    exige motivo y queda registrado con fecha y hora.
                  </span>
                ) : (
                  <span className="muted">
                    Acta aprobada y bloqueada.{' '}
                    {editDeadline
                      ? `La ventana de modificación del árbitro (${refereeEditWindowHours} h) cerró el ${editDeadline.toLocaleString()}.`
                      : `La liga configuró 0 h de edición post-aprobación.`}
                  </span>
                )}
              </div>
              {activeReport.last_edited_at && (
                <p className="muted" style={{ margin: '0.35rem 0 0 0', fontSize: '0.84rem' }}>
                  Última modificación: {new Date(activeReport.last_edited_at).toLocaleString()} —
                  Motivo: <strong>{activeReport.last_edit_reason ?? '—'}</strong>
                </p>
              )}
            </div>
          )}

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

          {activeReport?.status === 'approved' && canModifyApproved && (
            <label className="field-label">
              Motivo obligatorio de modificación (se guardará con fecha y hora exacta)
              <input
                className="field-input"
                value={auditEditReason}
                onChange={(e) => setAuditEditReason(e.target.value)}
                placeholder="Explica por qué modificas el informe aprobado"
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

            {activeReport?.status === 'approved' && canModifyApproved && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => saveReportCore('approved', auditEditReason)}
              >
                {isRefereeEditWindowActive && !canAuditEdit
                  ? 'Guardar modificación del árbitro (con motivo)'
                  : 'Guardar corrección auditada'}
              </button>
            )}

            {activeReport?.status === 'approved' && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const tour = tournaments.find((t) => t.id === selectedMatch.tournament_id);
                  const home =
                    teams.find((t) => t.id === selectedMatch.home_team_id)?.name ?? 'Local';
                  const away =
                    teams.find((t) => t.id === selectedMatch.away_team_id)?.name ?? 'Visitante';
                  generateMatchReportPdf({
                    league: {
                      short_name: tour?.name ?? 'LIPRE FUCA',
                      name: tour?.name ?? 'LIPRE FUCA',
                      primary_color: '#C8102E',
                    },
                    tournamentName: tour?.name ?? 'Torneo',
                    match: selectedMatch,
                    report: activeReport,
                    homeTeamName: home,
                    awayTeamName: away,
                    events: reportEvents,
                    players,
                  });
                }}
              >
                Descargar Acta PDF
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
                        .map((p) => {
                          const elig =
                            activeReport?.status !== 'approved'
                              ? evaluatePlayerEligibility(p.id, suspensions, fines)
                              : null;
                          return (
                            <option key={p.id} value={p.id} disabled={Boolean(elig?.blocked)}>
                              #{p.jersey_number ?? '—'} {p.first_name} {p.last_name}
                              {elig?.blocked ? ' [BLOQUEADO: sanción/multa]' : ''}
                            </option>
                          );
                        })}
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
