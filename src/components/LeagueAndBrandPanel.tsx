import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Save } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import type { League } from '../types/database';

interface LeagueAndBrandPanelProps {
  leagues: League[];
  selectedLeague: League | null;
  onSelectLeague: (leagueId: string) => void;
  isSuperAdmin: boolean;
  canManageLeague: boolean;
  actorUserId: string;
  onUpdated: () => Promise<void>;
}

export function LeagueAndBrandPanel({
  leagues,
  selectedLeague,
  onSelectLeague,
  isSuperAdmin,
  canManageLeague,
  actorUserId,
  onUpdated,
}: LeagueAndBrandPanelProps) {
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [rif, setRif] = useState('');
  const [city, setCity] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#C8102E');
  const [secondaryColor, setSecondaryColor] = useState('#FFFFFF');
  const [isActive, setIsActive] = useState(true);
  const [refereeEditWindowHours, setRefereeEditWindowHours] = useState('72');

  const [newLeagueName, setNewLeagueName] = useState('');
  const [newLeagueShortName, setNewLeagueShortName] = useState('');
  const [newLeagueRif, setNewLeagueRif] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedLeague) return;
    setName(selectedLeague.name);
    setShortName(selectedLeague.short_name);
    setRif(selectedLeague.rif ?? '');
    setCity(selectedLeague.city ?? '');
    setPrimaryColor(selectedLeague.primary_color);
    setSecondaryColor(selectedLeague.secondary_color);
    setIsActive(selectedLeague.is_active);
    setRefereeEditWindowHours(String(selectedLeague.referee_edit_window_hours ?? 72));
  }, [selectedLeague]);

  async function handleSaveLeague(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !selectedLeague) return;
    setSaving(true);
    setFeedback(null);

    const oldData = {
      name: selectedLeague.name,
      short_name: selectedLeague.short_name,
      rif: selectedLeague.rif,
      city: selectedLeague.city,
      primary_color: selectedLeague.primary_color,
      secondary_color: selectedLeague.secondary_color,
      is_active: selectedLeague.is_active,
      referee_edit_window_hours: selectedLeague.referee_edit_window_hours ?? 72,
    };

    const parsedHours = Math.max(0, Math.min(720, Math.round(Number(refereeEditWindowHours) || 0)));

    const newData = {
      name: name.trim(),
      short_name: shortName.trim(),
      rif: rif.trim() || null,
      city: city.trim() || null,
      primary_color: primaryColor,
      secondary_color: secondaryColor,
      is_active: isActive,
      referee_edit_window_hours: parsedHours,
    };

    const { error } = await supabase.from('leagues').update(newData).eq('id', selectedLeague.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId: selectedLeague.id,
        actorUserId,
        entityType: 'league',
        entityId: selectedLeague.id,
        action: 'update',
        oldData,
        newData,
      });
      await onUpdated();
      setFeedback({ type: 'success', text: 'Datos e identidad de la liga actualizados.' });
    }
    setSaving(false);
  }

  async function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !supabase || !selectedLeague) return;

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.type)) {
      setFeedback({ type: 'error', text: 'Formato no permitido. Usa PNG, JPG, WEBP o SVG.' });
      return;
    }

    setUploadingLogo(true);
    setFeedback(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png';
    const filePath = `${selectedLeague.id}/logo.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('league-assets')
      .upload(filePath, file, { upsert: true, contentType: file.type });

    if (uploadError) {
      setFeedback({ type: 'error', text: uploadError.message });
      setUploadingLogo(false);
      return;
    }

    const { data: urlData } = supabase.storage.from('league-assets').getPublicUrl(filePath);
    const cacheBustedUrl = `${urlData.publicUrl}?v=${Date.now()}`;

    const { error: updateError } = await supabase
      .from('leagues')
      .update({ logo_url: cacheBustedUrl })
      .eq('id', selectedLeague.id);

    if (updateError) {
      setFeedback({ type: 'error', text: updateError.message });
    } else {
      await recordAuditLog({
        leagueId: selectedLeague.id,
        actorUserId,
        entityType: 'league_logo',
        entityId: selectedLeague.id,
        action: 'upload_logo',
        oldData: { logo_url: selectedLeague.logo_url },
        newData: { logo_url: cacheBustedUrl },
      });
      await onUpdated();
      setFeedback({ type: 'success', text: 'Logo oficial cargado y aplicado correctamente.' });
    }

    setUploadingLogo(false);
  }

  async function handleCreateLeague(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !isSuperAdmin) return;
    setSaving(true);
    setFeedback(null);

    const slug = slugify(newLeagueShortName || newLeagueName);
    const { data, error } = await supabase
      .from('leagues')
      .insert({
        name: newLeagueName.trim(),
        short_name: newLeagueShortName.trim(),
        slug,
        rif: newLeagueRif.trim() || null,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId: data.id,
        actorUserId,
        entityType: 'league',
        entityId: data.id,
        action: 'create',
        newData: { name: newLeagueName.trim(), short_name: newLeagueShortName.trim(), slug },
      });
      setNewLeagueName('');
      setNewLeagueShortName('');
      setNewLeagueRif('');
      await onUpdated();
      onSelectLeague(data.id);
      setFeedback({ type: 'success', text: 'Nueva liga creada con aislamiento independiente.' });
    }
    setSaving(false);
  }

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <h3>Liga seleccionada</h3>
        <div className="row-actions">
          <select
            className="field-select"
            value={selectedLeague?.id ?? ''}
            onChange={(e) => onSelectLeague(e.target.value)}
            aria-label="Seleccionar liga"
          >
            {leagues.map((league) => (
              <option key={league.id} value={league.id}>
                {league.short_name} — {league.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedLeague && canManageLeague && (
        <div className="grid-two">
          <form className="card form-stack" onSubmit={handleSaveLeague}>
            <h3>Datos e identidad de la liga</h3>
            <label className="field-label">
              Nombre completo
              <input
                className="field-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <div className="form-grid">
              <label className="field-label">
                Nombre corto / Siglas
                <input
                  className="field-input"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  required
                />
              </label>
              <label className="field-label">
                RIF / Registro legal
                <input
                  className="field-input"
                  value={rif}
                  onChange={(e) => setRif(e.target.value)}
                />
              </label>
            </div>
            <label className="field-label">
              Ciudad / Sede
              <input
                className="field-input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </label>
            <div className="form-grid">
              <label className="field-label">
                Color primario
                <input
                  type="color"
                  className="field-input"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                />
              </label>
              <label className="field-label">
                Color secundario
                <input
                  type="color"
                  className="field-input"
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value)}
                />
              </label>
            </div>
            <label className="field-label">
              Ventana para que el árbitro edite un acta aprobada (horas)
              <input
                type="number"
                min={0}
                max={720}
                className="field-input"
                value={refereeEditWindowHours}
                onChange={(e) => setRefereeEditWindowHours(e.target.value)}
              />
              <span className="muted" style={{ fontSize: '0.78rem' }}>
                Por defecto 72 horas (3 días). Coloca 0 para bloquear ediciones del árbitro tras aprobarse.
              </span>
            </label>
            <label className="field-inline">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              Liga activa en portal público
            </label>
            <div>
              <button type="submit" className="btn-primary" disabled={saving}>
                <Save size={15} /> {saving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>

          <div className="card form-stack">
            <h3>Logo oficial cargable</h3>
            <p className="muted">
              Sube o reemplaza el logo oficial de la liga. Se aplicará en encabezados, carnets y
              reportes.
            </p>
            <div className="brand-block">
              <div className="logo-placeholder" style={{ width: 84, height: 84 }}>
                {selectedLeague.logo_url ? (
                  <img src={selectedLeague.logo_url} alt={`Logo ${selectedLeague.short_name}`} />
                ) : (
                  <span>{selectedLeague.short_name.slice(0, 2)}</span>
                )}
              </div>
              <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                <ImagePlus size={16} />
                {uploadingLogo ? 'Subiendo...' : 'Cargar / reemplazar logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoUpload}
                  style={{ display: 'none' }}
                  disabled={uploadingLogo}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <form className="card form-stack" onSubmit={handleCreateLeague}>
          <h3>Crear nueva liga independiente (Super Admin)</h3>
          <div className="form-grid">
            <label className="field-label">
              Nombre completo de la liga
              <input
                className="field-input"
                value={newLeagueName}
                onChange={(e) => setNewLeagueName(e.target.value)}
                placeholder="Ej. Liga Municipal de Fútbol"
                required
              />
            </label>
            <label className="field-label">
              Siglas
              <input
                className="field-input"
                value={newLeagueShortName}
                onChange={(e) => setNewLeagueShortName(e.target.value)}
                placeholder="Ej. LMF"
                required
              />
            </label>
            <label className="field-label">
              RIF / Identificador
              <input
                className="field-input"
                value={newLeagueRif}
                onChange={(e) => setNewLeagueRif(e.target.value)}
                placeholder="Opcional"
              />
            </label>
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={saving}>
              <Plus size={15} /> Crear liga
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
