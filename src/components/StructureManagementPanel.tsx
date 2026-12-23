import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Calendar, Download, FileSpreadsheet, Layers, Plus, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import {
  downloadStructureTemplateXlsx,
  parseStructureImportFile,
  type StructureImportPreview,
} from '../lib/structureImport';
import type { Category, Division, Season, SportsModality } from '../types/database';

interface StructureManagementPanelProps {
  leagueId: string;
  actorUserId: string;
  canManageSeasons: boolean;
  canManageCategories: boolean;
}

export function StructureManagementPanel({
  leagueId,
  actorUserId,
  canManageSeasons,
  canManageCategories,
}: StructureManagementPanelProps) {
  const [modalities, setModalities] = useState<SportsModality[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);

  const [seasonName, setSeasonName] = useState('');
  const [seasonStart, setSeasonStart] = useState('');
  const [seasonStatus, setSeasonStatus] = useState<'draft' | 'active' | 'finished' | 'archived'>('active');

  const [modalityName, setModalityName] = useState('');
  const [modalityCode, setModalityCode] = useState('');

  const [catModalityId, setCatModalityId] = useState('');
  const [catName, setCatName] = useState('');
  const [catYearMin, setCatYearMin] = useState('');
  const [catYearMax, setCatYearMax] = useState('');
  const [catPlayers, setCatPlayers] = useState('11');
  const [catDuration, setCatDuration] = useState('35');
  const [catDiscMode, setCatDiscMode] = useState<'pedagogical' | 'standard'>('standard');

  const [divCategoryId, setDivCategoryId] = useState('');
  const [divName, setDivName] = useState('');
  const [divDurationOverride, setDivDurationOverride] = useState('');
  const [divPromo, setDivPromo] = useState('0');
  const [divReleg, setDivReleg] = useState('0');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [importPreview, setImportPreview] = useState<StructureImportPreview | null>(null);
  const [importFileName, setImportFileName] = useState('');

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [modRes, seaRes, catRes, divRes] = await Promise.all([
      supabase.from('sports_modalities').select('*').eq('league_id', leagueId).order('name'),
      supabase.from('seasons').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('league_id', leagueId).order('sort_order'),
      supabase.from('divisions').select('*').eq('league_id', leagueId).order('sort_order'),
    ]);

    const loadedMods = (modRes.data as SportsModality[]) ?? [];
    const loadedCats = (catRes.data as Category[]) ?? [];
    setModalities(loadedMods);
    setSeasons((seaRes.data as Season[]) ?? []);
    setCategories(loadedCats);
    setDivisions((divRes.data as Division[]) ?? []);

    if (loadedMods.length > 0 && !loadedMods.some((m) => m.id === catModalityId)) {
      setCatModalityId(loadedMods[0].id);
    }
    if (loadedCats.length > 0 && !loadedCats.some((c) => c.id === divCategoryId)) {
      setDivCategoryId(loadedCats[0].id);
    }
  }, [leagueId, catModalityId, divCategoryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateSeason(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageSeasons) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(seasonName);
    const { data, error } = await supabase
      .from('seasons')
      .insert({
        league_id: leagueId,
        name: seasonName.trim(),
        slug,
        start_date: seasonStart || null,
        status: seasonStatus,
        is_current: seasonStatus === 'active',
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'season',
        entityId: data.id,
        action: 'create',
        newData: { name: seasonName.trim(), status: seasonStatus },
      });
      setSeasonName('');
      setSeasonStart('');
      await loadData();
      setFeedback({ type: 'success', text: 'Temporada registrada.' });
    }
    setBusy(false);
  }

  async function handleCreateModality(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageCategories) return;
    setBusy(true);
    setFeedback(null);

    const code = slugify(modalityCode || modalityName).replace(/-/g, '_');
    const { data, error } = await supabase
      .from('sports_modalities')
      .insert({
        league_id: leagueId,
        code,
        name: modalityName.trim(),
        is_active: true,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'sports_modality',
        entityId: data.id,
        action: 'create',
        newData: { code, name: modalityName.trim() },
      });
      setModalityName('');
      setModalityCode('');
      await loadData();
      setFeedback({ type: 'success', text: 'Modalidad creada.' });
    }
    setBusy(false);
  }

  async function handleCreateCategory(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageCategories || !catModalityId) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(catName);
    const { data, error } = await supabase
      .from('categories')
      .insert({
        league_id: leagueId,
        modality_id: catModalityId,
        name: catName.trim(),
        slug,
        birth_year_min: catYearMin ? Number(catYearMin) : null,
        birth_year_max: catYearMax ? Number(catYearMax) : null,
        players_on_field: catPlayers ? Number(catPlayers) : null,
        period_duration_minutes: catDuration ? Number(catDuration) : null,
        disciplinary_mode: catDiscMode,
        sort_order: categories.length + 1,
        is_active: true,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'category',
        entityId: data.id,
        action: 'create',
        newData: { name: catName.trim(), modality_id: catModalityId },
      });
      setCatName('');
      setCatYearMin('');
      setCatYearMax('');
      await loadData();
      setFeedback({ type: 'success', text: 'Categoría configurable agregada.' });
    }
    setBusy(false);
  }

  async function handleCreateDivision(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageCategories || !divCategoryId) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(divName);
    const { data, error } = await supabase
      .from('divisions')
      .insert({
        league_id: leagueId,
        category_id: divCategoryId,
        name: divName.trim(),
        slug,
        period_duration_override_minutes: divDurationOverride ? Number(divDurationOverride) : null,
        promotion_slots: Number(divPromo) || 0,
        relegation_slots: Number(divReleg) || 0,
        sort_order: divisions.filter((d) => d.category_id === divCategoryId).length + 1,
        is_active: true,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'division',
        entityId: data.id,
        action: 'create',
        newData: { name: divName.trim(), category_id: divCategoryId },
      });
      setDivName('');
      setDivDurationOverride('');
      await loadData();
      setFeedback({ type: 'success', text: 'División agregada a la categoría.' });
    }
    setBusy(false);
  }

  async function toggleCategoryActive(cat: Category) {
    if (!supabase || !canManageCategories) return;
    setBusy(true);
    const { error } = await supabase
      .from('categories')
      .update({ is_active: !cat.is_active })
      .eq('id', cat.id);
    if (!error) {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'category',
        entityId: cat.id,
        action: 'toggle_active',
        oldData: { is_active: cat.is_active },
        newData: { is_active: !cat.is_active },
      });
      await loadData();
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

      <div className="grid-two">
        {canManageSeasons && (
          <div className="card form-stack">
            <h3>
              <Calendar size={16} /> Temporadas
            </h3>
            <form className="form-stack" onSubmit={handleCreateSeason}>
              <div className="form-grid">
                <label className="field-label">
                  Nombre de temporada
                  <input
                    className="field-input"
                    value={seasonName}
                    onChange={(e) => setSeasonName(e.target.value)}
                    placeholder="Ej. Temporada 2026"
                    required
                  />
                </label>
                <label className="field-label">
                  Inicio
                  <input
                    type="date"
                    className="field-input"
                    value={seasonStart}
                    onChange={(e) => setSeasonStart(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Estado
                  <select
                    className="field-select"
                    value={seasonStatus}
                    onChange={(e) =>
                      setSeasonStatus(e.target.value as 'draft' | 'active' | 'finished' | 'archived')
                    }
                  >
                    <option value="draft">Borrador</option>
                    <option value="active">Activa</option>
                    <option value="finished">Finalizada</option>
                    <option value="archived">Archivada</option>
                  </select>
                </label>
              </div>
              <div>
                <button type="submit" className="btn-primary" disabled={busy}>
                  <Plus size={15} /> Crear temporada
                </button>
              </div>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Temporada</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {seasons.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td>
                        <span className="badge-neutral">{s.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {canManageCategories && (
          <div className="card form-stack">
            <h3>
              <Layers size={16} /> Modalidades deportivas
            </h3>
            <form className="form-stack" onSubmit={handleCreateModality}>
              <div className="form-grid">
                <label className="field-label">
                  Nombre
                  <input
                    className="field-input"
                    value={modalityName}
                    onChange={(e) => setModalityName(e.target.value)}
                    placeholder="Ej. Fútbol 7"
                    required
                  />
                </label>
                <label className="field-label">
                  Código interno
                  <input
                    className="field-input"
                    value={modalityCode}
                    onChange={(e) => setModalityCode(e.target.value)}
                    placeholder="Opcional"
                  />
                </label>
              </div>
              <div>
                <button type="submit" className="btn-primary" disabled={busy}>
                  <Plus size={15} /> Agregar modalidad
                </button>
              </div>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Modalidad</th>
                    <th>Código</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {modalities.map((m) => (
                    <tr key={m.id}>
                      <td>{m.name}</td>
                      <td>
                        <code>{m.code}</code>
                      </td>
                      <td>
                        <span className="badge-neutral">{m.is_active ? 'Activa' : 'Inactiva'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {canManageCategories && (
        <div className="card form-stack">
          <h3>Categorías y Divisiones configurables</h3>
          <form className="form-stack" onSubmit={handleCreateCategory}>
            <h4>Nueva categoría</h4>
            <div className="form-grid">
              <label className="field-label">
                Modalidad
                <select
                  className="field-select"
                  value={catModalityId}
                  onChange={(e) => setCatModalityId(e.target.value)}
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
                Nombre
                <input
                  className="field-input"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Ej. Sub 20 / Futsal Libre"
                  required
                />
              </label>
              <label className="field-label">
                Año desde
                <input
                  type="number"
                  className="field-input"
                  value={catYearMin}
                  onChange={(e) => setCatYearMin(e.target.value)}
                />
              </label>
              <label className="field-label">
                Año hasta
                <input
                  type="number"
                  className="field-input"
                  value={catYearMax}
                  onChange={(e) => setCatYearMax(e.target.value)}
                />
              </label>
              <label className="field-label">
                Jugadores en cancha
                <input
                  type="number"
                  className="field-input"
                  value={catPlayers}
                  onChange={(e) => setCatPlayers(e.target.value)}
                />
              </label>
              <label className="field-label">
                Minutos por tiempo
                <input
                  type="number"
                  className="field-input"
                  value={catDuration}
                  onChange={(e) => setCatDuration(e.target.value)}
                />
              </label>
              <label className="field-label">
                Modo disciplinario
                <select
                  className="field-select"
                  value={catDiscMode}
                  onChange={(e) => setCatDiscMode(e.target.value as 'pedagogical' | 'standard')}
                >
                  <option value="standard">Estándar</option>
                  <option value="pedagogical">Pedagógico</option>
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className="btn-primary" disabled={busy}>
                <Plus size={15} /> Agregar categoría
              </button>
            </div>
          </form>

          <form className="form-stack" onSubmit={handleCreateDivision}>
            <h4>Nueva división dentro de una categoría</h4>
            <div className="form-grid">
              <label className="field-label">
                Categoría
                <select
                  className="field-select"
                  value={divCategoryId}
                  onChange={(e) => setDivCategoryId(e.target.value)}
                  required
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Nombre división
                <input
                  className="field-input"
                  value={divName}
                  onChange={(e) => setDivName(e.target.value)}
                  placeholder="Ej. Tercera / Honor"
                  required
                />
              </label>
              <label className="field-label">
                Duración específica (min)
                <input
                  type="number"
                  className="field-input"
                  value={divDurationOverride}
                  onChange={(e) => setDivDurationOverride(e.target.value)}
                  placeholder="Opcional"
                />
              </label>
              <label className="field-label">
                Cupos ascenso
                <input
                  type="number"
                  className="field-input"
                  value={divPromo}
                  onChange={(e) => setDivPromo(e.target.value)}
                />
              </label>
              <label className="field-label">
                Cupos descenso
                <input
                  type="number"
                  className="field-input"
                  value={divReleg}
                  onChange={(e) => setDivReleg(e.target.value)}
                />
              </label>
            </div>
            <div>
              <button type="submit" className="btn-secondary" disabled={busy}>
                <Plus size={15} /> Agregar división
              </button>
            </div>
          </form>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Categoría</th>
                  <th>Modalidad</th>
                  <th>Cancha</th>
                  <th>Tiempo</th>
                  <th>Disciplina</th>
                  <th>Divisiones</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => {
                  const mod = modalities.find((m) => m.id === cat.modality_id);
                  const catDivs = divisions.filter((d) => d.category_id === cat.id);
                  return (
                    <tr key={cat.id}>
                      <td>
                        <strong>{cat.name}</strong>
                      </td>
                      <td>{mod?.name ?? '—'}</td>
                      <td>{cat.players_on_field ?? '—'}</td>
                      <td>
                        {cat.period_duration_minutes
                          ? `${cat.match_periods}×${cat.period_duration_minutes}'`
                          : '—'}
                      </td>
                      <td>{cat.disciplinary_mode}</td>
                      <td>{catDivs.map((d) => d.name).join(', ') || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => toggleCategoryActive(cat)}
                        >
                          {cat.is_active ? 'Activa' : 'Inactiva'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(canManageSeasons || canManageCategories) && (
        <div className="card form-stack">
          <div className="row-actions" style={{ justifyContent: 'space-between' }}>
            <div>
              <h3>
                <FileSpreadsheet size={16} /> Carga masiva de Estructura Deportiva (Excel / CSV)
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                Importa temporadas, categorías y divisiones desde una plantilla Excel con 2 hojas.
              </p>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => downloadStructureTemplateXlsx()}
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
                    const preview = await parseStructureImportFile(file, modalities);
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
                  Vista previa ({importFileName}): {importPreview.seasons.length} temporada(s),{' '}
                  {importPreview.categories.length} categoría(s) — {importPreview.totalErrors}{' '}
                  error(es)
                </strong>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy}
                    onClick={async () => {
                      if (!supabase || !importPreview) return;
                      setBusy(true);
                      setFeedback(null);
                      let createdCount = 0;

                      if (canManageSeasons) {
                        for (const s of importPreview.seasons.filter((r) => r.errors.length === 0)) {
                          const slug = slugify(s.name);
                          const { data, error } = await supabase
                            .from('seasons')
                            .upsert(
                              {
                                league_id: leagueId,
                                name: s.name,
                                slug,
                                start_date: s.startDate,
                                end_date: s.endDate,
                                status: s.status,
                                is_current: s.status === 'active',
                              },
                              { onConflict: 'league_id,slug' }
                            )
                            .select('id')
                            .single();
                          if (!error && data) createdCount += 1;
                        }
                      }

                      if (canManageCategories) {
                        for (const c of importPreview.categories.filter(
                          (r) => r.errors.length === 0 && r.modalityId
                        )) {
                          const slug = slugify(c.name);
                          const { data: catData, error: catErr } = await supabase
                            .from('categories')
                            .upsert(
                              {
                                league_id: leagueId,
                                modality_id: c.modalityId,
                                name: c.name,
                                slug,
                                birth_year_min: c.birthYearMin,
                                birth_year_max: c.birthYearMax,
                                players_on_field: c.playersOnField,
                                match_periods: c.matchPeriods,
                                period_duration_minutes: c.periodDurationMinutes,
                                disciplinary_mode: c.disciplinaryMode,
                                is_active: true,
                              },
                              { onConflict: 'league_id,modality_id,slug' }
                            )
                            .select('id')
                            .single();

                          if (!catErr && catData) {
                            createdCount += 1;
                            for (const divNameItem of c.divisionsList) {
                              await supabase.from('divisions').upsert(
                                {
                                  league_id: leagueId,
                                  category_id: catData.id,
                                  name: divNameItem,
                                  slug: slugify(divNameItem),
                                  is_active: true,
                                },
                                { onConflict: 'category_id,slug' }
                              );
                            }
                          }
                        }
                      }

                      await recordAuditLog({
                        leagueId,
                        actorUserId,
                        entityType: 'structure_import',
                        entityId: leagueId,
                        action: 'bulk_import',
                        newData: { file: importFileName, rows: createdCount },
                      });
                      setImportPreview(null);
                      await loadData();
                      setFeedback({
                        type: 'success',
                        text: `Estructura importada correctamente (${createdCount} registros válidos procesados).`,
                      });
                      setBusy(false);
                    }}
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

              {importPreview.categories.some((c) => c.errors.length > 0) ||
              importPreview.seasons.some((s) => s.errors.length > 0) ? (
                <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#991b1b' }}>
                  {importPreview.seasons
                    .filter((s) => s.errors.length > 0)
                    .map((s) => (
                      <li key={`s-${s.rowNumber}`}>
                        Temporada fila {s.rowNumber}: {s.errors.join(' ')}
                      </li>
                    ))}
                  {importPreview.categories
                    .filter((c) => c.errors.length > 0)
                    .map((c) => (
                      <li key={`c-${c.rowNumber}`}>
                        Categoría fila {c.rowNumber}: {c.errors.join(' ')}
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
