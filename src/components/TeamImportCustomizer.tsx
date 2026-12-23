import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Download, Plus, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import {
  buildCsvTemplateContent,
  downloadXlsxTemplate,
  parseUploadedTeamFile,
  REGISTRATION_STATUS_LABELS,
  STANDARD_TEAM_FIELDS,
  validateAndMapTeamRows,
  type TeamImportValidationResult,
} from '../lib/teamImport';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Season,
  SportsModality,
  Team,
} from '../types/database';

interface TeamImportCustomizerProps {
  leagueId: string;
  actorUserId: string;
  columns: ImportColumnTemplate[];
  seasons: Season[];
  modalities: SportsModality[];
  categories: Category[];
  divisions: Division[];
  existingTeams: Team[];
  onReload: () => Promise<void>;
}

export function TeamImportCustomizer({
  leagueId,
  actorUserId,
  columns,
  seasons,
  modalities,
  categories,
  divisions,
  existingTeams,
  onReload,
}: TeamImportCustomizerProps) {
  const [newColHeader, setNewColHeader] = useState('');
  const [newColTarget, setNewColTarget] = useState('custom');
  const [newColRequired, setNewColRequired] = useState(false);

  const [fallbackSeasonId, setFallbackSeasonId] = useState(seasons[0]?.id ?? '');
  const [fallbackModalityId, setFallbackModalityId] = useState(modalities[0]?.id ?? '');
  const [fallbackCategoryId, setFallbackCategoryId] = useState(categories[0]?.id ?? '');

  const [selectedFileName, setSelectedFileName] = useState('');
  const [preview, setPreview] = useState<TeamImportValidationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const sortedColumns = [...columns].sort((a, b) => a.sort_order - b.sort_order);

  async function handleInitializeDefaults() {
    if (!supabase) return;
    setBusy(true);
    const defaults = [
      { key: 'nombre_equipo', field: 'name', req: true, prot: true },
      { key: 'modalidad', field: 'modality', req: true, prot: false },
      { key: 'categoria', field: 'category', req: true, prot: false },
      { key: 'division', field: 'division', req: false, prot: false },
      { key: 'temporada', field: 'season', req: false, prot: false },
      { key: 'nombre_delegado', field: 'delegate_name', req: false, prot: false },
      { key: 'telefono_delegado', field: 'delegate_phone', req: false, prot: false },
      { key: 'correo_delegado', field: 'delegate_email', req: false, prot: false },
      { key: 'nombre_entrenador', field: 'coach_name', req: false, prot: false },
      { key: 'estado_inscripcion', field: 'registration_status', req: false, prot: false },
      { key: 'color_principal', field: 'primary_color', req: false, prot: false },
      { key: 'color_secundario', field: 'secondary_color', req: false, prot: false },
    ];

    const { error } = await supabase.from('import_column_templates').upsert(
      defaults.map((d, idx) => ({
        league_id: leagueId,
        entity_type: 'teams',
        column_key: d.key,
        header_label: d.key,
        target_field: d.field,
        is_required: d.req,
        is_active: true,
        is_system_protected: d.prot,
        sort_order: idx + 1,
      })),
      { onConflict: 'league_id,entity_type,column_key' }
    );

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await onReload();
      setFeedback({ type: 'success', text: 'Plantilla base cargada. Ya puedes personalizarla.' });
    }
    setBusy(false);
  }

  async function handleAddColumn(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !newColHeader.trim()) return;
    setBusy(true);
    setFeedback(null);

    const key = slugify(newColHeader).replace(/-/g, '_');
    const targetField = newColTarget === 'custom' ? `custom:${key}` : newColTarget;

    const { error } = await supabase.from('import_column_templates').insert({
      league_id: leagueId,
      entity_type: 'teams',
      column_key: key,
      header_label: newColHeader.trim(),
      target_field: targetField,
      is_required: newColRequired,
      is_active: true,
      is_system_protected: false,
      sort_order: sortedColumns.length + 1,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'import_column_template',
        entityId: key,
        action: 'create',
        newData: { header_label: newColHeader.trim(), target_field: targetField },
      });
      setNewColHeader('');
      setNewColRequired(false);
      await onReload();
      setFeedback({ type: 'success', text: 'Columna agregada a la plantilla.' });
    }
    setBusy(false);
  }

  async function handleUpdateColumn(
    col: ImportColumnTemplate,
    patch: Partial<Pick<ImportColumnTemplate, 'header_label' | 'is_required' | 'is_active' | 'sort_order'>>
  ) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase
      .from('import_column_templates')
      .update(patch)
      .eq('id', col.id);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await onReload();
    }
    setBusy(false);
  }

  async function handleMoveColumn(index: number, direction: -1 | 1) {
    if (!supabase) return;
    const swapIndex = index + direction;
    if (swapIndex < 0 || swapIndex >= sortedColumns.length) return;
    const current = sortedColumns[index];
    const target = sortedColumns[swapIndex];
    setBusy(true);
    await Promise.all([
      supabase.from('import_column_templates').update({ sort_order: target.sort_order }).eq('id', current.id),
      supabase.from('import_column_templates').update({ sort_order: current.sort_order }).eq('id', target.id),
    ]);
    await onReload();
    setBusy(false);
  }

  async function handleDeleteColumn(col: ImportColumnTemplate) {
    if (!supabase || col.is_system_protected) return;
    setBusy(true);
    const { error } = await supabase.from('import_column_templates').delete().eq('id', col.id);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'import_column_template',
        entityId: col.id,
        action: 'delete',
        oldData: { header_label: col.header_label },
      });
      await onReload();
    }
    setBusy(false);
  }

  function handleDownloadCsv() {
    const csv = buildCsvTemplateContent(sortedColumns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_equipos_liprefuca.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setSelectedFileName(file.name);

    try {
      const matrix = await parseUploadedTeamFile(file);
      const result = validateAndMapTeamRows(matrix, {
        leagueId,
        columns: sortedColumns,
        seasons,
        modalities,
        categories,
        divisions,
        existingTeams,
        fallbackSeasonId: fallbackSeasonId || seasons[0]?.id || '',
        fallbackModalityId: fallbackModalityId || modalities[0]?.id || '',
        fallbackCategoryId: fallbackCategoryId || categories[0]?.id || '',
      });
      setPreview(result);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo leer el archivo.',
      });
    }
  }

  async function handleConfirmImport() {
    if (!supabase || !preview || preview.validRows.length === 0) return;
    setBusy(true);
    setFeedback(null);

    const payload = preview.validRows.map((row) => ({
      league_id: leagueId,
      season_id: row.season_id,
      modality_id: row.modality_id,
      category_id: row.category_id,
      division_id: row.division_id,
      name: row.name,
      slug: row.slug,
      delegate_name: row.delegate_name,
      delegate_phone: row.delegate_phone,
      delegate_email: row.delegate_email,
      coach_name: row.coach_name,
      registration_status: row.registration_status,
      primary_color: row.primary_color,
      secondary_color: row.secondary_color,
      custom_fields: row.custom_fields,
      created_by: actorUserId,
    }));

    const { error: insertErr } = await supabase.from('teams').insert(payload);
    if (insertErr) {
      setFeedback({ type: 'error', text: insertErr.message });
      setBusy(false);
      return;
    }

    await supabase.from('import_batches').insert({
      league_id: leagueId,
      entity_type: 'teams',
      file_name: selectedFileName || 'archivo',
      total_rows: preview.totalRows,
      imported_count: preview.validRows.length,
      error_count: preview.errors.length,
      errors_summary: preview.errors,
      created_by: actorUserId,
    });

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'team_import',
      entityId: selectedFileName || 'batch',
      action: 'bulk_import',
      newData: {
        imported: preview.validRows.length,
        errors: preview.errors.length,
      },
    });

    setPreview(null);
    setSelectedFileName('');
    await onReload();
    setFeedback({
      type: 'success',
      text: `Importación completada: ${payload.length} equipo(s) registrado(s).`,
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
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3>Personalizador de Columnas (Plantilla Excel / CSV)</h3>
            <p className="muted">
              Agrega columnas propias, modifica encabezados u obligatoriedad, o elimina columnas que
              no necesites.
            </p>
          </div>
          {sortedColumns.length === 0 && (
            <button type="button" className="btn-primary" onClick={handleInitializeDefaults} disabled={busy}>
              Cargar columnas estándar
            </button>
          )}
        </div>

        <form className="form-grid" onSubmit={handleAddColumn}>
          <label className="field-label">
            Nombre de columna en Excel/CSV
            <input
              className="field-input"
              value={newColHeader}
              onChange={(e) => setNewColHeader(e.target.value)}
              placeholder="Ej. Sede propia / Representante"
              required
            />
          </label>
          <label className="field-label">
            Mapeo al campo del equipo
            <select
              className="field-select"
              value={newColTarget}
              onChange={(e) => setNewColTarget(e.target.value)}
            >
              <option value="custom">Campo personalizado adicional</option>
              {STANDARD_TEAM_FIELDS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-inline" style={{ alignSelf: 'end', paddingBottom: '0.45rem' }}>
            <input
              type="checkbox"
              checked={newColRequired}
              onChange={(e) => setNewColRequired(e.target.checked)}
            />
            Obligatoria
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn-primary" disabled={busy}>
              <Plus size={15} /> Agregar columna
            </button>
          </div>
        </form>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Encabezado Excel/CSV</th>
                <th>Campo destino</th>
                <th>Obligatoria</th>
                <th>Incluir</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sortedColumns.map((col, idx) => (
                <tr key={col.id}>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy || idx === 0}
                        onClick={() => handleMoveColumn(idx, -1)}
                        aria-label={`Subir ${col.header_label}`}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy || idx === sortedColumns.length - 1}
                        onClick={() => handleMoveColumn(idx, 1)}
                        aria-label={`Bajar ${col.header_label}`}
                      >
                        <ArrowDown size={13} />
                      </button>
                    </div>
                  </td>
                  <td>
                    <input
                      className="field-input"
                      defaultValue={col.header_label}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== col.header_label) {
                          handleUpdateColumn(col, { header_label: val });
                        }
                      }}
                    />
                  </td>
                  <td>
                    <code>{col.target_field}</code>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      checked={col.is_required}
                      disabled={busy || col.is_system_protected}
                      onChange={(e) => handleUpdateColumn(col, { is_required: e.target.checked })}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      checked={col.is_active}
                      disabled={busy || col.is_system_protected}
                      onChange={(e) => handleUpdateColumn(col, { is_active: e.target.checked })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy || col.is_system_protected}
                      onClick={() => handleDeleteColumn(col)}
                      title={col.is_system_protected ? 'Campo mínimo protegido' : 'Eliminar columna'}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card form-stack">
        <h3>Importación Masiva desde Excel (.xlsx) o CSV</h3>
        <div className="form-grid">
          <label className="field-label">
            Temporada por defecto (si no viene en columna)
            <select
              className="field-select"
              value={fallbackSeasonId}
              onChange={(e) => setFallbackSeasonId(e.target.value)}
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Modalidad por defecto
            <select
              className="field-select"
              value={fallbackModalityId}
              onChange={(e) => setFallbackModalityId(e.target.value)}
            >
              {modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Categoría por defecto
            <select
              className="field-select"
              value={fallbackCategoryId}
              onChange={(e) => setFallbackCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="row-actions">
          <button type="button" className="btn-secondary" onClick={() => downloadXlsxTemplate(sortedColumns)}>
            <Download size={15} /> Descargar plantilla Excel (.xlsx)
          </button>
          <button type="button" className="btn-secondary" onClick={handleDownloadCsv}>
            <Download size={15} /> Descargar plantilla CSV
          </button>
          <label className="btn-primary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Seleccionar archivo (.xlsx / .csv)
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileSelected}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {preview && (
          <div className="form-stack">
            <div className="row-actions">
              <span className="badge-neutral">Archivo: {selectedFileName}</span>
              <span className="badge">Válidos: {preview.validRows.length}</span>
              <span className="badge-neutral">Errores: {preview.errors.length}</span>
            </div>

            {preview.errors.length > 0 && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fila</th>
                      <th>Equipo</th>
                      <th>Motivo de error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.map((err, i) => (
                      <tr key={i}>
                        <td>{err.rowNumber}</td>
                        <td>{err.teamName}</td>
                        <td style={{ color: '#991b1b' }}>{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {preview.validRows.length > 0 && (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Fila</th>
                        <th>Equipo</th>
                        <th>Estado</th>
                        <th>Delegado</th>
                        <th>Entrenador</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.validRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td>{row.rowNumber}</td>
                          <td>
                            <strong>{row.name}</strong>
                          </td>
                          <td>{REGISTRATION_STATUS_LABELS[row.registration_status]}</td>
                          <td>{row.delegate_name ?? '—'}</td>
                          <td>{row.coach_name ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy}
                    onClick={handleConfirmImport}
                  >
                    <CheckCircle2 size={15} /> Confirmar importación ({preview.validRows.length})
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
