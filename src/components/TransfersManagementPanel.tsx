import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Send,
  Upload,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import {
  areTournamentAnnexesClosed,
  calculateTransferFeeSplit,
  DEFAULT_TRANSFER_SETTINGS,
  TRANSFER_STATUS_LABELS,
  TRANSFER_TYPE_LABELS,
  validateTransferCandidate,
} from '../lib/transferRules';
import {
  downloadTransferTemplateXlsx,
  parseTransferImportFile,
  type TransferImportPreview,
} from '../lib/transferImport';
import type {
  DisciplinaryFine,
  Match,
  Matchday,
  Player,
  PlayerSuspension,
  PlayerTransfer,
  Team,
  Tournament,
  TransferSettings,
  TransferStatus,
  TransferType,
} from '../types/database';

interface TransfersManagementPanelProps {
  leagueId: string;
  actorUserId: string;
}

export function TransfersManagementPanel({
  leagueId,
  actorUserId,
}: TransfersManagementPanelProps) {
  const [settings, setSettings] = useState<Omit<TransferSettings, 'league_id'>>(
    DEFAULT_TRANSFER_SETTINGS
  );
  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matchdays, setMatchdays] = useState<Matchday[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [fines, setFines] = useState<DisciplinaryFine[]>([]);
  const [suspensions, setSuspensions] = useState<PlayerSuspension[]>([]);
  const [transfers, setTransfers] = useState<PlayerTransfer[]>([]);

  // Form solicitud individual
  const [playerId, setPlayerId] = useState('');
  const [transferType, setTransferType] = useState<TransferType>('club_transfer');
  const [destinationTeamId, setDestinationTeamId] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [initialStatus, setInitialStatus] = useState<'draft' | 'requested' | 'pending_approval'>(
    'requested'
  );
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'paid'>('pending');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [decisionReason, setDecisionReason] = useState('');

  // Importador Excel
  const [importPreview, setImportPreview] = useState<TransferImportPreview | null>(null);
  const [importFileName, setImportFileName] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [setRes, plRes, tmRes, tRes, mdRes, mRes, fRes, sRes, trRes] = await Promise.all([
      supabase.from('transfer_settings').select('*').eq('league_id', leagueId).maybeSingle(),
      supabase.from('players').select('*').eq('league_id', leagueId).order('last_name'),
      supabase.from('teams').select('*').eq('league_id', leagueId).order('name'),
      supabase.from('tournaments').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('matchdays').select('*').eq('league_id', leagueId),
      supabase.from('matches').select('*').eq('league_id', leagueId),
      supabase.from('disciplinary_fines').select('*').eq('league_id', leagueId),
      supabase.from('player_suspensions').select('*').eq('league_id', leagueId),
      supabase
        .from('player_transfers')
        .select('*')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false }),
    ]);

    if (setRes.data) {
      const s = setRes.data as TransferSettings;
      setSettings({
        transfer_fee: Number(s.transfer_fee),
        league_share_pct: Number(s.league_share_pct),
        origin_club_share_pct: Number(s.origin_club_share_pct),
        block_after_annexes_close: s.block_after_annexes_close,
        require_solvency: s.require_solvency,
        allow_transit_only_same_club: s.allow_transit_only_same_club,
      });
    }

    const loadedT = (tRes.data as Tournament[]) ?? [];
    setPlayers((plRes.data as Player[]) ?? []);
    setTeams((tmRes.data as Team[]) ?? []);
    setTournaments(loadedT);
    setMatchdays((mdRes.data as Matchday[]) ?? []);
    setMatches((mRes.data as Match[]) ?? []);
    setFines((fRes.data as DisciplinaryFine[]) ?? []);
    setSuspensions((sRes.data as PlayerSuspension[]) ?? []);
    setTransfers((trRes.data as PlayerTransfer[]) ?? []);
    if (loadedT.length > 0 && !tournamentId) {
      setTournamentId(loadedT[0].id);
    }
  }, [leagueId, tournamentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedPlayer = players.find((p) => p.id === playerId) ?? null;
  const originTeam = selectedPlayer?.current_team_id
    ? teams.find((t) => t.id === selectedPlayer.current_team_id) ?? null
    : null;
  const destTeam = teams.find((t) => t.id === destinationTeamId) ?? null;
  const selectedTournament = tournaments.find((t) => t.id === tournamentId) ?? null;

  const liveValidation = selectedPlayer
    ? validateTransferCandidate({
        playerId: selectedPlayer.id,
        transferType,
        originTeam,
        destinationTeam: destTeam,
        tournament: selectedTournament,
        matchdays,
        matches,
        suspensions,
        fines,
        settings,
      })
    : null;

  const feeSplit = calculateTransferFeeSplit(transferType, settings);

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setFeedback(null);
    const { error } = await supabase.from('transfer_settings').upsert({
      league_id: leagueId,
      ...settings,
      updated_by: actorUserId,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'transfer_settings',
        entityId: leagueId,
        action: 'update',
        newData: settings,
      });
      setFeedback({ type: 'success', text: 'Configuración de traspasos actualizada.' });
    }
    setBusy(false);
  }

  async function handleToggleAnnexesClosed(tour: Tournament) {
    if (!supabase) return;
    setBusy(true);
    const nextClosed = !Boolean(tour.annexes_closed);
    const { error } = await supabase
      .from('tournaments')
      .update({
        annexes_closed: nextClosed,
        annexes_closed_at: nextClosed ? new Date().toISOString() : null,
      })
      .eq('id', tour.id);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'tournament_annexes',
        entityId: tour.id,
        action: nextClosed ? 'close_annexes' : 'reopen_annexes',
      });
      await loadData();
      setFeedback({
        type: 'success',
        text: nextClosed
          ? `Anexos cerrados para "${tour.name}". No se permiten más traspasos.`
          : `Anexos reabiertos para "${tour.name}".`,
      });
    }
    setBusy(false);
  }

  async function handleCreateTransfer(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !selectedPlayer || !destTeam) return;
    if (liveValidation && !liveValidation.valid) {
      setFeedback({ type: 'error', text: liveValidation.errors.join(' ') });
      return;
    }

    setBusy(true);
    setFeedback(null);

    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('player_transfers')
      .insert({
        league_id: leagueId,
        tournament_id: tournamentId || null,
        player_id: selectedPlayer.id,
        transfer_type: transferType,
        origin_team_id: originTeam?.id ?? null,
        destination_team_id: destTeam.id,
        origin_category_id: selectedPlayer.category_id ?? originTeam?.category_id ?? null,
        destination_category_id: destTeam.category_id,
        destination_division_id: destTeam.division_id,
        status: initialStatus,
        solvency_verified: liveValidation?.solvencyVerified ?? false,
        solvency_notes: liveValidation?.solvencySummary ?? null,
        fee_amount: feeSplit.feeAmount,
        league_fee_share: feeSplit.leagueShare,
        origin_club_fee_share: feeSplit.originClubShare,
        payment_status: transferType === 'same_club_transit' ? 'waived' : paymentStatus,
        payment_reference: paymentReference.trim() || null,
        requested_by: actorUserId,
        requested_at: initialStatus === 'draft' ? null : nowIso,
        notes: notes.trim() || null,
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
        entityType: 'player_transfer',
        entityId: data.id,
        action: initialStatus,
        newData: {
          player_id: selectedPlayer.id,
          transfer_type: transferType,
          destination_team_id: destTeam.id,
          fee_amount: feeSplit.feeAmount,
        },
      });
      setNotes('');
      setPaymentReference('');
      await loadData();
      setFeedback({
        type: 'success',
        text: `Traspaso registrado como "${TRANSFER_STATUS_LABELS[initialStatus]}".`,
      });
    }
    setBusy(false);
  }

  async function applyApprovedTransferEffects(tr: PlayerTransfer) {
    if (!supabase) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const dest = teams.find((t) => t.id === tr.destination_team_id);

    if (tr.transfer_type === 'club_transfer') {
      await supabase
        .from('players')
        .update({
          current_team_id: tr.destination_team_id,
          category_id: tr.destination_category_id ?? dest?.category_id ?? null,
          division_id: tr.destination_division_id ?? dest?.division_id ?? null,
        })
        .eq('id', tr.player_id);

      await supabase
        .from('player_team_history')
        .update({ end_date: todayIso })
        .eq('player_id', tr.player_id)
        .is('end_date', null);

      await supabase.from('player_team_history').insert({
        league_id: leagueId,
        player_id: tr.player_id,
        team_id: tr.destination_team_id,
        category_id: tr.destination_category_id ?? dest?.category_id ?? null,
        start_date: todayIso,
        notes: `Traspaso aprobado (${tr.fee_amount > 0 ? `$${tr.fee_amount}` : 'sin costo'})`,
      });
    } else {
      await supabase.from('player_team_history').insert({
        league_id: leagueId,
        player_id: tr.player_id,
        team_id: tr.destination_team_id,
        category_id: tr.destination_category_id ?? dest?.category_id ?? null,
        start_date: todayIso,
        notes: 'Jugador en tránsito (2 categorías del mismo club)',
      });
    }
  }

  async function handleTransitionStatus(tr: PlayerTransfer, nextStatus: TransferStatus) {
    if (!supabase) return;
    setBusy(true);
    setFeedback(null);

    if (nextStatus === 'approved') {
      const orig = tr.origin_team_id ? teams.find((t) => t.id === tr.origin_team_id) ?? null : null;
      const dest = teams.find((t) => t.id === tr.destination_team_id) ?? null;
      const tour = tr.tournament_id ? tournaments.find((t) => t.id === tr.tournament_id) ?? null : null;
      const check = validateTransferCandidate({
        playerId: tr.player_id,
        transferType: tr.transfer_type,
        originTeam: orig,
        destinationTeam: dest,
        tournament: tour,
        matchdays,
        matches,
        suspensions,
        fines,
        settings,
      });
      if (!check.valid) {
        setFeedback({ type: 'error', text: check.errors.join(' ') });
        setBusy(false);
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('player_transfers')
      .update({
        status: nextStatus,
        requested_at: nextStatus === 'requested' && !tr.requested_at ? nowIso : tr.requested_at,
        reviewed_by:
          nextStatus === 'approved' || nextStatus === 'rejected' || nextStatus === 'cancelled'
            ? actorUserId
            : tr.reviewed_by,
        reviewed_at:
          nextStatus === 'approved' || nextStatus === 'rejected' || nextStatus === 'cancelled'
            ? nowIso
            : tr.reviewed_at,
        decision_reason: decisionReason.trim() || tr.decision_reason,
      })
      .eq('id', tr.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      if (nextStatus === 'approved') {
        await applyApprovedTransferEffects(tr);
      }
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'player_transfer',
        entityId: tr.id,
        action: nextStatus,
        reason: decisionReason.trim() || undefined,
      });
      setDecisionReason('');
      await loadData();
      setFeedback({
        type: 'success',
        text: `Traspaso actualizado a "${TRANSFER_STATUS_LABELS[nextStatus]}".`,
      });
    }
    setBusy(false);
  }

  async function handleConfirmBulkImport() {
    if (!supabase || !importPreview) return;
    setBusy(true);
    setFeedback(null);

    const validRows = importPreview.rows.filter(
      (r) => r.errors.length === 0 && r.playerId && r.destinationTeamId
    );
    let inserted = 0;

    for (const r of validRows) {
      const { data: created, error } = await supabase
        .from('player_transfers')
        .insert({
          league_id: leagueId,
          tournament_id: r.tournamentId,
          player_id: r.playerId!,
          transfer_type: r.transferType,
          origin_team_id: r.originTeamId,
          destination_team_id: r.destinationTeamId!,
          origin_category_id: r.originCategoryId,
          destination_category_id: r.destinationCategoryId,
          destination_division_id: r.destinationDivisionId,
          status: r.status,
          solvency_verified: r.solvencyVerified,
          solvency_notes: r.solvencyNotes,
          fee_amount: r.feeAmount,
          league_fee_share: r.leagueShare,
          origin_club_fee_share: r.originClubShare,
          payment_status: r.transferType === 'same_club_transit' ? 'waived' : r.paymentStatus,
          payment_reference: r.paymentReference,
          requested_by: actorUserId,
          requested_at: r.status === 'draft' ? null : new Date().toISOString(),
          reviewed_by: r.status === 'approved' ? actorUserId : null,
          reviewed_at: r.status === 'approved' ? new Date().toISOString() : null,
          notes: r.notes,
          created_by: actorUserId,
        })
        .select('*')
        .single();

      if (!error && created) {
        inserted += 1;
        if (r.status === 'approved') {
          await applyApprovedTransferEffects(created as PlayerTransfer);
        }
      }
    }

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'transfer_import',
      entityId: leagueId,
      action: 'bulk_import',
      newData: { file: importFileName, inserted },
    });

    setImportPreview(null);
    await loadData();
    setFeedback({
      type: 'success',
      text: `Importación aplicada: ${inserted} traspaso(s) procesado(s).`,
    });
    setBusy(false);
  }

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="card form-stack">
        <h3>
          <ArrowLeftRight size={16} /> Traspasos, Solvencia y Cierre de Anexos (Art. 9° / TRAS-01B)
        </h3>
        <p className="muted" style={{ margin: 0 }}>
          Costo estándar entre clubes: <strong>${settings.transfer_fee.toFixed(2)}</strong> (
          {settings.league_share_pct}% liga / {settings.origin_club_share_pct}% club cedente).
          Requiere solvencia previa, aplica hasta el cierre de anexos (Jornada 1) y el jugador en
          tránsito solo opera entre 2 categorías del mismo club.
        </p>

        {tournaments.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Torneo</th>
                  <th>Estado anexos (Jornada 1)</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {tournaments.map((t) => {
                  const closed = areTournamentAnnexesClosed(t, matchdays, matches);
                  return (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.name}</strong>
                      </td>
                      <td>
                        <span className={closed ? 'badge' : 'badge-neutral'}>
                          {closed ? 'Anexos cerrados (sin traspasos)' : 'Anexos abiertos'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => handleToggleAnnexesClosed(t)}
                        >
                          <Lock size={14} />{' '}
                          {t.annexes_closed ? 'Reabrir anexos' : 'Cerrar anexos manualmente'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid-two">
        <form className="card form-stack" onSubmit={handleCreateTransfer}>
          <h4>Registrar traspaso / jugador en tránsito</h4>
          <label className="field-label">
            Jugador
            <select
              className="field-select"
              value={playerId}
              onChange={(e) => setPlayerId(e.target.value)}
              required
            >
              <option value="">Seleccionar jugador</option>
              {players.map((p) => {
                const tm = teams.find((t) => t.id === p.current_team_id);
                return (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name} ({p.document_number}) —{' '}
                    {tm?.name ?? 'Sin equipo'}
                  </option>
                );
              })}
            </select>
          </label>

          <div className="form-grid">
            <label className="field-label">
              Modalidad del movimiento
              <select
                className="field-select"
                value={transferType}
                onChange={(e) => setTransferType(e.target.value as TransferType)}
              >
                {Object.entries(TRANSFER_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Torneo (valida cierre de anexos)
              <select
                className="field-select"
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
              >
                <option value="">Sin torneo específico</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field-label">
            Equipo destino
            <select
              className="field-select"
              value={destinationTeamId}
              onChange={(e) => setDestinationTeamId(e.target.value)}
              required
            >
              <option value="">Seleccionar equipo destino</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.club_name ? `[Club: ${t.club_name}]` : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="form-grid">
            <label className="field-label">
              Estado inicial
              <select
                className="field-select"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as 'draft' | 'requested' | 'pending_approval')
                }
              >
                <option value="draft">Borrador</option>
                <option value="requested">Solicitado</option>
                <option value="pending_approval">Pendiente de aprobación</option>
              </select>
            </label>
            {transferType === 'club_transfer' && (
              <>
                <label className="field-label">
                  Pago ($ {feeSplit.feeAmount.toFixed(2)}: ${feeSplit.leagueShare} Liga / $
                  {feeSplit.originClubShare} Origen)
                  <select
                    className="field-select"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'pending' | 'paid')}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="paid">Pagado</option>
                  </select>
                </label>
                <label className="field-label">
                  Referencia pago
                  <input
                    className="field-input"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Opcional"
                  />
                </label>
              </>
            )}
          </div>

          <label className="field-label">
            Observaciones
            <input
              className="field-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {liveValidation && (
            <div className={liveValidation.valid ? 'success-banner' : 'error-banner'}>
              <strong>Solvencia:</strong> {liveValidation.solvencySummary}
              {!liveValidation.valid && (
                <ul style={{ margin: '0.35rem 0 0 0', paddingLeft: '1.1rem' }}>
                  {liveValidation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div>
            <button
              type="submit"
              className="btn-primary"
              disabled={busy || Boolean(liveValidation && !liveValidation.valid)}
            >
              Registrar solicitud
            </button>
          </div>
        </form>

        <form className="card form-stack" onSubmit={handleSaveSettings}>
          <h4>Reglas y tarifas de traspasos</h4>
          <div className="form-grid">
            <label className="field-label">
              Costo traspaso (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={settings.transfer_fee}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, transfer_fee: Number(e.target.value) || 0 }))
                }
              />
            </label>
            <label className="field-label">
              % Liga
              <input
                type="number"
                className="field-input"
                value={settings.league_share_pct}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    league_share_pct: Number(e.target.value) || 0,
                  }))
                }
              />
            </label>
            <label className="field-label">
              % Club de origen
              <input
                type="number"
                className="field-input"
                value={settings.origin_club_share_pct}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    origin_club_share_pct: Number(e.target.value) || 0,
                  }))
                }
              />
            </label>
          </div>
          <label className="field-inline">
            <input
              type="checkbox"
              checked={settings.block_after_annexes_close}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, block_after_annexes_close: e.target.checked }))
              }
            />
            Bloquear tras cierre de anexos (Jornada 1)
          </label>
          <label className="field-inline">
            <input
              type="checkbox"
              checked={settings.require_solvency}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, require_solvency: e.target.checked }))
              }
            />
            Exigir solvencia disciplinaria y económica
          </label>
          <label className="field-inline">
            <input
              type="checkbox"
              checked={settings.allow_transit_only_same_club}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, allow_transit_only_same_club: e.target.checked }))
              }
            />
            Jugador en tránsito solo entre categorías del mismo club
          </label>
          <div>
            <button type="submit" className="btn-secondary" disabled={busy}>
              Guardar configuración
            </button>
          </div>
        </form>
      </div>

      <div className="card form-stack">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <h4>Bandeja de Traspasos ({transfers.length})</h4>
          <input
            className="field-input"
            style={{ maxWidth: 280 }}
            placeholder="Motivo si se rechaza o anula..."
            value={decisionReason}
            onChange={(e) => setDecisionReason(e.target.value)}
          />
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Tipo</th>
                <th>Origen → Destino</th>
                <th>Tarifa</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((tr) => {
                const pl = players.find((p) => p.id === tr.player_id);
                const orig = teams.find((t) => t.id === tr.origin_team_id);
                const dest = teams.find((t) => t.id === tr.destination_team_id);
                return (
                  <tr key={tr.id}>
                    <td>{pl ? `${pl.first_name} ${pl.last_name}` : 'Jugador'}</td>
                    <td>
                      {tr.transfer_type === 'same_club_transit'
                        ? 'Tránsito mismo club'
                        : 'Entre clubes'}
                    </td>
                    <td>
                      {orig?.name ?? 'Sin club'} → <strong>{dest?.name ?? '—'}</strong>
                    </td>
                    <td>
                      {tr.fee_amount > 0
                        ? `$${Number(tr.fee_amount).toFixed(2)} (${tr.league_fee_share}/${tr.origin_club_fee_share})`
                        : '$0.00'}
                    </td>
                    <td>
                      <span className="badge-neutral">{TRANSFER_STATUS_LABELS[tr.status]}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        {tr.status === 'draft' && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busy}
                            onClick={() => handleTransitionStatus(tr, 'requested')}
                          >
                            <Send size={13} /> Solicitar
                          </button>
                        )}
                        {tr.status === 'requested' && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busy}
                            onClick={() => handleTransitionStatus(tr, 'pending_approval')}
                          >
                            Pasar a revisión
                          </button>
                        )}
                        {(tr.status === 'requested' || tr.status === 'pending_approval') && (
                          <>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={busy}
                              onClick={() => handleTransitionStatus(tr, 'approved')}
                            >
                              <CheckCircle2 size={13} /> Aprobar
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={busy}
                              onClick={() => handleTransitionStatus(tr, 'rejected')}
                            >
                              <XCircle size={13} /> Rechazar
                            </button>
                          </>
                        )}
                        {(tr.status === 'draft' ||
                          tr.status === 'requested' ||
                          tr.status === 'pending_approval') && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busy}
                            onClick={() => handleTransitionStatus(tr, 'cancelled')}
                          >
                            <Ban size={13} /> Anular
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {transfers.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No hay traspasos registrados todavía.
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
            <h4>
              <FileSpreadsheet size={15} /> Carga masiva de Traspasos (Excel / CSV)
            </h4>
            <p className="muted" style={{ margin: 0 }}>
              Valida solvencia, cierre de anexos y regla de mismo club antes de importar.
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadTransferTemplateXlsx()}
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
                  setImportFileName(file.name);
                  setFeedback(null);
                  const preview = await parseTransferImportFile(file, {
                    players,
                    teams,
                    tournaments,
                    matchdays,
                    matches,
                    suspensions,
                    fines,
                    settings,
                  });
                  setImportPreview(preview);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {importPreview && (
          <div className="perm-group form-stack">
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <strong>
                Vista previa ({importFileName}): {importPreview.validCount} válido(s),{' '}
                {importPreview.errorCount} error(es)
              </strong>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || importPreview.validCount === 0}
                  onClick={handleConfirmBulkImport}
                >
                  Confirmar importación válida ({importPreview.validCount})
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setImportPreview(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
            {importPreview.errorCount > 0 && (
              <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#991b1b' }}>
                {importPreview.rows
                  .filter((r) => r.errors.length > 0)
                  .map((r) => (
                    <li key={r.rowNumber}>
                      Fila {r.rowNumber}: {r.errors.join(' ')}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
