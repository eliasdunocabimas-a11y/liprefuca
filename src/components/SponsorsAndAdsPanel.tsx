import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { BarChart3, Download, FileSpreadsheet, ImagePlus, Megaphone, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import {
  aggregateAdMetrics,
  downloadSponsorsTemplateXlsx,
  parseSponsorsImportFile,
  type ParsedSponsorImportRow,
} from '../lib/mediaAndAds';
import type {
  AdCampaign,
  AdCampaignStatus,
  AdEvent,
  AdPlacement,
  Sponsor,
} from '../types/database';

interface SponsorsAndAdsPanelProps {
  leagueId: string;
  actorUserId: string;
}

export function SponsorsAndAdsPanel({ leagueId, actorUserId }: SponsorsAndAdsPanelProps) {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [adEvents, setAdEvents] = useState<AdEvent[]>([]);

  // Form Patrocinador
  const [sName, setSName] = useState('');
  const [sContact, setSContact] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sAmount, setSAmount] = useState('0');
  const [sPayStatus, setSPayStatus] = useState<'pending' | 'paid' | 'overdue'>('pending');
  const [sPayRef, setSPayRef] = useState('');
  const [sStart, setSStart] = useState('');
  const [sEnd, setSEnd] = useState('');

  // Form Campaña (PUB-01B)
  const [cSponsorId, setCSponsorId] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cPlacement, setCPlacement] = useState<AdPlacement>('entry_interstitial');
  const [cImageUrl, setCImageUrl] = useState('');
  const [cTargetUrl, setCTargetUrl] = useState('');
  const [cCta, setCCta] = useState('Ver más');
  const [cStart, setCStart] = useState(new Date().toISOString().slice(0, 10));
  const [cEnd, setCEnd] = useState(
    new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [cLaunchDelay, setCLaunchDelay] = useState('5');
  const [cSkipAfter, setCSkipAfter] = useState('5');
  const [cEffectiveSec, setCEffectiveSec] = useState('3');
  const [cFreqMode, setCFreqMode] = useState<'once_per_session' | 'once_per_hours'>(
    'once_per_session'
  );
  const [cFreqHours, setCFreqHours] = useState('24');

  const [sponsorImportRows, setSponsorImportRows] = useState<ParsedSponsorImportRow[] | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [spRes, camRes, evRes] = await Promise.all([
      supabase.from('sponsors').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('ad_campaigns').select('*').eq('league_id', leagueId).order('created_at', { ascending: false }),
      supabase.from('ad_events').select('*').eq('league_id', leagueId),
    ]);

    const loadedSp = (spRes.data as Sponsor[]) ?? [];
    setSponsors(loadedSp);
    setCampaigns((camRes.data as AdCampaign[]) ?? []);
    setAdEvents((evRes.data as AdEvent[]) ?? []);
    if (loadedSp.length > 0 && !cSponsorId) {
      setCSponsorId(loadedSp[0].id);
    }
  }, [leagueId, cSponsorId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateSponsor(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !sName.trim()) return;
    setBusy(true);
    setFeedback(null);

    const { data, error } = await supabase
      .from('sponsors')
      .insert({
        league_id: leagueId,
        name: sName.trim(),
        contact_name: sContact.trim() || null,
        contact_phone: sPhone.trim() || null,
        contact_email: sEmail.trim() || null,
        contract_amount: Number(sAmount) || 0,
        payment_status: sPayStatus,
        payment_reference: sPayRef.trim() || null,
        contract_start: sStart || null,
        contract_end: sEnd || null,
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
        entityType: 'sponsor',
        entityId: data.id,
        action: 'create',
        newData: { name: sName.trim(), contract_amount: Number(sAmount) || 0 },
      });
      setSName('');
      setSContact('');
      setSPhone('');
      setSEmail('');
      setSPayRef('');
      await loadData();
      setFeedback({ type: 'success', text: 'Patrocinador y contrato registrados.' });
    }
    setBusy(false);
  }

  async function handleUploadBanner(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !supabase) return;
    setUploadingBanner(true);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png';
    const path = `${leagueId}/ads/${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('league-assets')
      .upload(path, file, { upsert: true, contentType: file.type });
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      const { data } = supabase.storage.from('league-assets').getPublicUrl(path);
      setCImageUrl(data.publicUrl);
    }
    setUploadingBanner(false);
    event.target.value = '';
  }

  async function handleCreateCampaign(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !cSponsorId || !cTitle.trim() || !cImageUrl.trim()) return;
    setBusy(true);
    setFeedback(null);

    const { data, error } = await supabase
      .from('ad_campaigns')
      .insert({
        league_id: leagueId,
        sponsor_id: cSponsorId,
        title: cTitle.trim(),
        placement: cPlacement,
        image_url: cImageUrl.trim(),
        target_url: cTargetUrl.trim() || null,
        cta_text: cCta.trim() || null,
        start_date: cStart,
        end_date: cEnd,
        status: 'active',
        launch_delay_seconds: Math.max(0, Number(cLaunchDelay) || 5),
        skip_after_seconds: Math.max(0, Number(cSkipAfter) || 5),
        effective_view_seconds: Math.max(1, Number(cEffectiveSec) || 3),
        frequency_mode: cFreqMode,
        frequency_hours: Math.max(1, Number(cFreqHours) || 24),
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
        entityType: 'ad_campaign',
        entityId: data.id,
        action: 'create',
        newData: { title: cTitle.trim(), placement: cPlacement },
      });
      setCTitle('');
      setCImageUrl('');
      setCTargetUrl('');
      await loadData();
      setFeedback({ type: 'success', text: 'Campaña publicitaria publicada y activa.' });
    }
    setBusy(false);
  }

  async function handleToggleCampaignStatus(c: AdCampaign, nextStatus: AdCampaignStatus) {
    if (!supabase) return;
    await supabase.from('ad_campaigns').update({ status: nextStatus }).eq('id', c.id);
    await loadData();
  }

  const metrics = aggregateAdMetrics(campaigns, adEvents);

  return (
    <div className="form-stack">
      {feedback && (
        <div className={feedback.type === 'error' ? 'error-banner' : 'success-banner'}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <h3>
          <Megaphone size={16} /> Patrocinadores y Publicidad (Administración Exclusiva LIPRE FUCA)
        </h3>
        <p className="muted" style={{ margin: 0 }}>
          El patrocinador contrata y paga sin acceso administrativo al panel. La publicidad de entrada
          se muestra únicamente a invitados (una vez por sesión), dejando espacio al enlace de acceso
          de usuarios antes de mostrarse, con botón Saltar tras 5 s y visualización efectiva a partir
          de 3 s.
        </p>
      </div>

      <div className="grid-two">
        <form className="card form-stack" onSubmit={handleCreateSponsor}>
          <h4>Registrar Patrocinador y Contrato</h4>
          <label className="field-label">
            Nombre del patrocinador / empresa
            <input
              className="field-input"
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              required
            />
          </label>
          <div className="form-grid">
            <label className="field-label">
              Contacto
              <input
                className="field-input"
                value={sContact}
                onChange={(e) => setSContact(e.target.value)}
              />
            </label>
            <label className="field-label">
              Teléfono
              <input
                className="field-input"
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
              />
            </label>
            <label className="field-label">
              Correo
              <input
                type="email"
                className="field-input"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
              />
            </label>
            <label className="field-label">
              Monto contrato (USD)
              <input
                type="number"
                step="0.01"
                className="field-input"
                value={sAmount}
                onChange={(e) => setSAmount(e.target.value)}
              />
            </label>
            <label className="field-label">
              Estado de pago
              <select
                className="field-select"
                value={sPayStatus}
                onChange={(e) => setSPayStatus(e.target.value as 'pending' | 'paid' | 'overdue')}
              >
                <option value="pending">Pendiente</option>
                <option value="paid">Pagado</option>
                <option value="overdue">Vencido</option>
              </select>
            </label>
            <label className="field-label">
              Ref comprobante
              <input
                className="field-input"
                value={sPayRef}
                onChange={(e) => setSPayRef(e.target.value)}
              />
            </label>
            <label className="field-label">
              Inicio contrato
              <input
                type="date"
                className="field-input"
                value={sStart}
                onChange={(e) => setSStart(e.target.value)}
              />
            </label>
            <label className="field-label">
              Vencimiento
              <input
                type="date"
                className="field-input"
                value={sEnd}
                onChange={(e) => setSEnd(e.target.value)}
              />
            </label>
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={busy}>
              <Plus size={14} /> Guardar patrocinador
            </button>
          </div>
        </form>

        <form className="card form-stack" onSubmit={handleCreateCampaign}>
          <h4>Crear Campaña Publicitaria</h4>
          <label className="field-label">
            Patrocinador
            <select
              className="field-select"
              value={cSponsorId}
              onChange={(e) => setCSponsorId(e.target.value)}
              required
            >
              <option value="">Seleccionar patrocinador</option>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.payment_status})
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            <label className="field-label">
              Título campaña
              <input
                className="field-input"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Ubicación
              <select
                className="field-select"
                value={cPlacement}
                onChange={(e) => setCPlacement(e.target.value as AdPlacement)}
              >
                <option value="entry_interstitial">Publicidad de entrada (invitados)</option>
                <option value="home_banner">Banner pantalla principal</option>
              </select>
            </label>
          </div>
          <label className="field-label">
            Imagen / Banner (URL o sube archivo)
            <input
              className="field-input"
              value={cImageUrl}
              onChange={(e) => setCImageUrl(e.target.value)}
              required
              placeholder="https://..."
            />
          </label>
          <div className="row-actions">
            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
              <ImagePlus size={14} /> {uploadingBanner ? 'Subiendo...' : 'Subir banner'}
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                disabled={uploadingBanner}
                onChange={handleUploadBanner}
              />
            </label>
            <input
              className="field-input"
              style={{ flex: 1 }}
              value={cTargetUrl}
              onChange={(e) => setCTargetUrl(e.target.value)}
              placeholder="URL destino al hacer clic (opcional)"
            />
          </div>
          <div className="form-grid">
            <label className="field-label">
              Inicio
              <input
                type="date"
                className="field-input"
                value={cStart}
                onChange={(e) => setCStart(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Fin
              <input
                type="date"
                className="field-input"
                value={cEnd}
                onChange={(e) => setCEnd(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Espera antes de lanzar (s)
              <input
                type="number"
                className="field-input"
                value={cLaunchDelay}
                onChange={(e) => setCLaunchDelay(e.target.value)}
              />
            </label>
            <label className="field-label">
              Segundos para &quot;Saltar&quot;
              <input
                type="number"
                className="field-input"
                value={cSkipAfter}
                onChange={(e) => setCSkipAfter(e.target.value)}
              />
            </label>
            <label className="field-label">
              Visualización efectiva (s)
              <input
                type="number"
                className="field-input"
                value={cEffectiveSec}
                onChange={(e) => setCEffectiveSec(e.target.value)}
              />
            </label>
            <label className="field-label">
              Frecuencia
              <select
                className="field-select"
                value={cFreqMode}
                onChange={(e) =>
                  setCFreqMode(e.target.value as 'once_per_session' | 'once_per_hours')
                }
              >
                <option value="once_per_session">1 vez al entrar (sesión)</option>
                <option value="once_per_hours">Cada X horas</option>
              </select>
            </label>
            {cFreqMode === 'once_per_hours' && (
              <label className="field-label">
                Horas entre apariciones
                <input
                  type="number"
                  className="field-input"
                  value={cFreqHours}
                  onChange={(e) => setCFreqHours(e.target.value)}
                />
              </label>
            )}
            <label className="field-label">
              Texto botón CTA
              <input
                className="field-input"
                value={cCta}
                onChange={(e) => setCCta(e.target.value)}
              />
            </label>
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={busy || sponsors.length === 0}>
              Publicar campaña
            </button>
          </div>
        </form>
      </div>

      <div className="card form-stack">
        <h4>
          <BarChart3 size={15} /> Campañas y Métricas Diferenciadas (Impresión vs Visualización
          Efectiva vs Clic)
        </h4>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Campaña</th>
                <th>Patrocinador</th>
                <th>Ubicación</th>
                <th>Impresiones</th>
                <th>Vis. Efectivas</th>
                <th>Clics</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const sp = sponsors.find((s) => s.id === c.sponsor_id);
                const m = metrics.find((x) => x.campaignId === c.id);
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.title}</strong>
                    </td>
                    <td>{sp?.name ?? '—'}</td>
                    <td>
                      {c.placement === 'entry_interstitial'
                        ? 'Entrada invitados'
                        : 'Banner principal'}
                    </td>
                    <td>{m?.impressions ?? 0}</td>
                    <td>
                      {m?.effectiveViews ?? 0} ({m?.effectiveRatePct ?? 0}%)
                    </td>
                    <td>
                      {m?.clicks ?? 0} ({m?.ctrPct ?? 0}%)
                    </td>
                    <td>
                      <span className={c.status === 'active' ? 'badge' : 'badge-neutral'}>
                        {c.status}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        {c.status === 'active' ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => handleToggleCampaignStatus(c, 'paused')}
                          >
                            Pausar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => handleToggleCampaignStatus(c, 'active')}
                          >
                            Activar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {campaigns.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">
                    Sin campañas publicitarias creadas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card form-stack">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <h4 style={{ margin: 0 }}>Carga masiva de Patrocinadores (Excel / CSV)</h4>
          <div className="row-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadSponsorsTemplateXlsx()}
            >
              <Download size={14} /> Plantilla (.xlsx)
            </button>
            <label className="btn-primary" style={{ cursor: 'pointer' }}>
              <FileSpreadsheet size={14} /> Importar Excel
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const rows = await parseSponsorsImportFile(file);
                  setSponsorImportRows(rows);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
        {sponsorImportRows && (
          <div className="perm-group row-actions" style={{ justifyContent: 'space-between' }}>
            <span>
              Vista previa: {sponsorImportRows.filter((r) => r.errors.length === 0).length} válido(s)
            </span>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={async () => {
                if (!supabase) return;
                setBusy(true);
                let inserted = 0;
                for (const r of sponsorImportRows.filter((x) => x.errors.length === 0)) {
                  const { error } = await supabase.from('sponsors').insert({
                    league_id: leagueId,
                    name: r.name,
                    contact_name: r.contactName,
                    contact_phone: r.contactPhone,
                    contact_email: r.contactEmail,
                    contract_amount: r.contractAmount,
                    payment_status: r.paymentStatus,
                    contract_start: r.contractStart,
                    contract_end: r.contractEnd,
                    created_by: actorUserId,
                  });
                  if (!error) inserted += 1;
                }
                setSponsorImportRows(null);
                await loadData();
                setFeedback({ type: 'success', text: `Se importaron ${inserted} patrocinador(es).` });
                setBusy(false);
              }}
            >
              Confirmar importación
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
