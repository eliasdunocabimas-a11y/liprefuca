import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Shield } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import { REGISTRATION_STATUS_LABELS } from '../lib/teamImport';
import { TeamImportCustomizer } from './TeamImportCustomizer';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Season,
  SportsModality,
  Team,
  TeamRegistrationStatus,
} from '../types/database';

interface TeamsManagementPanelProps {
  leagueId: string;
  actorUserId: string;
}

export function TeamsManagementPanel({ leagueId, actorUserId }: TeamsManagementPanelProps) {
  const [subTab, setSubTab] = useState<'list' | 'import'>('list');

  const [teams, setTeams] = useState<Team[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [modalities, setModalities] = useState<SportsModality[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [importColumns, setImportColumns] = useState<ImportColumnTemplate[]>([]);

  const [seasonId, setSeasonId] = useState('');
  const [modalityId, setModalityId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [divisionId, setDivisionId] = useState('');

  const [teamName, setTeamName] = useState('');
  const [clubName, setClubName] = useState('');
  const [delegateName, setDelegateName] = useState('');
  const [delegatePhone, setDelegatePhone] = useState('');
  const [delegateEmail, setDelegateEmail] = useState('');
  const [coachName, setCoachName] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#C8102E');
  const [secondaryColor, setSecondaryColor] = useState('#FFFFFF');
  const [status, setStatus] = useState<TeamRegistrationStatus>('pending');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  const [filterCategoryId, setFilterCategoryId] = useState('all');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [teamsRes, seaRes, modRes, catRes, divRes, colRes] = await Promise.all([
      supabase.from('teams').select('*').eq('league_id', leagueId).order('name'),
      supabase.from('seasons').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('sports_modalities').select('*').eq('league_id', leagueId).eq('is_active', true).order('name'),
      supabase.from('categories').select('*').eq('league_id', leagueId).eq('is_active', true).order('sort_order'),
      supabase.from('divisions').select('*').eq('league_id', leagueId).eq('is_active', true).order('sort_order'),
      supabase
        .from('import_column_templates')
        .select('*')
        .eq('league_id', leagueId)
        .eq('entity_type', 'teams')
        .order('sort_order'),
    ]);

    const loadedSeasons = (seaRes.data as Season[]) ?? [];
    const loadedMods = (modRes.data as SportsModality[]) ?? [];
    const loadedCats = (catRes.data as Category[]) ?? [];
    const loadedDivs = (divRes.data as Division[]) ?? [];

    setTeams((teamsRes.data as Team[]) ?? []);
    setSeasons(loadedSeasons);
    setModalities(loadedMods);
    setCategories(loadedCats);
    setDivisions(loadedDivs);
    setImportColumns((colRes.data as ImportColumnTemplate[]) ?? []);

    if (loadedSeasons.length > 0 && !seasonId) {
      setSeasonId((loadedSeasons.find((s) => s.is_current) ?? loadedSeasons[0]).id);
    }
    if (loadedMods.length > 0 && !modalityId) {
      setModalityId(loadedMods[0].id);
    }
  }, [leagueId, seasonId, modalityId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const categoriesForModality = categories.filter((c) => c.modality_id === modalityId);
  const effectiveCategoryId =
    categoriesForModality.some((c) => c.id === categoryId)
      ? categoryId
      : categoriesForModality[0]?.id ?? '';
  const divisionsForCategory = divisions.filter((d) => d.category_id === effectiveCategoryId);
  const effectiveDivisionId =
    divisionsForCategory.some((d) => d.id === divisionId)
      ? divisionId
      : divisionsForCategory[0]?.id ?? '';

  const customColumns = importColumns.filter(
    (c) => c.is_active && c.target_field.startsWith('custom:')
  );

  async function handleCreateTeam(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !seasonId || !modalityId || !effectiveCategoryId) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(teamName);
    const { data, error } = await supabase
      .from('teams')
      .insert({
        league_id: leagueId,
        season_id: seasonId,
        modality_id: modalityId,
        category_id: effectiveCategoryId,
        division_id: effectiveDivisionId || null,
        name: teamName.trim(),
        slug,
        club_name: clubName.trim() || null,
        delegate_name: delegateName.trim() || null,
        delegate_phone: delegatePhone.trim() || null,
        delegate_email: delegateEmail.trim() || null,
        coach_name: coachName.trim() || null,
        primary_color: primaryColor,
        secondary_color: secondaryColor,
        registration_status: status,
        custom_fields: customValues,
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
        entityType: 'team',
        entityId: data.id,
        action: 'create',
        newData: { name: teamName.trim(), registration_status: status },
      });
      setTeamName('');
      setClubName('');
      setDelegateName('');
      setDelegatePhone('');
      setDelegateEmail('');
      setCoachName('');
      setCustomValues({});
      await loadData();
      setFeedback({ type: 'success', text: 'Equipo registrado correctamente.' });
    }
    setBusy(false);
  }

  async function handleUploadCrest(team: Team, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !supabase) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.type)) {
      setFeedback({ type: 'error', text: 'Formato de escudo inválido (usa PNG, JPG, WEBP o SVG).' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png';
    const filePath = `${leagueId}/teams/${team.id}/crest.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('league-assets')
      .upload(filePath, file, { upsert: true, contentType: file.type });

    if (uploadErr) {
      setFeedback({ type: 'error', text: uploadErr.message });
      setBusy(false);
      return;
    }

    const { data: urlData } = supabase.storage.from('league-assets').getPublicUrl(filePath);
    const crestUrl = `${urlData.publicUrl}?v=${Date.now()}`;

    const { error: updateErr } = await supabase
      .from('teams')
      .update({ crest_url: crestUrl })
      .eq('id', team.id);

    if (updateErr) {
      setFeedback({ type: 'error', text: updateErr.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'team_crest',
        entityId: team.id,
        action: 'upload_crest',
        newData: { crest_url: crestUrl },
      });
      await loadData();
      setFeedback({ type: 'success', text: `Escudo actualizado para ${team.name}.` });
    }
    setBusy(false);
  }

  async function handleStatusChange(team: Team, nextStatus: TeamRegistrationStatus) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase
      .from('teams')
      .update({ registration_status: nextStatus })
      .eq('id', team.id);
    if (!error) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'team',
        entityId: team.id,
        action: 'status_change',
        oldData: { registration_status: team.registration_status },
        newData: { registration_status: nextStatus },
      });
      await loadData();
    }
    setBusy(false);
  }

  const visibleTeams =
    filterCategoryId === 'all' ? teams : teams.filter((t) => t.category_id === filterCategoryId);

  return (
    <div className="form-stack">
      <div className="subnav-tabs">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'list' ? 'active' : ''}`}
          onClick={() => setSubTab('list')}
        >
          Equipos y Registro Manual
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'import' ? 'active' : ''}`}
          onClick={() => setSubTab('import')}
        >
          Personalizar Plantilla e Importar
        </button>
      </div>

      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      {subTab === 'list' ? (
        <>
          <form className="card form-stack" onSubmit={handleCreateTeam}>
            <h3>
              <Shield size={16} /> Registrar equipo manualmente
            </h3>
            <div className="form-grid">
              <label className="field-label">
                Nombre del equipo
                <input
                  className="field-input"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  required
                />
              </label>
              <label className="field-label">
                Nombre del club (opcional — tránsito)
                <input
                  className="field-input"
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  placeholder="Ej. Real Cabimas"
                />
              </label>
              <label className="field-label">
                Temporada
                <select
                  className="field-select"
                  value={seasonId}
                  onChange={(e) => setSeasonId(e.target.value)}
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
                  value={modalityId}
                  onChange={(e) => setModalityId(e.target.value)}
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
                  onChange={(e) => setCategoryId(e.target.value)}
                  required
                >
                  {categoriesForModality.map((c) => (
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
                  onChange={(e) => setDivisionId(e.target.value)}
                >
                  {divisionsForCategory.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Estado de inscripción
                <select
                  className="field-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TeamRegistrationStatus)}
                >
                  {Object.entries(REGISTRATION_STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Delegado / Representante
                <input
                  className="field-input"
                  value={delegateName}
                  onChange={(e) => setDelegateName(e.target.value)}
                />
              </label>
              <label className="field-label">
                Teléfono delegado
                <input
                  className="field-input"
                  value={delegatePhone}
                  onChange={(e) => setDelegatePhone(e.target.value)}
                />
              </label>
              <label className="field-label">
                Correo delegado
                <input
                  type="email"
                  className="field-input"
                  value={delegateEmail}
                  onChange={(e) => setDelegateEmail(e.target.value)}
                />
              </label>
              <label className="field-label">
                Entrenador
                <input
                  className="field-input"
                  value={coachName}
                  onChange={(e) => setCoachName(e.target.value)}
                />
              </label>
              <label className="field-label">
                Color uniforme 1
                <input
                  type="color"
                  className="field-input"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                />
              </label>
              <label className="field-label">
                Color uniforme 2
                <input
                  type="color"
                  className="field-input"
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value)}
                />
              </label>

              {customColumns.map((col) => {
                const key = col.target_field.replace(/^custom:/, '');
                return (
                  <label key={col.id} className="field-label">
                    {col.header_label}
                    <input
                      className="field-input"
                      required={col.is_required}
                      value={customValues[key] ?? ''}
                      onChange={(e) =>
                        setCustomValues((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                    />
                  </label>
                );
              })}
            </div>
            <div>
              <button type="submit" className="btn-primary" disabled={busy}>
                <Plus size={15} /> Registrar equipo
              </button>
            </div>
          </form>

          <div className="card">
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <h3>Equipos inscritos ({visibleTeams.length})</h3>
              <select
                className="field-select"
                value={filterCategoryId}
                onChange={(e) => setFilterCategoryId(e.target.value)}
                aria-label="Filtrar por categoría"
              >
                <option value="all">Todas las categorías</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Escudo</th>
                    <th>Equipo</th>
                    <th>Categoría / División</th>
                    <th>Delegado</th>
                    <th>Entrenador</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTeams.map((team) => {
                    const cat = categories.find((c) => c.id === team.category_id);
                    const div = divisions.find((d) => d.id === team.division_id);
                    return (
                      <tr key={team.id}>
                        <td>
                          <div className="row-actions">
                            <div className="logo-placeholder" style={{ width: 38, height: 38 }}>
                              {team.crest_url ? (
                                <img src={team.crest_url} alt={`Escudo ${team.name}`} />
                              ) : (
                                <span>{team.name.slice(0, 2).toUpperCase()}</span>
                              )}
                            </div>
                            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                              <ImagePlus size={13} />
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={(e) => handleUploadCrest(team, e)}
                                style={{ display: 'none' }}
                                disabled={busy}
                              />
                            </label>
                          </div>
                        </td>
                        <td>
                          <strong>{team.name}</strong>
                        </td>
                        <td>
                          {cat?.name ?? '—'} {div ? `(${div.name})` : ''}
                        </td>
                        <td>{team.delegate_name ?? '—'}</td>
                        <td>{team.coach_name ?? '—'}</td>
                        <td>
                          <select
                            className="field-select"
                            value={team.registration_status}
                            disabled={busy}
                            onChange={(e) =>
                              handleStatusChange(team, e.target.value as TeamRegistrationStatus)
                            }
                          >
                            {Object.entries(REGISTRATION_STATUS_LABELS).map(([val, label]) => (
                              <option key={val} value={val}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleTeams.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        No hay equipos registrados todavía para este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <TeamImportCustomizer
          leagueId={leagueId}
          actorUserId={actorUserId}
          columns={importColumns}
          seasons={seasons}
          modalities={modalities}
          categories={categories}
          divisions={divisions}
          existingTeams={teams}
          onReload={loadData}
        />
      )}
    </div>
  );
}
