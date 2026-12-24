import { useCallback, useEffect, useState } from 'react';
import { Award, DollarSign, QrCode, ShieldAlert, UserCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { generatePlayerCarnetPdf } from '../lib/carnetPdf';
import { evaluatePlayerEligibility, FINE_SOURCE_LABELS, SUSPENSION_REASON_LABELS } from '../lib/disciplineEngine';
import { PLAYER_SPORT_STATUS_LABELS } from '../lib/playerImport';
import { TRANSFER_STATUS_LABELS } from '../lib/transferRules';
import type {
  Category,
  DisciplinaryFine,
  Division,
  League,
  MatchEvent,
  Player,
  PlayerSuspension,
  PlayerTeamHistory,
  PlayerTransfer,
  Team,
} from '../types/database';

interface PlayerPortalPanelProps {
  league: League;
  userId: string;
}

export function PlayerPortalPanel({ league, userId }: PlayerPortalPanelProps) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<Team | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [division, setDivision] = useState<Division | null>(null);
  const [history, setHistory] = useState<PlayerTeamHistory[]>([]);
  const [fines, setFines] = useState<DisciplinaryFine[]>([]);
  const [suspensions, setSuspensions] = useState<PlayerSuspension[]>([]);
  const [transfers, setTransfers] = useState<PlayerTransfer[]>([]);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [teamsMap, setTeamsMap] = useState<Map<string, string>>(new Map());

  const loadPortal = useCallback(async () => {
    if (!supabase || !league.id || !userId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const { data: playerRow } = await supabase
      .from('players')
      .select('*')
      .eq('league_id', league.id)
      .eq('user_id', userId)
      .maybeSingle();

    const p = (playerRow as Player | null) ?? null;
    setPlayer(p);

    if (!p) {
      setLoading(false);
      return;
    }

    const [tmRes, catRes, divRes, histRes, fRes, sRes, trRes, evRes] = await Promise.all([
      supabase.from('teams').select('*').eq('league_id', league.id),
      p.category_id
        ? supabase.from('categories').select('*').eq('id', p.category_id).maybeSingle()
        : Promise.resolve({ data: null }),
      p.division_id
        ? supabase.from('divisions').select('*').eq('id', p.division_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('player_team_history')
        .select('*, teams(name), categories(name)')
        .eq('player_id', p.id)
        .order('start_date', { ascending: false }),
      supabase
        .from('disciplinary_fines')
        .select('*')
        .eq('player_id', p.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('player_suspensions')
        .select('*')
        .eq('player_id', p.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('player_transfers')
        .select('*')
        .eq('player_id', p.id)
        .order('created_at', { ascending: false }),
      supabase.from('match_events').select('*').eq('player_id', p.id),
    ]);

    const allTeams = (tmRes.data as Team[]) ?? [];
    setTeamsMap(new Map(allTeams.map((t) => [t.id, t.name])));
    setTeam(allTeams.find((t) => t.id === p.current_team_id) ?? null);
    setCategory((catRes.data as Category | null) ?? null);
    setDivision((divRes.data as Division | null) ?? null);
    setHistory((histRes.data as unknown as PlayerTeamHistory[]) ?? []);
    setFines((fRes.data as DisciplinaryFine[]) ?? []);
    setSuspensions((sRes.data as PlayerSuspension[]) ?? []);
    setTransfers((trRes.data as PlayerTransfer[]) ?? []);
    setEvents((evRes.data as MatchEvent[]) ?? []);
    setLoading(false);
  }, [league.id, userId]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Cargando Portal del Jugador...</p>
      </div>
    );
  }

  if (!player) {
    return (
      <div className="card">
        <h3>
          <UserCheck size={16} /> Portal del Jugador
        </h3>
        <p className="muted">
          Tu cuenta aún no está vinculada a una ficha de jugador en {league.short_name}. Solicita
          al administrador de la liga vincular tu usuario en <strong>Jugadores y Carnets</strong>.
        </p>
      </div>
    );
  }

  const eligibility = evaluatePlayerEligibility(player.id, suspensions, fines);
  const goalsCount = events.filter((e) => e.event_type === 'goal').length;
  const yellowsCount = events.filter((e) => e.event_type === 'yellow_card').length;
  const redsCount = events.filter(
    (e) => e.event_type === 'red_card' || e.event_type === 'second_yellow'
  ).length;

  return (
    <div className="form-stack">
      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div className="brand-block">
            <div className="logo-placeholder" style={{ width: 64, height: 64 }}>
              {player.photo_url ? (
                <img src={player.photo_url} alt={`${player.first_name} ${player.last_name}`} />
              ) : (
                <span>
                  {player.first_name.slice(0, 1)}
                  {player.last_name.slice(0, 1)}
                </span>
              )}
            </div>
            <div>
              <span className="badge">
                {PLAYER_SPORT_STATUS_LABELS[player.sport_status]} — {player.registration_number}
              </span>
              <h3 style={{ margin: '0.35rem 0 0.15rem 0' }}>
                {player.first_name} {player.last_name}
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                {team?.name ?? 'Sin equipo'} | {category?.name ?? '—'}
                {division ? ` (${division.name})` : ''} | Dorsal #{player.jersey_number ?? '—'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              generatePlayerCarnetPdf({
                player,
                league,
                teamName: team?.name ?? null,
                categoryName: category?.name ?? null,
                divisionName: division?.name ?? null,
              })
            }
          >
            <QrCode size={15} /> Descargar Carnet PDF
          </button>
        </div>

        {eligibility.blocked && (
          <div className="error-banner" style={{ marginTop: '0.85rem' }}>
            <strong>No habilitado para jugar:</strong> {eligibility.reasons.join(' | ')}
          </div>
        )}
        {eligibility.upcomingEnablementAlert && (
          <div className="badge" style={{ marginTop: '0.6rem' }}>
            {eligibility.upcomingEnablementAlert}
          </div>
        )}
      </div>

      <div className="grid-two">
        <div className="card form-stack">
          <h4>
            <Award size={15} /> Mis Estadísticas Personales (solo lectura)
          </h4>
          <div className="form-grid">
            <div className="perm-group">
              <div className="muted">Goles</div>
              <strong style={{ fontSize: '1.3rem' }}>{goalsCount}</strong>
            </div>
            <div className="perm-group">
              <div className="muted">Amarillas</div>
              <strong style={{ fontSize: '1.3rem' }}>{yellowsCount}</strong>
            </div>
            <div className="perm-group">
              <div className="muted">Rojas / Doble</div>
              <strong style={{ fontSize: '1.3rem' }}>{redsCount}</strong>
            </div>
          </div>

          <h4>Historial de Equipos</h4>
          {history.length === 0 ? (
            <p className="muted">Sin historial registrado.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {history.map((h) => (
                <li key={h.id}>
                  <strong>{h.teams?.name ?? 'Equipo'}</strong> ({h.start_date}
                  {h.end_date ? ` → ${h.end_date}` : ' → Actual'}) — {h.notes}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card form-stack">
          <h4>
            <DollarSign size={15} /> Mis Multas y Estado Financiero (JUG-02B)
          </h4>
          {fines.length === 0 ? (
            <p className="muted">Sin multas registradas.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Concepto</th>
                    <th>Monto</th>
                    <th>Estado</th>
                    <th>Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {fines.map((f) => (
                    <tr key={f.id}>
                      <td>{FINE_SOURCE_LABELS[f.source_type]}</td>
                      <td>${Number(f.amount).toFixed(2)}</td>
                      <td>
                        <span className={f.status === 'pending' ? 'badge' : 'badge-neutral'}>
                          {f.status === 'pending'
                            ? 'Pendiente'
                            : f.status === 'paid'
                              ? 'Pagada'
                              : 'Exonerada'}
                        </span>
                      </td>
                      <td>{f.payment_reference ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h4>
            <ShieldAlert size={15} /> Mis Sanciones y Traspasos
          </h4>
          {suspensions.length === 0 && transfers.length === 0 ? (
            <p className="muted">Sin sanciones ni traspasos registrados.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {suspensions.map((s) => (
                <li key={s.id}>
                  {SUSPENSION_REASON_LABELS[s.reason_type]} — {s.reason_detail} (
                  {s.is_pedagogical
                    ? 'Pedagógica'
                    : s.measure_unit === 'matches'
                      ? `${s.matches_served}/${s.matches_total} juego(s)`
                      : `Hasta ${s.end_date ?? '—'}`}{' '}
                  — {s.status})
                </li>
              ))}
              {transfers.map((tr) => (
                <li key={tr.id}>
                  Traspaso: {teamsMap.get(tr.origin_team_id ?? '') ?? 'Origen'} →{' '}
                  <strong>{teamsMap.get(tr.destination_team_id) ?? 'Destino'}</strong> [
                  {TRANSFER_STATUS_LABELS[tr.status]}]
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
