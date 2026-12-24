import type {
  Category,
  DisciplinaryFine,
  DisciplineSettings,
  FineSourceType,
  Match,
  MatchEvent,
  MatchReport,
  PlayerSuspension,
  SuspensionReasonType,
  Tournament,
} from '../types/database';

export const DEFAULT_DISCIPLINE_SETTINGS: Omit<DisciplineSettings, 'league_id'> = {
  yellow_card_fee: 1,
  second_yellow_fee: 2,
  red_card_fee: 2,
  committee_fee: 5,
  yellows_for_suspension: 3,
  second_yellow_matches: 1,
  direct_red_matches: 2,
  yellow_accumulation_matches: 1,
  allow_partial_payments: false,
  block_ineligible_in_lineup: true,
};

export const FINE_SOURCE_LABELS: Record<FineSourceType, string> = {
  yellow_card: 'Tarjeta amarilla ($1)',
  second_yellow: 'Doble amarilla ($2)',
  red_card: 'Tarjeta roja directa ($2)',
  committee: 'Comité Disciplinario ($5)',
  manual: 'Multa administrativa',
};

export const SUSPENSION_REASON_LABELS: Record<SuspensionReasonType, string> = {
  second_yellow: 'Doble amarilla (1 partido)',
  red_card: 'Roja directa (2 partidos)',
  yellow_accumulation: 'Acumulación 3 amarillas (1 partido)',
  committee: 'Resolución Comité Disciplinario',
  manual: 'Sanción administrativa',
};

export interface GeneratedFineDraft {
  league_id: string;
  tournament_id: string | null;
  match_id: string | null;
  match_event_id: string;
  player_id: string;
  team_id: string;
  source_type: FineSourceType;
  amount: number;
  notes: string;
}

export interface GeneratedSuspensionDraft {
  league_id: string;
  tournament_id: string | null;
  stage_id: string | null;
  match_id: string | null;
  match_event_id: string;
  player_id: string;
  team_id: string;
  reason_type: SuspensionReasonType;
  reason_detail: string;
  measure_unit: 'matches';
  matches_total: number;
  is_pedagogical: boolean;
  status: 'active' | 'served';
}

export interface DisciplinePlanResult {
  newFines: GeneratedFineDraft[];
  newSuspensions: GeneratedSuspensionDraft[];
  servedUpdates: Array<{
    suspensionId: string;
    newMatchesServed: number;
    newServedMatchIds: string[];
    newStatus: 'active' | 'served';
  }>;
}

export interface PlayerEligibility {
  blocked: boolean;
  reasons: string[];
  upcomingEnablementAlert: string | null;
  pendingFinesTotal: number;
  activeMatchesRemaining: number;
}

/**
 * Calcula multas y suspensiones pendientes a generar a partir de actas aprobadas,
 * respetando modo pedagógico Sub 8-10 ($0 sin suspensión), acumulación por fase y
 * cumplimiento de sanciones en partidos jugados o decididos por forfait.
 */
