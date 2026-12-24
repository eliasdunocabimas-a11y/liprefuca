import { supabase } from './supabase';
import { computeDisciplinePlan, DEFAULT_DISCIPLINE_SETTINGS } from './disciplineEngine';
import type {
  Category,
  DisciplinaryFine,
  DisciplineSettings,
  Match,
  MatchEvent,
  MatchReport,
  PlayerSuspension,
  Tournament,
} from '../types/database';

/**
 * Sincroniza multas, suspensiones, partidos cumplidos (incluidos forfaits)
 * y habilitaciones a partir de las actas aprobadas de la liga.
 */
export async function syncDisciplineForLeague(
  leagueId: string,
  actorUserId: string
): Promise<{ finesCreated: number; suspensionsCreated: number; suspensionsUpdated: number }> {
  if (!supabase || !leagueId) {
    return { finesCreated: 0, suspensionsCreated: 0, suspensionsUpdated: 0 };
  }

  const [setRes, tRes, catRes, mRes, repRes, evRes, fRes, sRes] = await Promise.all([
    supabase.from('discipline_settings').select('*').eq('league_id', leagueId).maybeSingle(),
    supabase.from('tournaments').select('*').eq('league_id', leagueId),
    supabase.from('categories').select('*').eq('league_id', leagueId),
    supabase.from('matches').select('*').eq('league_id', leagueId),
    supabase.from('match_reports').select('*').eq('league_id', leagueId).eq('status', 'approved'),
    supabase.from('match_events').select('*').eq('league_id', leagueId),
    supabase.from('disciplinary_fines').select('*').eq('league_id', leagueId),
    supabase.from('player_suspensions').select('*').eq('league_id', leagueId),
  ]);

  const settings = (setRes.data as DisciplineSettings | null) ?? DEFAULT_DISCIPLINE_SETTINGS;
  const plan = computeDisciplinePlan({
    leagueId,
    settings,
    tournaments: (tRes.data as Tournament[]) ?? [],
    categories: (catRes.data as Category[]) ?? [],
    matches: (mRes.data as Match[]) ?? [],
    reports: (repRes.data as MatchReport[]) ?? [],
    events: (evRes.data as MatchEvent[]) ?? [],
    existingFines: (fRes.data as DisciplinaryFine[]) ?? [],
    existingSuspensions: (sRes.data as PlayerSuspension[]) ?? [],
  });

  let finesCreated = 0;
  for (const fine of plan.newFines) {
    const { data: insertedFine, error } = await supabase
      .from('disciplinary_fines')
      .upsert(
        {
          ...fine,
          status: fine.amount > 0 ? 'pending' : 'paid',
          created_by: actorUserId,
        },
        { onConflict: 'match_event_id' }
      )
      .select('id')
      .single();

    if (!error && insertedFine) {
      finesCreated += 1;
      await supabase.from('fine_payment_logs').insert({
        league_id: leagueId,
        fine_id: insertedFine.id,
        player_id: fine.player_id,
        team_id: fine.team_id,
        action: 'charge',
        amount: fine.amount,
        notes: fine.notes,
        actor_user_id: actorUserId,
      });
    }
  }

  let suspensionsCreated = 0;
  for (const susp of plan.newSuspensions) {
    const { error } = await supabase
      .from('player_suspensions')
      .upsert(
        {
          ...susp,
          matches_served: 0,
          served_match_ids: [],
          created_by: actorUserId,
        },
        { onConflict: 'match_event_id' }
      );
    if (!error) suspensionsCreated += 1;
  }

  // Si se acaban de crear suspensiones nuevas, recalcular si ya hay partidos completados posteriores
  let suspensionsUpdated = 0;
  for (const upd of plan.servedUpdates) {
    const { error } = await supabase
      .from('player_suspensions')
      .update({
        matches_served: upd.newMatchesServed,
        served_match_ids: upd.newServedMatchIds,
        status: upd.newStatus,
      })
      .eq('id', upd.suspensionId);
    if (!error) suspensionsUpdated += 1;
  }

  return { finesCreated, suspensionsCreated, suspensionsUpdated };
}
