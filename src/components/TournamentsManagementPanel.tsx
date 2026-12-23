import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Calendar, Download, FileSpreadsheet, History, Plus, RefreshCw, Trophy, Upload, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import {
  downloadScheduleTemplateXlsx,
  parseScheduleImportFile,
  type ScheduleImportPreview,
} from '../lib/scheduleImport';
import {
  generateRoundRobinFixture,
  MATCH_STATUS_LABELS,
  STAGE_TYPE_LABELS,
  TOURNAMENT_FORMAT_LABELS,
  TOURNAMENT_STATUS_LABELS,
} from '../lib/scheduleGenerator';
import type {
  Category,
  Division,
  LeagueMemberRecord,
  Match,
  Matchday,
  MatchScheduleHistory,
  MatchStatus,
  Season,
  SportsModality,
  StageType,
  Team,
  Tournament,
  TournamentFormat,
  TournamentStage,
  TournamentStatus,
  TournamentTeam,
} from '../types/database';

interface TournamentsManagementPanelProps {
  leagueId: string;
  actorUserId: string;
}

export function TournamentsManagementPanel({
  leagueId,
  actorUserId,
}: TournamentsManagementPanelProps) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [modalities, setModalities] = useState<SportsModality[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [referees, setReferees] = useState<LeagueMemberRecord[]>([]);

  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [tournamentTeams, setTournamentTeams] = useState<TournamentTeam[]>([]);
  const [stages, setStages] = useState<TournamentStage[]>([]);
  const [matchdays, setMatchdays] = useState<Matchday[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [scheduleHistory, setScheduleHistory] = useState<MatchScheduleHistory[]>([]);

  // Form crear torneo
  const [tName, setTName] = useState('');
  const [tSeasonId, setTSeasonId] = useState('');
  const [tModalityId, setTModalityId] = useState('');
  const [tCategoryId, setTCategoryId] = useState('');
  const [tDivisionId, setTDivisionId] = useState('');
  const [tFormat, setTFormat] = useState<TournamentFormat>('groups_knockout');
  const [tHomeAway, setTHomeAway] = useState(false);
  const [tStatus, setTStatus] = useState<TournamentStatus>('active');

  // Form agregar equipo a torneo
  const [enrollTeamId, setEnrollTeamId] = useState('');
  const [enrollGroup, setEnrollGroup] = useState('Único');

  // Form fase
  const [stageName, setStageName] = useState('Fase de Grupos');
  const [stageType, setStageType] = useState<StageType>('groups');
  const [stageHomeAway, setStageHomeAway] = useState(false);

  // Form jornada + partido
  const [selectedStageId, setSelectedStageId] = useState('');
  const [mdName, setMdName] = useState('');
  const [mdNumber, setMdNumber] = useState('1');
  const [mdDate, setMdDate] = useState('');

  const [matchdayId, setMatchdayId] = useState('');
  const [homeTeamId, setHomeTeamId] = useState('');
  const [awayTeamId, setAwayTeamId] = useState('');
  const [legNumber, setLegNumber] = useState<1 | 2>(1);
  const [scheduledAt, setScheduledAt] = useState('');
  const [venue, setVenue] = useState('');
  const [refereeUserId, setRefereeUserId] = useState('');

  // Reprogramar / suspender partido
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editStatus, setEditStatus] = useState<MatchStatus>('scheduled');
  const [editReason, setEditReason] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [scheduleImportPreview, setScheduleImportPreview] = useState<ScheduleImportPreview | null>(null);
  const [scheduleImportFileName, setScheduleImportFileName] = useState('');

  const loadBase = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [tRes, seaRes, modRes, catRes, divRes, teamRes, memRes] = await Promise.all([
      supabase.from('tournaments').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('seasons').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('sports_modalities').select('*').eq('league_id', leagueId).eq('is_active', true).order('name'),
      supabase.from('categories').select('*').eq('league_id', leagueId).eq('is_active', true).order('sort_order'),
      supabase.from('divisions').select('*').eq('league_id', leagueId).eq('is_active', true).order('sort_order'),
      supabase.from('teams').select('*').eq('league_id', leagueId).order('name'),
      supabase
        .from('league_members')
        .select('id, league_id, user_id, role_id, status, user_profiles(id, full_name, email), roles(id, name, slug)')
        .eq('league_id', leagueId)
        .eq('status', 'active'),
    ]);

    const loadedT = (tRes.data as Tournament[]) ?? [];
    const loadedSea = (seaRes.data as Season[]) ?? [];
    const loadedMod = (modRes.data as SportsModality[]) ?? [];

    setTournaments(loadedT);
    setSeasons(loadedSea);
    setModalities(loadedMod);
    setCategories((catRes.data as Category[]) ?? []);
    setDivisions((divRes.data as Division[]) ?? []);
    setTeams((teamRes.data as Team[]) ?? []);
    setReferees((memRes.data as unknown as LeagueMemberRecord[]) ?? []);

    if (loadedT.length > 0 && !loadedT.some((t) => t.id === selectedTournamentId)) {
      setSelectedTournamentId(loadedT[0].id);
    }
    if (loadedSea.length > 0 && !tSeasonId) {
      setTSeasonId((loadedSea.find((s) => s.is_current) ?? loadedSea[0]).id);
    }
    if (loadedMod.length > 0 && !tModalityId) {
      setTModalityId(loadedMod[0].id);
    }
  }, [leagueId, selectedTournamentId, tSeasonId, tModalityId]);

  const loadTournamentDetails = useCallback(async () => {
    if (!supabase || !selectedTournamentId) {
      setTournamentTeams([]);
      setStages([]);
      setMatchdays([]);
      setMatches([]);
      setScheduleHistory([]);
      return;
    }

    const [ttRes, stRes, mdRes, mRes, histRes] = await Promise.all([
      supabase.from('tournament_teams').select('*').eq('tournament_id', selectedTournamentId),
      supabase.from('tournament_stages').select('*').eq('tournament_id', selectedTournamentId).order('sort_order'),
      supabase.from('matchdays').select('*').eq('tournament_id', selectedTournamentId).order('matchday_number'),
      supabase.from('matches').select('*').eq('tournament_id', selectedTournamentId).order('scheduled_at', { ascending: true }),
      supabase
        .from('match_schedule_history')
        .select('*')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const loadedStages = (stRes.data as TournamentStage[]) ?? [];
    const loadedMds = (mdRes.data as Matchday[]) ?? [];

    setTournamentTeams((ttRes.data as TournamentTeam[]) ?? []);
    setStages(loadedStages);
    setMatchdays(loadedMds);
    setMatches((mRes.data as Match[]) ?? []);
    setScheduleHistory((histRes.data as MatchScheduleHistory[]) ?? []);

    if (loadedStages.length > 0 && !loadedStages.some((s) => s.id === selectedStageId)) {
      setSelectedStageId(loadedStages[0].id);
    }
    if (loadedMds.length > 0 && !loadedMds.some((m) => m.id === matchdayId)) {
      setMatchdayId(loadedMds[0].id);
    }
  }, [leagueId, selectedTournamentId, selectedStageId, matchdayId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  useEffect(() => {
    loadTournamentDetails();
  }, [loadTournamentDetails]);

  const categoriesForMod = categories.filter((c) => c.modality_id === tModalityId);
  const effectiveCategoryId =
    categoriesForMod.some((c) => c.id === tCategoryId)
      ? tCategoryId
      : categoriesForMod[0]?.id ?? '';
  const divisionsForCat = divisions.filter((d) => d.category_id === effectiveCategoryId);
  const effectiveDivisionId =
    divisionsForCat.some((d) => d.id === tDivisionId)
      ? tDivisionId
      : divisionsForCat[0]?.id ?? '';

  const activeTournament = tournaments.find((t) => t.id === selectedTournamentId) ?? null;

  const eligibleTeams = activeTournament
    ? teams.filter(
        (tm) =>
          tm.category_id === activeTournament.category_id &&
          (!activeTournament.division_id || tm.division_id === activeTournament.division_id) &&
          !tournamentTeams.some((tt) => tt.team_id === tm.id)
      )
    : [];

  const enrolledTeamObjects = tournamentTeams
    .map((tt) => ({
      tt,
      team: teams.find((t) => t.id === tt.team_id),
    }))
    .filter((item): item is { tt: TournamentTeam; team: Team } => Boolean(item.team));

  async function handleCreateTournament(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !tSeasonId || !tModalityId || !effectiveCategoryId) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(tName);
    const { data, error } = await supabase
      .from('tournaments')
      .insert({
        league_id: leagueId,
        season_id: tSeasonId,
        modality_id: tModalityId,
        category_id: effectiveCategoryId,
        division_id: effectiveDivisionId || null,
        name: tName.trim(),
        slug,
        format: tFormat,
        is_home_and_away: tHomeAway,
        status: tStatus,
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
        entityType: 'tournament',
        entityId: data.id,
        action: 'create',
        newData: { name: tName.trim(), format: tFormat },
      });
      setTName('');
      await loadBase();
      setSelectedTournamentId(data.id);
      setFeedback({ type: 'success', text: 'Torneo creado. Ahora inscribe equipos y crea fases.' });
    }
    setBusy(false);
  }

  async function handleEnrollTeam(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !activeTournament) return;
    const teamToAdd = enrollTeamId || eligibleTeams[0]?.id;
    if (!teamToAdd) return;

    setBusy(true);
    const { error } = await supabase.from('tournament_teams').insert({
      league_id: leagueId,
      tournament_id: activeTournament.id,
      team_id: teamToAdd,
      group_name: enrollGroup.trim() || 'Único',
      status: 'active',
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      setEnrollTeamId('');
      await loadTournamentDetails();
      setFeedback({ type: 'success', text: 'Equipo inscrito en el torneo.' });
    }
    setBusy(false);
  }

  async function handleCreateStage(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !activeTournament) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('tournament_stages')
      .insert({
        league_id: leagueId,
        tournament_id: activeTournament.id,
        name: stageName.trim(),
        stage_type: stageType,
        is_home_and_away: stageHomeAway,
        sort_order: stages.length + 1,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      setSelectedStageId(data.id);
      await loadTournamentDetails();
      setFeedback({ type: 'success', text: 'Fase creada.' });
    }
    setBusy(false);
  }

  async function handleGenerateRoundRobin() {
    if (!supabase || !activeTournament || !selectedStageId) return;
    const stage = stages.find((s) => s.id === selectedStageId);
    if (!stage) return;

    const groups = new Map<string, string[]>();
    for (const { tt } of enrolledTeamObjects) {
      if (tt.status !== 'active') continue;
      if (!groups.has(tt.group_name)) groups.set(tt.group_name, []);
      groups.get(tt.group_name)!.push(tt.team_id);
    }

    const useHomeAway = stage.is_home_and_away || activeTournament.is_home_and_away;
    const allGenerated: Array<{ group: string; roundNumber: number; legNumber: 1 | 2; homeTeamId: string; awayTeamId: string }> = [];

    for (const [groupName, teamIds] of groups.entries()) {
      const fixture = generateRoundRobinFixture(teamIds, useHomeAway);
      for (const f of fixture) {
        allGenerated.push({ group: groupName, ...f });
      }
    }

    if (allGenerated.length === 0) {
      setFeedback({ type: 'error', text: 'Inscribe al menos 2 equipos activos para generar fixture.' });
      return;
    }

    setBusy(true);
    setFeedback(null);

    const maxRound = Math.max(...allGenerated.map((m) => m.roundNumber));
    const existingNumbers = new Set(matchdays.filter((m) => m.stage_id === stage.id).map((m) => m.matchday_number));

    const matchdayIdByRound = new Map<number, string>();
    for (const md of matchdays.filter((m) => m.stage_id === stage.id)) {
      matchdayIdByRound.set(md.matchday_number, md.id);
    }

    for (let r = 1; r <= maxRound; r += 1) {
      if (!existingNumbers.has(r)) {
        const { data: mdData, error: mdErr } = await supabase
          .from('matchdays')
          .insert({
            league_id: leagueId,
            tournament_id: activeTournament.id,
            stage_id: stage.id,
            name: `Jornada ${r}`,
            matchday_number: r,
          })
          .select('id')
          .single();
        if (mdErr || !mdData) {
          setFeedback({ type: 'error', text: mdErr?.message ?? 'Error creando jornada' });
          setBusy(false);
          return;
        }
        matchdayIdByRound.set(r, mdData.id);
      }
    }

    const matchPayloads = allGenerated.map((m) => ({
      league_id: leagueId,
      tournament_id: activeTournament.id,
      stage_id: stage.id,
      matchday_id: matchdayIdByRound.get(m.roundNumber)!,
      home_team_id: m.homeTeamId,
      away_team_id: m.awayTeamId,
      leg_number: m.legNumber,
      status: 'scheduled' as MatchStatus,
      created_by: actorUserId,
    }));

    const { error: matchErr } = await supabase.from('matches').insert(matchPayloads);
    if (matchErr) {
      setFeedback({ type: 'error', text: matchErr.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'tournament_fixture',
        entityId: stage.id,
        action: 'generate_fixture',
        newData: { matches_created: matchPayloads.length },
      });
      await loadTournamentDetails();
      setFeedback({
        type: 'success',
        text: `Calendario generado: ${matchPayloads.length} partido(s) programado(s).`,
      });
    }
    setBusy(false);
  }

  async function handleCreateMatchday(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !activeTournament || !selectedStageId) return;
    setBusy(true);
    const num = Number(mdNumber) || 1;
    const { data, error } = await supabase
      .from('matchdays')
      .insert({
        league_id: leagueId,
        tournament_id: activeTournament.id,
        stage_id: selectedStageId,
        name: mdName.trim() || `Jornada ${num}`,
        matchday_number: num,
        start_date: mdDate || null,
      })
      .select('id')
      .single();
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      setMatchdayId(data.id);
      setMdName('');
      await loadTournamentDetails();
      setFeedback({ type: 'success', text: 'Jornada agregada.' });
    }
    setBusy(false);
  }

  async function handleCreateMatch(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !activeTournament || !selectedStageId || !matchdayId || !homeTeamId || !awayTeamId) {
      return;
    }
    if (homeTeamId === awayTeamId) {
      setFeedback({ type: 'error', text: 'El equipo local y visitante deben ser distintos.' });
      return;
    }

    setBusy(true);
    const { data, error } = await supabase
      .from('matches')
      .insert({
        league_id: leagueId,
        tournament_id: activeTournament.id,
        stage_id: selectedStageId,
        matchday_id: matchdayId,
        home_team_id: homeTeamId,
        away_team_id: awayTeamId,
        leg_number: legNumber,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        venue: venue.trim() || null,
        referee_user_id: refereeUserId || null,
        status: 'scheduled',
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
        entityType: 'match',
        entityId: data.id,
        action: 'create',
        newData: { venue: venue.trim() || null, scheduled_at: scheduledAt || null },
      });
      setVenue('');
      setScheduledAt('');
      await loadTournamentDetails();
      setFeedback({ type: 'success', text: 'Partido programado.' });
    }
    setBusy(false);
  }

  function openReschedule(match: Match) {
    setEditingMatch(match);
    setEditScheduledAt(match.scheduled_at ? match.scheduled_at.slice(0, 16) : '');
    setEditVenue(match.venue ?? '');
    setEditStatus(match.status);
    setEditReason(match.status_reason ?? '');
  }

  async function handleSaveReschedule(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !editingMatch) return;
    setBusy(true);
    const { error } = await supabase
      .from('matches')
      .update({
        scheduled_at: editScheduledAt ? new Date(editScheduledAt).toISOString() : null,
        venue: editVenue.trim() || null,
        status: editStatus,
        status_reason: editReason.trim() || null,
      })
      .eq('id', editingMatch.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      setEditingMatch(null);
      await loadTournamentDetails();
      setFeedback({
        type: 'success',
        text: 'Programación/estado del partido actualizado y registrado en historial.',
      });
    }
    setBusy(false);
  }

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <form className="card form-stack" onSubmit={handleCreateTournament}>
        <h3>
          <Trophy size={16} /> Crear Torneo
        </h3>
        <div className="form-grid">
          <label className="field-label">
            Nombre del torneo
            <input
              className="field-input"
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              placeholder="Ej. Apertura Libre Primera 2025"
              required
            />
          </label>
          <label className="field-label">
            Temporada
            <select
              className="field-select"
              value={tSeasonId}
              onChange={(e) => setTSeasonId(e.target.value)}
              required
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Modalidad
            <select
              className="field-select"
              value={tModalityId}
              onChange={(e) => setTModalityId(e.target.value)}
              required
            >
              {modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Categoría
            <select
              className="field-select"
              value={effectiveCategoryId}
              onChange={(e) => setTCategoryId(e.target.value)}
              required
            >
              {categoriesForMod.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            División
            <select
              className="field-select"
              value={effectiveDivisionId}
              onChange={(e) => setTDivisionId(e.target.value)}
            >
              {divisionsForCat.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Formato
            <select
              className="field-select"
              value={tFormat}
              onChange={(e) => setTFormat(e.target.value as TournamentFormat)}
            >
              {Object.entries(TOURNAMENT_FORMAT_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Estado
            <select
              className="field-select"
              value={tStatus}
              onChange={(e) => setTStatus(e.target.value as TournamentStatus)}
            >
              {Object.entries(TOURNAMENT_STATUS_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-inline" style={{ alignSelf: 'end', paddingBottom: '0.45rem' }}>
            <input
              type="checkbox"
              checked={tHomeAway}
              onChange={(e) => setTHomeAway(e.target.checked)}
            />
            Partidos de ida y vuelta
          </label>
        </div>
        <div>
          <button type="submit" className="btn-primary" disabled={busy}>
            <Plus size={15} /> Crear torneo
          </button>
        </div>
      </form>

      {tournaments.length > 0 && (
        <div className="card form-stack">
          <div className="row-actions" style={{ justifyContent: 'space-between' }}>
            <h3>Gestionar Torneo</h3>
            <select
              className="field-select"
              value={selectedTournamentId}
              onChange={(e) => setSelectedTournamentId(e.target.value)}
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({TOURNAMENT_STATUS_LABELS[t.status]})
                </option>
              ))}
            </select>
          </div>

          {activeTournament && (
            <div className="grid-two">
              <div className="perm-group form-stack">
                <h4>
                  <Users size={15} /> Equipos participantes ({enrolledTeamObjects.length})
                </h4>
                <form className="form-grid" onSubmit={handleEnrollTeam}>
                  <label className="field-label">
                    Equipo de la categoría
                    <select
                      className="field-select"
                      value={enrollTeamId || eligibleTeams[0]?.id || ''}
                      onChange={(e) => setEnrollTeamId(e.target.value)}
                    >
                      {eligibleTeams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          {tm.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    Grupo
                    <input
                      className="field-input"
                      value={enrollGroup}
                      onChange={(e) => setEnrollGroup(e.target.value)}
                      placeholder="Grupo A / Único"
                    />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button
                      type="submit"
                      className="btn-secondary"
                      disabled={busy || eligibleTeams.length === 0}
                    >
                      Inscribir equipo
                    </button>
                  </div>
                </form>

                <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                  {enrolledTeamObjects.map(({ tt, team }) => (
                    <li key={tt.id}>
                      <strong>{team.name}</strong> — {tt.group_name}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="perm-group form-stack">
                <h4>
                  <Calendar size={15} /> Fases del torneo ({stages.length})
                </h4>
                <form className="form-grid" onSubmit={handleCreateStage}>
                  <label className="field-label">
                    Nombre fase
                    <input
                      className="field-input"
                      value={stageName}
                      onChange={(e) => setStageName(e.target.value)}
                      required
                    />
                  </label>
                  <label className="field-label">
                    Tipo
                    <select
                      className="field-select"
                      value={stageType}
                      onChange={(e) => setStageType(e.target.value as StageType)}
                    >
                      {Object.entries(STAGE_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-inline" style={{ alignSelf: 'end', paddingBottom: '0.45rem' }}>
                    <input
                      type="checkbox"
                      checked={stageHomeAway}
                      onChange={(e) => setStageHomeAway(e.target.checked)}
                    />
                    Ida y vuelta
                  </label>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button type="submit" className="btn-secondary" disabled={busy}>
                      Agregar fase
                    </button>
                  </div>
                </form>

                <div className="row-actions">
                  <select
                    className="field-select"
                    value={selectedStageId}
                    onChange={(e) => setSelectedStageId(e.target.value)}
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({STAGE_TYPE_LABELS[s.stage_type]})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy || !selectedStageId || enrolledTeamObjects.length < 2}
                    onClick={handleGenerateRoundRobin}
                  >
                    <RefreshCw size={14} /> Generar calendario automático
                  </button>
                </div>
              </div>
            </div>
          )}

          {selectedStageId && (
            <div className="form-stack">
              <div className="grid-two">
                <form className="perm-group form-stack" onSubmit={handleCreateMatchday}>
                  <h4>Crear jornada manual</h4>
                  <div className="form-grid">
                    <label className="field-label">
                      Nombre
                      <input
                        className="field-input"
                        value={mdName}
                        onChange={(e) => setMdName(e.target.value)}
                        placeholder="Ej. Jornada 1"
                      />
                    </label>
                    <label className="field-label">
                      N.° jornada
                      <input
                        type="number"
                        className="field-input"
                        value={mdNumber}
                        onChange={(e) => setMdNumber(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Fecha inicio
                      <input
                        type="date"
                        className="field-input"
                        value={mdDate}
                        onChange={(e) => setMdDate(e.target.value)}
                      />
                    </label>
                  </div>
                  <div>
                    <button type="submit" className="btn-secondary" disabled={busy}>
                      Agregar jornada
                    </button>
                  </div>
                </form>

                <form className="perm-group form-stack" onSubmit={handleCreateMatch}>
                  <h4>Programar partido manual</h4>
                  <div className="form-grid">
                    <label className="field-label">
                      Jornada
                      <select
                        className="field-select"
                        value={matchdayId}
                        onChange={(e) => setMatchdayId(e.target.value)}
                        required
                      >
                        {matchdays
                          .filter((md) => md.stage_id === selectedStageId)
                          .map((md) => (
                            <option key={md.id} value={md.id}>
                              {md.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Local
                      <select
                        className="field-select"
                        value={homeTeamId}
                        onChange={(e) => setHomeTeamId(e.target.value)}
                        required
                      >
                        <option value="">Seleccionar</option>
                        {enrolledTeamObjects.map(({ team }) => (
                          <option key={team.id} value={team.id}>
                            {team.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Visitante
                      <select
                        className="field-select"
                        value={awayTeamId}
                        onChange={(e) => setAwayTeamId(e.target.value)}
                        required
                      >
                        <option value="">Seleccionar</option>
                        {enrolledTeamObjects.map(({ team }) => (
                          <option key={team.id} value={team.id}>
                            {team.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Fecha y hora
                      <input
                        type="datetime-local"
                        className="field-input"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Cancha
                      <input
                        className="field-input"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="Ej. Campo Principal"
                      />
                    </label>
                    <label className="field-label">
                      Vuelta
                      <select
                        className="field-select"
                        value={legNumber}
                        onChange={(e) => setLegNumber(Number(e.target.value) as 1 | 2)}
                      >
                        <option value={1}>Ida</option>
                        <option value={2}>Vuelta</option>
                      </select>
                    </label>
                    <label className="field-label">
                      Árbitro asignado
                      <select
                        className="field-select"
                        value={refereeUserId}
                        onChange={(e) => setRefereeUserId(e.target.value)}
                      >
                        <option value="">Sin asignar</option>
                        {referees.map((r) => (
                          <option key={r.user_id} value={r.user_id}>
                            {r.user_profiles?.full_name ?? r.user_profiles?.email ?? r.user_id} (
                            {r.roles?.name})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div>
                    <button type="submit" className="btn-primary" disabled={busy}>
                      Programar partido
                    </button>
                  </div>
                </form>
              </div>

              {editingMatch && (
                <form className="card form-stack" onSubmit={handleSaveReschedule}>
                  <h4>Reprogramar / Actualizar estado del encuentro</h4>
                  <div className="form-grid">
                    <label className="field-label">
                      Nueva fecha y hora
                      <input
                        type="datetime-local"
                        className="field-input"
                        value={editScheduledAt}
                        onChange={(e) => setEditScheduledAt(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Cancha
                      <input
                        className="field-input"
                        value={editVenue}
                        onChange={(e) => setEditVenue(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Estado
                      <select
                        className="field-select"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as MatchStatus)}
                      >
                        {Object.entries(MATCH_STATUS_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Motivo del cambio / suspensión / aplazamiento
                      <input
                        className="field-input"
                        value={editReason}
                        onChange={(e) => setEditReason(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <div className="row-actions">
                    <button type="submit" className="btn-primary" disabled={busy}>
                      Guardar cambio
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditingMatch(null)}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Jornada</th>
                      <th>Encuentro</th>
                      <th>Fecha / Hora</th>
                      <th>Cancha</th>
                      <th>Estado</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches.map((m) => {
                      const md = matchdays.find((d) => d.id === m.matchday_id);
                      const home = teams.find((t) => t.id === m.home_team_id);
                      const away = teams.find((t) => t.id === m.away_team_id);
                      return (
                        <tr key={m.id}>
                          <td>{md?.name ?? '—'}</td>
                          <td>
                            <strong>{home?.name ?? 'Local'}</strong> vs{' '}
                            <strong>{away?.name ?? 'Visitante'}</strong>{' '}
                            {m.leg_number === 2 ? '(Vuelta)' : ''}
                          </td>
                          <td>
                            {m.scheduled_at
                              ? new Date(m.scheduled_at).toLocaleString()
                              : 'Por definir'}
                          </td>
                          <td>{m.venue ?? 'Por definir'}</td>
                          <td>
                            <span className="badge-neutral">{MATCH_STATUS_LABELS[m.status]}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => openReschedule(m)}
                            >
                              Reprogramar / Estado
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {matches.length === 0 && (
                      <tr>
                        <td colSpan={6} className="muted">
                          No hay partidos programados todavía en este torneo.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {scheduleHistory.length > 0 && (
                <div className="perm-group">
                  <h4>
                    <History size={14} /> Historial reciente de reprogramaciones y estados
                  </h4>
                  <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                    {scheduleHistory.map((h) => (
                      <li key={h.id}>
                        {new Date(h.created_at).toLocaleString()} — Estado: {h.old_status} →{' '}
                        {h.new_status} | Cancha: {h.old_venue ?? '—'} → {h.new_venue ?? '—'} | Motivo:{' '}
                        {h.reason ?? '—'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="perm-group form-stack">
                <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <h4 style={{ margin: 0 }}>
                      <FileSpreadsheet size={15} /> Carga masiva de Calendario, Partidos y Árbitros (Excel / CSV)
                    </h4>
                    <p className="muted" style={{ margin: '0.2rem 0 0 0' }}>
                      Importa jornadas, partidos, fechas/horas, canchas y árbitro asignado en lote
                      para este torneo.
                    </p>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => downloadScheduleTemplateXlsx()}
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
                          setScheduleImportFileName(file.name);
                          setFeedback(null);
                          const preview = await parseScheduleImportFile(file, teams, referees);
                          setScheduleImportPreview(preview);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                {scheduleImportPreview && (
                  <div className="form-stack">
                    <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                      <strong>
                        Vista previa ({scheduleImportFileName}): {scheduleImportPreview.validCount}{' '}
                        partido(s) válido(s), {scheduleImportPreview.errorCount} error(es)
                      </strong>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={busy || scheduleImportPreview.validCount === 0}
                          onClick={async () => {
                            if (!supabase || !selectedTournamentId || !scheduleImportPreview) return;
                            setBusy(true);
                            setFeedback(null);

                            const validRows = scheduleImportPreview.rows.filter(
                              (r) => r.errors.length === 0 && r.homeTeamId && r.awayTeamId
                            );

                            const stageCache = new Map(
                              stages.map((s) => [s.name.trim().toLowerCase(), s.id])
                            );
                            const matchdayCache = new Map(
                              matchdays.map((md) => [
                                `${md.stage_id}::${md.matchday_number}`,
                                md.id,
                              ])
                            );
                            const enrolledTeamIds = new Set(tournamentTeams.map((tt) => tt.team_id));

                            let insertedMatches = 0;

                            for (const row of validRows) {
                              let stageId = stageCache.get(row.stageName.trim().toLowerCase());
                              if (!stageId) {
                                const { data: stData } = await supabase
                                  .from('tournament_stages')
                                  .insert({
                                    league_id: leagueId,
                                    tournament_id: selectedTournamentId,
                                    name: row.stageName,
                                    stage_type: 'groups',
                                    sort_order: stageCache.size + 1,
                                  })
                                  .select('id')
                                  .single();
                                if (stData) {
                                  stageId = stData.id;
                                  stageCache.set(row.stageName.trim().toLowerCase(), stData.id);
                                }
                              }
                              if (!stageId) continue;

                              for (const teamId of [row.homeTeamId!, row.awayTeamId!]) {
                                if (!enrolledTeamIds.has(teamId)) {
                                  await supabase.from('tournament_teams').insert({
                                    league_id: leagueId,
                                    tournament_id: selectedTournamentId,
                                    team_id: teamId,
                                    group_name: row.groupName || 'Único',
                                  });
                                  enrolledTeamIds.add(teamId);
                                }
                              }

                              const mdKey = `${stageId}::${row.matchdayNumber}`;
                              let mdId = matchdayCache.get(mdKey);
                              if (!mdId) {
                                const { data: mdData } = await supabase
                                  .from('matchdays')
                                  .insert({
                                    league_id: leagueId,
                                    tournament_id: selectedTournamentId,
                                    stage_id: stageId,
                                    name: row.matchdayName,
                                    matchday_number: row.matchdayNumber,
                                  })
                                  .select('id')
                                  .single();
                                if (mdData) {
                                  mdId = mdData.id;
                                  matchdayCache.set(mdKey, mdData.id);
                                }
                              }
                              if (!mdId) continue;

                              const { error: mErr } = await supabase.from('matches').insert({
                                league_id: leagueId,
                                tournament_id: selectedTournamentId,
                                stage_id: stageId,
                                matchday_id: mdId,
                                home_team_id: row.homeTeamId,
                                away_team_id: row.awayTeamId,
                                leg_number: row.legNumber,
                                scheduled_at: row.scheduledAtIso,
                                venue: row.venue,
                                referee_user_id: row.refereeUserId,
                                status: row.status,
                              });
                              if (!mErr) insertedMatches += 1;
                            }

                            await recordAuditLog({
                              leagueId,
                              actorUserId,
                              entityType: 'tournament_schedule',
                              entityId: selectedTournamentId,
                              action: 'bulk_import',
                              newData: { file: scheduleImportFileName, insertedMatches },
                            });

                            setScheduleImportPreview(null);
                            await loadTournamentDetails();
                            setFeedback({
                              type: 'success',
                              text: `Se importaron ${insertedMatches} partido(s) al calendario del torneo.`,
                            });
                            setBusy(false);
                          }}
                        >
                          Confirmar importación ({scheduleImportPreview.validCount})
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setScheduleImportPreview(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>

                    {scheduleImportPreview.errorCount > 0 && (
                      <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#991b1b' }}>
                        {scheduleImportPreview.rows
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
          )}
        </div>
      )}
    </div>
  );
}