export function computeDisciplinePlan(params: {
  leagueId: string;
  settings: Omit<DisciplineSettings, 'league_id'>;
  tournaments: Tournament[];
  categories: Category[];
  matches: Match[];
  reports: MatchReport[];
  events: MatchEvent[];
  existingFines: DisciplinaryFine[];
  existingSuspensions: PlayerSuspension[];
}): DisciplinePlanResult {
  const {
    leagueId,
    settings,
    tournaments,
    categories,
    matches,
    reports,
    events,
    existingFines,
    existingSuspensions,
  } = params;

  const approvedReportIds = new Set(reports.filter((r) => r.status === 'approved').map((r) => r.id));
  const matchMap = new Map(matches.map((m) => [m.id, m]));
  const tournamentMap = new Map(tournaments.map((t) => [t.id, t]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const reportMap = new Map(reports.map((r) => [r.id, r]));

  const existingFineEventIds = new Set(
    existingFines.map((f) => f.match_event_id).filter((id): id is string => Boolean(id))
  );
  const existingSuspEventIds = new Set(
    existingSuspensions.map((s) => s.match_event_id).filter((id): id is string => Boolean(id))
  );

  // Ordenar eventos cronológicamente según fecha programada / aprobación del acta
  const cardEvents = events
    .filter(
      (e) =>
        approvedReportIds.has(e.report_id) &&
        Boolean(e.player_id) &&
        (e.event_type === 'yellow_card' ||
          e.event_type === 'second_yellow' ||
          e.event_type === 'red_card')
    )
    .sort((a, b) => {
      const ma = matchMap.get(a.match_id);
      const mb = matchMap.get(b.match_id);
      const ta = ma?.scheduled_at ?? reportMap.get(a.report_id)?.approved_at ?? '';
      const tb = mb?.scheduled_at ?? reportMap.get(b.report_id)?.approved_at ?? '';
      if (ta !== tb) return ta.localeCompare(tb);
      return (a.minute ?? 0) - (b.minute ?? 0);
    });

  const newFines: GeneratedFineDraft[] = [];
  const newSuspensions: GeneratedSuspensionDraft[] = [];

  // Contador de amarillas por jugador dentro de cada fase (stage_id):
  // al pasar de stage_id el conteo arranca limpio en 0.
  const yellowStreakByPlayerStage = new Map<string, number>();

  for (const ev of cardEvents) {
    const playerId = ev.player_id!;
    const match = matchMap.get(ev.match_id);
    if (!match) continue;
    const tour = tournamentMap.get(match.tournament_id);
    const cat = tour ? categoryMap.get(tour.category_id) : undefined;
    const isPedagogical = cat?.disciplinary_mode === 'pedagogical';

    if (isPedagogical) {
      // Art. 12° Sub 8-10: no genera multa económica ni suspensión punitiva
      if (
        (ev.event_type === 'second_yellow' || ev.event_type === 'red_card') &&
        !existingSuspEventIds.has(ev.id)
      ) {
        newSuspensions.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          stage_id: match.stage_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          reason_type: ev.event_type === 'second_yellow' ? 'second_yellow' : 'red_card',
          reason_detail: 'Cambio obligatorio definitivo (Categoría pedagógica Sub 8-10 — Art. 12°)',
          measure_unit: 'matches',
          matches_total: 0,
          is_pedagogical: true,
          status: 'served',
        });
        existingSuspEventIds.add(ev.id);
      }
      continue;
    }

    // Categorías Sub 12+ hasta Máster (estándar)
    if (ev.event_type === 'yellow_card') {
      if (!existingFineEventIds.has(ev.id)) {
        newFines.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          source_type: 'yellow_card',
          amount: settings.yellow_card_fee,
          notes: 'Tarjeta amarilla en acta aprobada',
        });
        existingFineEventIds.add(ev.id);
      }

      const stageKey = `${playerId}::${match.stage_id}`;
      const nextCount = (yellowStreakByPlayerStage.get(stageKey) ?? 0) + 1;

      if (nextCount >= settings.yellows_for_suspension) {
        // Se cumple la acumulación de 3 amarillas: 1 partido y se limpia contador
        yellowStreakByPlayerStage.set(stageKey, 0);
        if (!existingSuspEventIds.has(ev.id)) {
          newSuspensions.push({
            league_id: leagueId,
            tournament_id: match.tournament_id,
            stage_id: match.stage_id,
            match_id: match.id,
            match_event_id: ev.id,
            player_id: playerId,
            team_id: ev.team_id,
            reason_type: 'yellow_accumulation',
            reason_detail: `Acumulación de ${settings.yellows_for_suspension} tarjetas amarillas en fase`,
            measure_unit: 'matches',
            matches_total: settings.yellow_accumulation_matches,
            is_pedagogical: false,
            status: settings.yellow_accumulation_matches > 0 ? 'active' : 'served',
          });
          existingSuspEventIds.add(ev.id);
        }
      } else {
        yellowStreakByPlayerStage.set(stageKey, nextCount);
      }
      continue;
    }

    if (ev.event_type === 'second_yellow') {
      if (!existingFineEventIds.has(ev.id)) {
        newFines.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          source_type: 'second_yellow',
          amount: settings.second_yellow_fee,
          notes: 'Doble amarilla (expulsión) en acta aprobada',
        });
        existingFineEventIds.add(ev.id);
      }
      if (!existingSuspEventIds.has(ev.id)) {
        newSuspensions.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          stage_id: match.stage_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          reason_type: 'second_yellow',
          reason_detail: 'Doble tarjeta amarilla (Art. 12°)',
          measure_unit: 'matches',
          matches_total: settings.second_yellow_matches,
          is_pedagogical: false,
          status: settings.second_yellow_matches > 0 ? 'active' : 'served',
        });
        existingSuspEventIds.add(ev.id);
      }
      continue;
    }

    if (ev.event_type === 'red_card') {
      if (!existingFineEventIds.has(ev.id)) {
        newFines.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          source_type: 'red_card',
          amount: settings.red_card_fee,
          notes: 'Tarjeta roja directa en acta aprobada',
        });
        existingFineEventIds.add(ev.id);
      }
      if (!existingSuspEventIds.has(ev.id)) {
        newSuspensions.push({
          league_id: leagueId,
          tournament_id: match.tournament_id,
          stage_id: match.stage_id,
          match_id: match.id,
          match_event_id: ev.id,
          player_id: playerId,
          team_id: ev.team_id,
          reason_type: 'red_card',
          reason_detail: 'Tarjeta roja directa (Art. 12°)',
          measure_unit: 'matches',
          matches_total: settings.direct_red_matches,
          is_pedagogical: false,
          status: settings.direct_red_matches > 0 ? 'active' : 'served',
        });
        existingSuspEventIds.add(ev.id);
      }
    }
  }

  // Avance de fechas cumplidas (partidos completados o por forfait del equipo del sancionado)
  // Nota: incluye suspensiones en otro stage_id del mismo torneo (DISC-02B carryover).
  const completedMatches = matches
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (a.scheduled_at ?? '').localeCompare(b.scheduled_at ?? ''));

  const servedUpdates: DisciplinePlanResult['servedUpdates'] = [];

  for (const susp of existingSuspensions) {
    if (
      susp.status !== 'active' ||
      susp.is_pedagogical ||
      susp.measure_unit !== 'matches' ||
      !susp.team_id
    ) {
      continue;
    }

    const originMatch = susp.match_id ? matchMap.get(susp.match_id) : undefined;
    const originTime = originMatch?.scheduled_at ?? susp.created_at;

    const nextIds = [...(susp.served_match_ids ?? [])];
    let served = susp.matches_served;

    for (const m of completedMatches) {
      if (served >= susp.matches_total) break;
      if (susp.tournament_id && m.tournament_id !== susp.tournament_id) continue;
      if (m.id === susp.match_id) continue;
      if (m.home_team_id !== susp.team_id && m.away_team_id !== susp.team_id) continue;
      if (nextIds.includes(m.id)) continue;

      const mTime = m.scheduled_at ?? '';
      if (mTime && originTime && mTime < originTime) continue;

      nextIds.push(m.id);
      served += 1;
    }

    if (served !== susp.matches_served) {
      servedUpdates.push({
        suspensionId: susp.id,
        newMatchesServed: served,
        newServedMatchIds: nextIds,
        newStatus: served >= susp.matches_total ? 'served' : 'active',
      });
    }
  }

  return { newFines, newSuspensions, servedUpdates };
}

