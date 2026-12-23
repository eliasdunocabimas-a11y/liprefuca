import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Download, Plus, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import {
  buildPlayerCsvTemplateContent,
  downloadPlayerXlsxTemplate,
  parseUploadedPlayerFile,
  PLAYER_SPORT_STATUS_LABELS,
  STANDARD_PLAYER_FIELDS,
  validateAndMapPlayerRows,
  type PlayerImportValidationResult,
} from '../lib/playerImport';
import type {
  Category,
  Division,
  ImportColumnTemplate,
  Player,
  SportsModality,
  Team,
} from '../types/database';

interface PlayerImportCustomizerProps {
  leagueId: string;
  actorUserId: string;
  columns: ImportColumnTemplate[];
  modalities: SportsModality[];
  categories: Category[];
  divisions: Division[];
  teams: Team[];
  existingPlayers: Player[];
  onReload: () => Promise<void>;
}

export function PlayerImportCustomizer({
  leagueId,
  actorUserId,
  columns,
  modalities,
  categories,
  divisions,
  teams,
  existingPlayers,
  onReload,
}: PlayerImportCustomizerProps) {
  const [newColHeader, setNewColHeader] = useState('');
  const [newColTarget, setNewColTarget] = useState('custom');
  const [newColRequired, setNewColRequired] = useState(false);

  const [fallbackModalityId, setFallbackModalityId] = useState(modalities[0]?.id ?? '');
  const [fallbackCategoryId, setFallbackCategoryId] = useState(categories[0]?.id ?? '');

  const [selectedFileName, setSelectedFileName] = useState('');
  const [preview, setPreview] = useState<PlayerImportValidationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const sortedColumns = [...columns].sort((a, b) => a.sort_order - b.sort_order);

  async function handleAddColumn(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !newColHeader.trim()) return;
    setBusy(true);
    setFeedback(null);

    const key = slugify(newColHeader).replace(/-/g, '_');
    const targetField = newColTarget === 'custom' ? `custom:${key}` : newColTarget;

    const { error } = await supabase.from('import_column_templates').insert({
      league_id: leagueId,
      entity_type: 'players',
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
        entityId: `players:${key}`,
        action: 'create',
        newData: { header_label: newColHeader.trim(), target_field: targetField },
      });
      setNewColHeader('');
      setNewColRequired(false);
      await onReload();
      setFeedback({ type: 'success', text: 'Columna agregada a la plantilla de jugadores.' });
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
      await onReload();
    }
    setBusy(false);
  }

  function handleDownloadCsv() {
    const csv = buildPlayerCsvTemplateContent(sortedColumns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_jugadores_liprefuca.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setSelectedFileName(file.name);

    try {
      const matrix = await parseUploadedPlayerFile(file);
      const result = validateAndMapPlayerRows(matrix, {
        leagueId,
        columns: sortedColumns,
        modalities,
        categories,
        divisions,
        teams,
        existingPlayers,
        fallbackModalityId,
        fallbackCategoryId,
      });
      setPreview(result);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo procesar el archivo.',
      });
    }
  }

  async function handleConfirmImport() {
    if (!supabase || !preview || preview.validRows.length === 0) return;
    setBusy(true);
    setFeedback(null);

    const payload = preview.validRows.map((row) => ({
      league_id: leagueId,
      first_name: row.first_name,
      last_name: row.last_name,
      document_type: row.document_type,
      document_number: row.document_number,
      birth_date: row.birth_date,
      nationality: row.nationality,
      gender: row.gender,
      phone: row.phone,
      email: row.email,
      emergency_contact_name: row.emergency_contact_name,
      emergency_contact_phone: row.emergency_contact_phone,
      blood_type: row.blood_type,
      current_team_id: row.current_team_id,
      modality_id: row.modality_id,
      category_id: row.category_id,
      division_id: row.division_id,
      jersey_number: row.jersey_number,
      sport_status: row.sport_status,
      custom_fields: row.custom_fields,
      created_by: actorUserId,
    }));

    const { error } = await supabase.from('players').insert(payload);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
      setBusy(false);
      return;
    }

    await supabase.from('import_batches').insert({
      league_id: leagueId,
      entity_type: 'players',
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
      entityType: 'player_import',
      entityId: selectedFileName || 'batch',
      action: 'bulk_import',
      newData: { imported: preview.validRows.length, errors: preview.errors.length },
    });

    setPreview(null);
    setSelectedFileName('');
    await onReload();
    setFeedback({
      type: 'success',
      text: `Importación completada: ${payload.length} jugador(es) registrado(s).`,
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
        <h3>Personalizador de Columnas — Jugadores</h3>
        <p className="muted">
          Nombres, apellidos y documento de identidad están protegidos para evitar duplicados. Puedes
          agregar, renombrar, reordenar o quitar el resto de columnas (incluido dejar equipo vacío).
        </p>

        <form className="form-grid" onSubmit={handleAddColumn}>
          <label className="field-label">
            Encabezado en Excel/CSV
            <input
              className="field-input"
              value={newColHeader}
              onChange={(e) => setNewColHeader(e.target.value)}
              placeholder="Ej. Posición / Talla uniforme"
              required
            />
          </label>
          <label className="field-label">
            Mapeo al campo del jugador
            <select
              className="field-select"
              value={newColTarget}
              onChange={(e) => setNewColTarget(e.target.value)}
            >
              <option value="custom">Campo personalizado adicional</option>
              {STANDARD_PLAYER_FIELDS.map((f) => (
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
                <th>Eliminar</th>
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
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy || idx === sortedColumns.length - 1}
                        onClick={() => handleMoveColumn(idx, 1)}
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
        <h3>Carga Masiva de Jugadores (.xlsx / .csv)</h3>
        <div className="form-grid">
          <label className="field-label">
            Modalidad por defecto (si falta en el archivo)
            <select
              className="field-select"
              value={fallbackModalityId}
              onChange={(e) => setFallbackModalityId(e.target.value)}
            >
              <option value="">Sin asignar</option>
              {modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Categoría por defecto (si falta en el archivo)
            <select
              className="field-select"
              value={fallbackCategoryId}
              onChange={(e) => setFallbackCategoryId(e.target.value)}
            >
              <option value="">Sin asignar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="row-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => downloadPlayerXlsxTemplate(sortedColumns)}
          >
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
                      <th>Jugador</th>
                      <th>Motivo de error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.map((err, i) => (
                      <tr key={i}>
                        <td>{err.rowNumber}</td>
                        <td>{err.playerLabel}</td>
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
                        <th>Jugador</th>
                        <th>Documento</th>
                        <th>Equipo</th>
                        <th>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.validRows.map((row) => {
                        const t = teams.find((tm) => tm.id === row.current_team_id);
                        return (
                          <tr key={row.rowNumber}>
                            <td>{row.rowNumber}</td>
                            <td>
                              <strong>
                                {row.first_name} {row.last_name}
                              </strong>
                            </td>
                            <td>
                              {row.document_type}: {row.document_number}
                            </td>
                            <td>{t?.name ?? 'Sin equipo aún'}</td>
                            <td>{PLAYER_SPORT_STATUS_LABELS[row.sport_status]}</td>
                          </tr>
                        );
                      })}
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
