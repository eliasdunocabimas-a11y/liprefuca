import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Download,
  FileSpreadsheet,
  Gavel,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import {
  DEFAULT_DISCIPLINE_SETTINGS,
  evaluatePlayerEligibility,
  FINE_SOURCE_LABELS,
  SUSPENSION_REASON_LABELS,
} from '../lib/disciplineEngine';
import {
  downloadDisciplineTemplateXlsx,
  parseDisciplineImportFile,
  type DisciplineImportPreview,
} from '../lib/disciplineImport';
import { syncDisciplineForLeague } from '../lib/disciplineService';
import type {
  DisciplinaryFine,
  DisciplineSettings,
  FinePaymentLog,
  FineSourceType,
  Player,
  PlayerSuspension,
  Team,
  Tournament,
} from '../types/database';

interface DisciplineAndPaymentsPanelProps {
  leagueId: string;
  actorUserId: string;
  canManageDiscipline: boolean;
  canConfirmPayments: boolean;
}

export function DisciplineAndPaymentsPanel({
  leagueId,
  actorUserId,
  canManageDiscipline,
  canConfirmPayments,
}: DisciplineAndPaymentsPanelProps) {
  const [settings, setSettings] = useState<Omit<DisciplineSettings, 'league_id'>>(
    DEFAULT_DISCIPLINE_SETTINGS
  );
  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [fines, setFines] = useState<DisciplinaryFine[]>([]);
  const [suspensions, setSuspensions] = useState<PlayerSuspension[]>([]);
  const [paymentLogs, setPaymentLogs] = useState<FinePaymentLog[]>([]);

  // Form multa manual / Comité
  const [finePlayerId, setFinePlayerId] = useState('');
  const [fineTournamentId, setFineTournamentId] = useState('');
  const [fineSource, setFineSource] = useState<FineSourceType>('committee');
  const [fineAmount, setFineAmount] = useState('5');
  const [fineNotes, setFineNotes] = useState('');

  // Form sanción Comité
  const [suspPlayerId, setSuspPlayerId] = useState('');
  const [suspTournamentId, setSuspTournamentId] = useState('');
  const [suspMeasure, setSuspMeasure] = useState<'matches' | 'until_date'>('matches');
  const [suspMatches, setSuspMatches] = useState('2');
  const [suspEndDate, setSuspEndDate] = useState('');
  const [suspDetail, setSuspDetail] = useState('');

  // Pago completo de multa
  const [payingFine, setPayingFine] = useState<DisciplinaryFine | null>(null);
  const [payMethod, setPayMethod] = useState('Pago Móvil');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payReceiptFile, setPayReceiptFile] = useState<File | null>(null);

  // Importador Excel
  const [importPreview, setImportPreview] = useState<DisciplineImportPreview | null>(null);
  const [importFileName, setImportFileName] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [setRes, plRes, tmRes, tourRes, fRes, sRes, logRes] = await Promise.all([
      supabase.from('discipline_settings').select('*').eq('league_id', leagueId).maybeSingle(),
      supabase.from('players').select('*').eq('league_id', leagueId).order('last_name'),
      supabase.from('teams').select('*').eq('league_id', leagueId).order('name'),
      supabase.from('tournaments').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('disciplinary_fines').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('player_suspensions').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('fine_payment_logs').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }).limit(30),
    ]);

    if (setRes.data) {
      const s = setRes.data as DisciplineSettings;
      setSettings({
        yellow_card_fee: Number(s.yellow_card_fee),
        second_yellow_fee: Number(s.second_yellow_fee),
        red_card_fee: Number(s.red_card_fee),
        committee_fee: Number(s.committee_fee),
        yellows_for_suspension: s.yellows_for_suspension,
        second_yellow_matches: s.second_yellow_matches,
        direct_red_matches: s.direct_red_matches,
        yellow_accumulation_matches: s.yellow_accumulation_matches,
        allow_partial_payments: s.allow_partial_payments,
        block_ineligible_in_lineup: s.block_ineligible_in_lineup,
      });
    }
    setPlayers((plRes.data as Player[]) ?? []);
    setTeams((tmRes.data as Team[]) ?? []);
    setTournaments((tourRes.data as Tournament[]) ?? []);
    setFines((fRes.data as DisciplinaryFine[]) ?? []);
    setSuspensions((sRes.data as PlayerSuspension[]) ?? []);
    setPaymentLogs((logRes.data as FinePaymentLog[]) ?? []);
  }, [leagueId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageDiscipline) return;
    setBusy(true);
    setFeedback(null);

    const { error } = await supabase.from('discipline_settings').upsert({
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
        entityType: 'discipline_settings',
        entityId: leagueId,
        action: 'update',
        newData: settings,
      });
      setFeedback({ type: 'success', text: 'Tarifas y parámetros disciplinarios guardados.' });
    }
    setBusy(false);
  }

  async function handleSyncFromReports() {
    setBusy(true);
    setFeedback(null);
    const res = await syncDisciplineForLeague(leagueId, actorUserId);
    await loadData();
    setFeedback({
      type: 'success',
      text: `Sincronización completa: ${res.finesCreated} multa(s) nueva(s), ${res.suspensionsCreated} sanción(es) generada(s) y ${res.suspensionsUpdated} cumplimiento(s) actualizado(s).`,
    });
    setBusy(false);
  }

  async function handleCreateManualFine(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !finePlayerId) return;
    setBusy(true);
    setFeedback(null);

    const player = players.find((p) => p.id === finePlayerId);
    const amount = Number(fineAmount) || 0;

    const { data: created, error } = await supabase
      .from('disciplinary_fines')
      .insert({
        league_id: leagueId,
        tournament_id: fineTournamentId || null,
        player_id: finePlayerId,
        team_id: player?.current_team_id ?? null,
        source_type: fineSource,
        amount,
        status: amount > 0 ? 'pending' : 'paid',
        notes: fineNotes.trim() || null,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (created) {
      await supabase.from('fine_payment_logs').insert({
        league_id: leagueId,
        fine_id: created.id,
        player_id: finePlayerId,
        team_id: player?.current_team_id ?? null,
        action: 'charge',
        amount,
        notes: fineNotes.trim() || 'Cargo manual / Comité Disciplinario',
        actor_user_id: actorUserId,
      });
      setFineNotes('');
      await loadData();
      setFeedback({ type: 'success', text: 'Multa registrada y estado del jugador actualizado.' });
    }
    setBusy(false);
  }

  async function handleCreateSuspension(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !suspPlayerId || !canManageDiscipline) return;
    setBusy(true);
    setFeedback(null);

    const player = players.find((p) => p.id === suspPlayerId);
    const { error } = await supabase.from('player_suspensions').insert({
      league_id: leagueId,
      tournament_id: suspTournamentId || null,
      player_id: suspPlayerId,
      team_id: player?.current_team_id ?? null,
      reason_type: 'committee',
      reason_detail: suspDetail.trim() || 'Resolución Comité Disciplinario',
      measure_unit: suspMeasure,
      matches_total: suspMeasure === 'matches' ? Math.max(1, Number(suspMatches) || 1) : 0,
      end_date: suspMeasure === 'until_date' ? suspEndDate || null : null,
      status: 'active',
      created_by: actorUserId,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      setSuspDetail('');
      await loadData();
      setFeedback({ type: 'success', text: 'Sanción disciplinaria registrada y jugador bloqueado.' });
    }
    setBusy(false);
  }

  async function handleConfirmFullPayment(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !payingFine || !canConfirmPayments) return;
    setBusy(true);
    setFeedback(null);

    let receiptPath: string | null = null;
    if (payReceiptFile) {
      const ext = payReceiptFile.name.split('.').pop()?.toLowerCase() ?? 'jpg';
      const path = `${leagueId}/fines/${payingFine.id}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('payment-receipts')
        .upload(path, payReceiptFile, { upsert: true, contentType: payReceiptFile.type });
      if (upErr) {
        setFeedback({ type: 'error', text: `Error subiendo comprobante: ${upErr.message}` });
        setBusy(false);
        return;
      }
      receiptPath = path;
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('disciplinary_fines')
      .update({
        status: 'paid',
        paid_at: nowIso,
        payment_method: payMethod,
        payment_reference: payRef.trim() || null,
        receipt_path: receiptPath,
        confirmed_by: actorUserId,
      })
      .eq('id', payingFine.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await supabase.from('fine_payment_logs').insert({
        league_id: leagueId,
        fine_id: payingFine.id,
        player_id: payingFine.player_id,
        team_id: payingFine.team_id,
        action: 'full_payment',
        amount: payingFine.amount,
        payment_method: payMethod,
        payment_reference: payRef.trim() || null,
        receipt_path: receiptPath,
        notes: payNotes.trim() || 'Pago completo confirmado',
        actor_user_id: actorUserId,
      });
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'disciplinary_fine',
        entityId: payingFine.id,
        action: 'full_payment',
        newData: { amount: payingFine.amount, method: payMethod, reference: payRef.trim() },
      });
      setPayingFine(null);
      setPayRef('');
      setPayNotes('');
      setPayReceiptFile(null);
      await loadData();
      setFeedback({
        type: 'success',
        text: 'Pago completo confirmado. Habilitación del jugador actualizada automáticamente.',
      });
    }
    setBusy(false);
  }

  async function handleOpenReceipt(path: string) {
    if (!supabase) return;
    const { data, error } = await supabase.storage
      .from('payment-receipts')
      .createSignedUrl(path, 120);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data?.signedUrl) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function handleLiftSuspension(susp: PlayerSuspension) {
    if (!supabase || !canManageDiscipline) return;
    setBusy(true);
    const { error } = await supabase
      .from('player_suspensions')
      .update({ status: 'lifted' })
      .eq('id', susp.id);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await loadData();
      setFeedback({ type: 'success', text: 'Sanción levantada administrativamente.' });
    }
    setBusy(false);
  }

  async function handleConfirmBulkImport() {
    if (!supabase || !importPreview) return;
    setBusy(true);
    setFeedback(null);

    let finesInserted = 0;
    for (const f of importPreview.fines.filter((r) => r.errors.length === 0 && r.playerId)) {
      const { data: ins, error } = await supabase
        .from('disciplinary_fines')
        .insert({
          league_id: leagueId,
          tournament_id: f.tournamentId,
          player_id: f.playerId,
          team_id: f.teamId,
          source_type: f.sourceType,
          amount: f.amount,
          status: f.status,
          paid_at: f.status === 'paid' ? new Date().toISOString() : null,
          payment_reference: f.paymentReference,
          confirmed_by: f.status === 'paid' ? actorUserId : null,
          notes: f.notes,
          created_by: actorUserId,
        })
        .select('id')
        .single();
      if (!error && ins) {
        finesInserted += 1;
        await supabase.from('fine_payment_logs').insert({
          league_id: leagueId,
          fine_id: ins.id,
          player_id: f.playerId,
          team_id: f.teamId,
          action: f.status === 'paid' ? 'full_payment' : 'charge',
          amount: f.amount,
          payment_reference: f.paymentReference,
          notes: f.notes ?? 'Carga masiva Excel',
          actor_user_id: actorUserId,
        });
      }
    }

    let suspsInserted = 0;
    if (canManageDiscipline) {
      for (const s of importPreview.suspensions.filter((r) => r.errors.length === 0 && r.playerId)) {
        const { error } = await supabase.from('player_suspensions').insert({
          league_id: leagueId,
          tournament_id: s.tournamentId,
          player_id: s.playerId!,
          team_id: s.teamId,
          reason_type: s.reasonType,
          reason_detail: s.reasonDetail,
          measure_unit: s.measureUnit,
          matches_total: s.matchesTotal,
          end_date: s.endDate,
          status: 'active',
          created_by: actorUserId,
        });
        if (!error) suspsInserted += 1;
      }
    }

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'discipline_import',
      entityId: leagueId,
      action: 'bulk_import',
      newData: { file: importFileName, finesInserted, suspsInserted },
    });

    setImportPreview(null);
    await loadData();
    setFeedback({
      type: 'success',
      text: `Importación aplicada: ${finesInserted} multa(s) y ${suspsInserted} sanción(es).`,
    });
    setBusy(false);
  }

  const blockedPlayers = players
    .map((p) => ({
      player: p,
      eligibility: evaluatePlayerEligibility(p.id, suspensions, fines),
    }))
    .filter((entry) => entry.eligibility.blocked);

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="card form-stack">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3>
              <Gavel size={16} /> Disciplina, Tarjetas, Multas y Habilitación
            </h3>
            <p className="muted" style={{ margin: 0 }}>
              Tarifas vigentes: Amarilla ${settings.yellow_card_fee}, Doble amarilla $
              {settings.second_yellow_fee} ({settings.second_yellow_matches} juego), Roja directa $
              {settings.red_card_fee} ({settings.direct_red_matches} juegos), Comité $
              {settings.committee_fee}. Sub 8–10 pedagógico sin multa económica (Art. 12°).
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={handleSyncFromReports}
          >
            <RefreshCw size={14} /> Sincronizar actas aprobadas
          </button>
        </div>

        {blockedPlayers.length > 0 && (
          <div className="perm-group">
            <h4 style={{ color: '#991b1b' }}>
              <ShieldAlert size={15} /> Jugadores Bloqueados para Jugar ({blockedPlayers.length})
            </h4>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Jugador</th>
                    <th>Equipo</th>
                    <th>Motivo de bloqueo</th>
                    <th>Alerta habilitación</th>
                  </tr>
                </thead>
                <tbody>
                  {blockedPlayers.map(({ player, eligibility }) => {
                    const team = teams.find((t) => t.id === player.current_team_id);
                    return (
                      <tr key={player.id}>
                        <td>
                          <strong>
                            {player.first_name} {player.last_name}
                          </strong>
                        </td>
                        <td>{team?.name ?? 'Sin equipo'}</td>
                        <td>{eligibility.reasons.join(' | ')}</td>
                        <td>
                          {eligibility.upcomingEnablementAlert ? (
                            <span className="badge">{eligibility.upcomingEnablementAlert}</span>
                          ) : (
                            'En sanción'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {canManageDiscipline && (
        <form className="card form-stack" onSubmit={handleSaveSettings}>
          <h4>Configuración reglamentaria y tarifas por liga</h4>
          <div className="form-grid">
            <label className="field-label">
              Multa amarilla (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={settings.yellow_card_fee}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, yellow_card_fee: Number(e.target.value) || 0 }))
                }
              />
            </label>
            <label className="field-label">
              Multa doble amarilla (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={settings.second_yellow_fee}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    second_yellow_fee: Number(e.target.value) || 0,
                  }))
                }
              />
            </label>
            <label className="field-label">
              Multa roja directa (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={settings.red_card_fee}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, red_card_fee: Number(e.target.value) || 0 }))
                }
              />
            </label>
            <label className="field-label">
              Multa Comité Disciplinario (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={settings.committee_fee}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, committee_fee: Number(e.target.value) || 0 }))
                }
              />
            </label>
            <label className="field-label">
              Amarillas para suspensión
              <input
                type="number"
                className="field-input"
                value={settings.yellows_for_suspension}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    yellows_for_suspension: Math.max(1, Number(e.target.value) || 3),
                  }))
                }
              />
            </label>
            <label className="field-label">
              Juegos suspensión roja directa
              <input
                type="number"
                className="field-input"
                value={settings.direct_red_matches}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    direct_red_matches: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
              />
            </label>
          </div>
          <div className="row-actions">
            <label className="field-inline">
              <input
                type="checkbox"
                checked={settings.block_ineligible_in_lineup}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, block_ineligible_in_lineup: e.target.checked }))
                }
              />
              Bloquear alineación/acta si el jugador está suspendido o tiene multa impaga
            </label>
            <button type="submit" className="btn-secondary" disabled={busy}>
              Guardar tarifas
            </button>
          </div>
        </form>
      )}

      <div className="grid-two">
        <form className="card form-stack" onSubmit={handleCreateManualFine}>
          <h4>
            <DollarSign size={15} /> Registrar multa manual / Comité ($5)
          </h4>
          <label className="field-label">
            Jugador
            <select
              className="field-select"
              value={finePlayerId}
              onChange={(e) => setFinePlayerId(e.target.value)}
              required
            >
              <option value="">Seleccionar jugador</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.first_name} {p.last_name} ({p.document_number})
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            <label className="field-label">
              Concepto
              <select
                className="field-select"
                value={fineSource}
                onChange={(e) => setFineSource(e.target.value as FineSourceType)}
              >
                <option value="committee">Comité Disciplinario ($5)</option>
                <option value="manual">Multa administrativa</option>
                <option value="yellow_card">Tarjeta amarilla ($1)</option>
                <option value="second_yellow">Doble amarilla ($2)</option>
                <option value="red_card">Tarjeta roja ($2)</option>
              </select>
            </label>
            <label className="field-label">
              Monto completo (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={fineAmount}
                onChange={(e) => setFineAmount(e.target.value)}
                required
              />
            </label>
          </div>
          <label className="field-label">
            Torneo (opcional)
            <select
              className="field-select"
              value={fineTournamentId}
              onChange={(e) => setFineTournamentId(e.target.value)}
            >
              <option value="">Sin torneo específico</option>
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Motivo / Resolución
            <input
              className="field-input"
              value={fineNotes}
              onChange={(e) => setFineNotes(e.target.value)}
              placeholder="Ej. Resolución Comité Jornada 4"
            />
          </label>
          <div>
            <button type="submit" className="btn-primary" disabled={busy}>
              Registrar multa
            </button>
          </div>
        </form>

        {canManageDiscipline && (
          <form className="card form-stack" onSubmit={handleCreateSuspension}>
            <h4>
              <AlertTriangle size={15} /> Registrar suspensión del Comité Disciplinario
            </h4>
            <label className="field-label">
              Jugador
              <select
                className="field-select"
                value={suspPlayerId}
                onChange={(e) => setSuspPlayerId(e.target.value)}
                required
              >
                <option value="">Seleccionar jugador</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name} ({p.document_number})
                  </option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label className="field-label">
                Tipo de duración
                <select
                  className="field-select"
                  value={suspMeasure}
                  onChange={(e) => setSuspMeasure(e.target.value as 'matches' | 'until_date')}
                >
                  <option value="matches">Por cantidad de partidos</option>
                  <option value="until_date">Hasta fecha calendario</option>
                </select>
              </label>
              {suspMeasure === 'matches' ? (
                <label className="field-label">
                  Partidos de suspensión
                  <input
                    type="number"
                    min={1}
                    className="field-input"
                    value={suspMatches}
                    onChange={(e) => setSuspMatches(e.target.value)}
                    required
                  />
                </label>
              ) : (
                <label className="field-label">
                  Vigente hasta
                  <input
                    type="date"
                    className="field-input"
                    value={suspEndDate}
                    onChange={(e) => setSuspEndDate(e.target.value)}
                    required
                  />
                </label>
              )}
            </div>
            <label className="field-label">
              Torneo (opcional)
              <select
                className="field-select"
                value={suspTournamentId}
                onChange={(e) => setSuspTournamentId(e.target.value)}
              >
                <option value="">Toda la liga</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Motivo / Artículo aplicado
              <input
                className="field-input"
                value={suspDetail}
                onChange={(e) => setSuspDetail(e.target.value)}
                required
                placeholder="Ej. Agresión física — Comité Art. 12°"
              />
            </label>
            <div>
              <button type="submit" className="btn-primary" disabled={busy}>
                Registrar suspensión
              </button>
            </div>
          </form>
        )}
      </div>

      {payingFine && canConfirmPayments && (
        <form className="card form-stack" onSubmit={handleConfirmFullPayment}>
          <h4>Confirmar Pago Completo de Multa (${Number(payingFine.amount).toFixed(2)})</h4>
          <p className="muted" style={{ margin: 0 }}>
            Según reglamento LIPRE FUCA, solo se acepta pago completo antes del partido.
          </p>
          <div className="form-grid">
            <label className="field-label">
              Método de pago
              <select
                className="field-select"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
              >
                <option value="Pago Móvil">Pago Móvil</option>
                <option value="Efectivo USD">Efectivo USD</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Zelle">Zelle</option>
              </select>
            </label>
            <label className="field-label">
              Referencia / Nro comprobante
              <input
                className="field-input"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Ej. PM-482910"
              />
            </label>
            <label className="field-label">
              Comprobante digital (opcional)
              <input
                type="file"
                accept="image/*,.pdf"
                className="field-input"
                onChange={(e) => setPayReceiptFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="field-label">
              Observación
              <input
                className="field-input"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
              />
            </label>
          </div>
          <div className="row-actions">
            <button type="submit" className="btn-primary" disabled={busy}>
              <CheckCircle2 size={14} /> Confirmar pago completo
            </button>
            <button type="button" className="btn-secondary" onClick={() => setPayingFine(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="card form-stack">
        <h4>Registro de Multas y Pagos</h4>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Equipo</th>
                <th>Concepto</th>
                <th>Monto</th>
                <th>Estado</th>
                <th>Comprobante</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {fines.map((f) => {
                const pl = players.find((p) => p.id === f.player_id);
                const tm = teams.find((t) => t.id === f.team_id);
                return (
                  <tr key={f.id}>
                    <td>{pl ? `${pl.first_name} ${pl.last_name}` : '—'}</td>
                    <td>{tm?.name ?? '—'}</td>
                    <td>{FINE_SOURCE_LABELS[f.source_type]}</td>
                    <td>${Number(f.amount).toFixed(2)}</td>
                    <td>
                      <span className={f.status === 'pending' ? 'badge' : 'badge-neutral'}>
                        {f.status === 'pending'
                          ? 'Pendiente'
                          : f.status === 'paid'
                            ? `Pagada (${f.payment_method ?? ''})`
                            : 'Exonerada'}
                      </span>
                    </td>
                    <td>
                      {f.receipt_path ? (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleOpenReceipt(f.receipt_path!)}
                        >
                          Ver comprobante
                        </button>
                      ) : (
                        f.payment_reference ?? '—'
                      )}
                    </td>
                    <td>
                      {f.status === 'pending' && canConfirmPayments && (
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => setPayingFine(f)}
                        >
                          Pagar completo
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {fines.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">
                    No hay multas registradas todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card form-stack">
        <h4>Suspensiones y Cumplimiento de Fechas</h4>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Tipo</th>
                <th>Motivo</th>
                <th>Cumplimiento</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {suspensions.map((s) => {
                const pl = players.find((p) => p.id === s.player_id);
                return (
                  <tr key={s.id}>
                    <td>{pl ? `${pl.first_name} ${pl.last_name}` : '—'}</td>
                    <td>{SUSPENSION_REASON_LABELS[s.reason_type]}</td>
                    <td>{s.reason_detail}</td>
                    <td>
                      {s.is_pedagogical
                        ? 'Pedagógica (sin fechas)'
                        : s.measure_unit === 'matches'
                          ? `${s.matches_served} / ${s.matches_total} partido(s)`
                          : `Hasta ${s.end_date ?? '—'}`}
                    </td>
                    <td>
                      <span className={s.status === 'active' ? 'badge' : 'badge-neutral'}>
                        {s.status === 'active'
                          ? 'Activa'
                          : s.status === 'served'
                            ? 'Cumplida'
                            : 'Levantada'}
                      </span>
                    </td>
                    <td>
                      {s.status === 'active' && canManageDiscipline && (
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => handleLiftSuspension(s)}
                        >
                          Levantar sanción
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {suspensions.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No hay suspensiones registradas todavía.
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
              <FileSpreadsheet size={15} /> Carga masiva de Multas y Suspensiones (Excel / CSV)
            </h4>
            <p className="muted" style={{ margin: 0 }}>
              Importa sanciones del Comité o multas históricas con vista previa.
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadDisciplineTemplateXlsx()}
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
                  const preview = await parseDisciplineImportFile(file, {
                    players,
                    teams,
                    tournaments,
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
                Vista previa ({importFileName}): {importPreview.fines.length} multa(s),{' '}
                {importPreview.suspensions.length} sanción(es) — {importPreview.totalErrors} error(es)
              </strong>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={handleConfirmBulkImport}
                >
                  Confirmar importación válida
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
          </div>
        )}
      </div>

      {paymentLogs.length > 0 && (
        <div className="card">
          <h4>Historial reciente de cargos y pagos</h4>
          <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
            {paymentLogs.map((log) => {
              const pl = players.find((p) => p.id === log.player_id);
              return (
                <li key={log.id}>
                  {new Date(log.created_at).toLocaleString()} —{' '}
                  <strong>{pl ? `${pl.first_name} ${pl.last_name}` : 'Jugador'}</strong> —{' '}
                  {log.action} (${Number(log.amount).toFixed(2)}){' '}
                  {log.payment_reference ? `[Ref: ${log.payment_reference}]` : ''}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