/**
 * Evalúa habilitación para jugar según suspensiones activas y multas impagas (DISC-06).
 * Si está suspendido o tiene multa impaga, se bloquea y se muestra alerta hasta pagar.
 */
export function evaluatePlayerEligibility(
  playerId: string,
  suspensions: PlayerSuspension[],
  fines: DisciplinaryFine[],
  todayIso: string = new Date().toISOString().slice(0, 10)
): PlayerEligibility {
  const activeSusps = suspensions.filter(
    (s) =>
      s.player_id === playerId &&
      s.status === 'active' &&
      !s.is_pedagogical &&
      ((s.measure_unit === 'matches' && s.matches_served < s.matches_total) ||
        (s.measure_unit === 'until_date' && (!s.end_date || s.end_date >= todayIso)))
  );

  const pendingFines = fines.filter(
    (f) => f.player_id === playerId && f.status === 'pending' && Number(f.amount) > 0
  );

  const pendingFinesTotal = pendingFines.reduce((sum, f) => sum + Number(f.amount), 0);
  const activeMatchesRemaining = activeSusps.reduce(
    (max, s) =>
      s.measure_unit === 'matches' ? Math.max(max, s.matches_total - s.matches_served) : max,
    0
  );

  const reasons: string[] = [];
  for (const s of activeSusps) {
    if (s.measure_unit === 'matches') {
      reasons.push(
        `Suspendido (${s.matches_total - s.matches_served} juego(s) restante(s)): ${s.reason_detail}`
      );
    } else {
      reasons.push(`Suspendido hasta ${s.end_date ?? 'resolución'}: ${s.reason_detail}`);
    }
  }
  if (pendingFinesTotal > 0) {
    reasons.push(`Multa pendiente de pago ($${pendingFinesTotal.toFixed(2)})`);
  }

  let upcomingEnablementAlert: string | null = null;
  if (activeMatchesRemaining === 1) {
    upcomingEnablementAlert =
      pendingFinesTotal > 0
        ? `Próxima habilitación: falta 1 partido y pagar $${pendingFinesTotal.toFixed(2)} de multa.`
        : 'Próxima habilitación: queda 1 partido de suspensión por cumplir.';
  } else if (activeMatchesRemaining === 0 && activeSusps.length === 0 && pendingFinesTotal > 0) {
    upcomingEnablementAlert = `Próxima habilitación: pendiente pagar $${pendingFinesTotal.toFixed(2)} para quedar habilitado.`;
  }

  return {
    blocked: reasons.length > 0,
    reasons,
    upcomingEnablementAlert,
    pendingFinesTotal,
    activeMatchesRemaining,
  };
}
