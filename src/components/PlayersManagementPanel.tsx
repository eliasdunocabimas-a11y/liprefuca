import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileCheck2, FileText, History, Plus, QrCode, ShieldAlert, UserCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog } from '../lib/audit';
import { generatePlayerCarnetPdf } from '../lib/carnetPdf';
import { calculateAgeYears, PLAYER_SPORT_STATUS_LABELS } from '../lib/playerImport';
import { evaluatePlayerEligibility, SUSPENSION_REASON_LABELS } from '../lib/disciplineEngine';
import { PlayerCameraCapture } from './PlayerCameraCapture';
import { PlayerImportCustomizer } from './PlayerImportCustomizer';
import type {
  Category,
  DisciplinaryFine,
  Division,
  ImportColumnTemplate,
  League,
  LeagueMemberRecord,
  Player,
  PlayerDocumentType,
  PlayerSportStatus,
  PlayerSuspension,
  PlayerTeamHistory,
  SportsModality,
  Team,
} from '../types/database';

interface PlayersManagementPanelProps {
  league: League;
  actorUserId: string;
}

export function PlayersManagementPanel({ league, actorUserId }: PlayersManagementPanelProps) {
  const [subTab, setSubTab] = useState<'list' | 'import'>('list');

  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [modalities, setModalities] = useState<SportsModality[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [leagueMembers, setLeagueMembers] = useState<LeagueMemberRecord[]>([]);
  const [importColumns, setImportColumns] = useState<ImportColumnTemplate[]>([]);

  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [teamHistory, setTeamHistory] = useState<PlayerTeamHistory[]>([]);
  const [playerFines, setPlayerFines] = useState<DisciplinaryFine[]>([]);
  const [playerSuspensions, setPlayerSuspensions] = useState<PlayerSuspension[]>([]);
  const [idDocSignedUrl, setIdDocSignedUrl] = useState<string | null>(null);
  const [minorAuthSignedUrl, setMinorAuthSignedUrl] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [docType, setDocType] = useState<PlayerDocumentType>('CI');
  const [docNumber, setDocNumber] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [nationality, setNationality] = useState('Venezolana');
  const [gender, setGender] = useState<'M' | 'F' | ''>('M');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [emergName, setEmergName] = useState('');
  const [emergPhone, setEmergPhone] = useState('');
  const [bloodType, setBloodType] = useState('');
  const [currentTeamId, setCurrentTeamId] = useState('');
  const [modalityId, setModalityId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [sportStatus, setSportStatus] = useState<PlayerSportStatus>('enabled');
  const [linkedUserId, setLinkedUserId] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    const [playersRes, teamsRes, modRes, catRes, divRes, colRes, memRes] = await Promise.all([
      supabase.from('players').select('*').eq('league_id', league.id).order('last_name'),
      supabase.from('teams').select('*').eq('league_id', league.id).order('name'),
      supabase.from('sports_modalities').select('*').eq('league_id', league.id).eq('is_active', true).order('name'),
      supabase.from('categories').select('*').eq('league_id', league.id).eq('is_active', true).order('sort_order'),
      supabase.from('divisions').select('*').eq('league_id', league.id).eq('is_active', true).order('sort_order'),
      supabase
        .from('import_column_templates')
        .select('*')
        .eq('league_id', league.id)
        .eq('entity_type', 'players')
        .order('sort_order'),
      supabase
        .from('league_members')
        .select('id, league_id, user_id, role_id, status, user_profiles(id, full_name, email), roles(id, name, slug)')
        .eq('league_id', league.id)
        .eq('status', 'active'),
    ]);

    const loadedMods = (modRes.data as SportsModality[]) ?? [];
    setPlayers((playersRes.data as Player[]) ?? []);
    setTeams((teamsRes.data as Team[]) ?? []);
    setModalities(loadedMods);
    setCategories((catRes.data as Category[]) ?? []);
    setDivisions((divRes.data as Division[]) ?? []);
    setImportColumns((colRes.data as ImportColumnTemplate[]) ?? []);
    setLeagueMembers((memRes.data as unknown as LeagueMemberRecord[]) ?? []);

    if (loadedMods.length > 0 && !modalityId) {
      setModalityId(loadedMods[0].id);
    }
  }, [league.id, modalityId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!supabase || !selectedPlayer) {
      setTeamHistory([]);
      setIdDocSignedUrl(null);
      setMinorAuthSignedUrl(null);
      return;
    }

    supabase
      .from('player_team_history')
      .select('*, teams(name), categories(name)')
      .eq('player_id', selectedPlayer.id)
      .order('start_date', { ascending: false })
      .then(({ data }) => setTeamHistory((data as unknown as PlayerTeamHistory[]) ?? []));

    supabase
      .from('disciplinary_fines')
      .select('*')
      .eq('player_id', selectedPlayer.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => setPlayerFines((data as DisciplinaryFine[]) ?? []));

    supabase
      .from('player_suspensions')
      .select('*')
      .eq('player_id', selectedPlayer.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => setPlayerSuspensions((data as PlayerSuspension[]) ?? []));

    if (selectedPlayer.id_document_path) {
      supabase.storage
        .from('player-documents')
        .createSignedUrl(selectedPlayer.id_document_path, 300)
        .then(({ data }) => setIdDocSignedUrl(data?.signedUrl ?? null));
    } else {
      setIdDocSignedUrl(null);
    }

    if (selectedPlayer.minor_authorization_path) {
      supabase.storage
        .from('player-documents')
        .createSignedUrl(selectedPlayer.minor_authorization_path, 300)
        .then(({ data }) => setMinorAuthSignedUrl(data?.signedUrl ?? null));
    } else {
      setMinorAuthSignedUrl(null);
    }
  }, [selectedPlayer]);

  function startEditPlayer(player: Player) {
    setSelectedPlayer(player);
    setFirstName(player.first_name);
    setLastName(player.last_name);
    setDocType(player.document_type);
    setDocNumber(player.document_number);
    setBirthDate(player.birth_date ?? '');
    setNationality(player.nationality);
    setGender(player.gender ?? '');
    setPhone(player.phone ?? '');
    setEmail(player.email ?? '');
    setEmergName(player.emergency_contact_name ?? '');
    setEmergPhone(player.emergency_contact_phone ?? '');
    setBloodType(player.blood_type ?? '');
    setCurrentTeamId(player.current_team_id ?? '');
    setModalityId(player.modality_id ?? modalities[0]?.id ?? '');
    setCategoryId(player.category_id ?? '');
    setDivisionId(player.division_id ?? '');
    setJerseyNumber(player.jersey_number !== null ? String(player.jersey_number) : '');
    setSportStatus(player.sport_status);
    setLinkedUserId(player.user_id ?? '');
    setCustomValues(player.custom_fields ?? {});
  }

  function clearForm() {
    setSelectedPlayer(null);
    setFirstName('');
    setLastName('');
    setDocNumber('');
    setBirthDate('');
    setPhone('');
    setEmail('');
    setEmergName('');
    setEmergPhone('');
    setBloodType('');
    setCurrentTeamId('');
    setJerseyNumber('');
    setSportStatus('enabled');
    setLinkedUserId('');
    setCustomValues({});
  }

  const categoriesForModality = categories.filter((c) => !modalityId || c.modality_id === modalityId);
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

  async function handleSavePlayer(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setFeedback(null);

    const payload = {
      league_id: league.id,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      document_type: docType,
      document_number: docNumber.trim(),
      birth_date: birthDate || null,
      nationality: nationality.trim() || 'Venezolana',
      gender: gender || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      emergency_contact_name: emergName.trim() || null,
      emergency_contact_phone: emergPhone.trim() || null,
      blood_type: bloodType.trim() || null,
      current_team_id: currentTeamId || null,
      modality_id: modalityId || null,
      category_id: effectiveCategoryId || null,
      division_id: effectiveDivisionId || null,
      jersey_number: jerseyNumber ? Number(jerseyNumber) : null,
      sport_status: sportStatus,
      user_id: linkedUserId || null,
      custom_fields: customValues,
      created_by: selectedPlayer ? undefined : actorUserId,
    };

    if (selectedPlayer) {
      const { data, error } = await supabase
        .from('players')
        .update(payload)
        .eq('id', selectedPlayer.id)
        .select('*')
        .single();
      if (error) {
        setFeedback({ type: 'error', text: error.message });
      } else if (data) {
        await recordAuditLog({
          leagueId: league.id,
          actorUserId,
          entityType: 'player',
          entityId: selectedPlayer.id,
          action: 'update',
          newData: { document_number: docNumber.trim(), sport_status: sportStatus },
        });
        setSelectedPlayer(data as Player);
        await loadData();
        setFeedback({ type: 'success', text: 'Ficha del jugador actualizada.' });
      }
    } else {
      const { data, error } = await supabase.from('players').insert(payload).select('*').single();
      if (error) {
        setFeedback({ type: 'error', text: error.message });
      } else if (data) {
        await recordAuditLog({
          leagueId: league.id,
          actorUserId,
          entityType: 'player',
          entityId: data.id,
          action: 'create',
          newData: { name: `${firstName.trim()} ${lastName.trim()}`, document_number: docNumber.trim() },
        });
        setSelectedPlayer(data as Player);
        await loadData();
        setFeedback({ type: 'success', text: 'Jugador registrado. Ya puedes cargar foto, adjuntos y carnet PDF.' });
      }
    }
    setBusy(false);
  }

  async function handleUploadPlayerPhoto(file: File) {
    if (!supabase || !selectedPlayer) return;
    setBusy(true);
    setFeedback(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${league.id}/players/${selectedPlayer.id}/photo.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('league-assets')
      .upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' });

    if (uploadErr) {
      setFeedback({ type: 'error', text: uploadErr.message });
      setBusy(false);
      return;
    }

    const { data: urlData } = supabase.storage.from('league-assets').getPublicUrl(path);
    const photoUrl = `${urlData.publicUrl}?v=${Date.now()}`;

    const { data, error } = await supabase
      .from('players')
      .update({ photo_url: photoUrl })
      .eq('id', selectedPlayer.id)
      .select('*')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      setSelectedPlayer(data as Player);
      await loadData();
      setFeedback({ type: 'success', text: 'Fotografía actualizada en la ficha y carnet QR.' });
    }
    setBusy(false);
  }

  async function handleUploadPrivateDoc(
    kind: 'id_document' | 'minor_authorization',
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file || !supabase || !selectedPlayer) return;
    setBusy(true);
    setFeedback(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${league.id}/players/${selectedPlayer.id}/${kind}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('player-documents')
      .upload(path, file, { upsert: true, contentType: file.type });

    if (uploadErr) {
      setFeedback({ type: 'error', text: uploadErr.message });
      setBusy(false);
      return;
    }

    const patch =
      kind === 'id_document' ? { id_document_path: path } : { minor_authorization_path: path };

    const { data, error } = await supabase
      .from('players')
      .update(patch)
      .eq('id', selectedPlayer.id)
      .select('*')
      .single();

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await recordAuditLog({
        leagueId: league.id,
        actorUserId,
        entityType: 'player_document',
        entityId: selectedPlayer.id,
        action: `upload_${kind}`,
      });
      setSelectedPlayer(data as Player);
      await loadData();
      setFeedback({ type: 'success', text: 'Documento privado guardado de forma segura.' });
    }
    setBusy(false);
  }

  async function handleDownloadCarnet(player: Player) {
    const team = teams.find((t) => t.id === player.current_team_id);
    const cat = categories.find((c) => c.id === player.category_id);
    const div = divisions.find((d) => d.id === player.division_id);
    await generatePlayerCarnetPdf({
      player,
      league,
      teamName: team?.name ?? null,
      categoryName: cat?.name ?? null,
      divisionName: div?.name ?? null,
    });
  }

  const computedAge = calculateAgeYears(birthDate);
  const filteredPlayers = players.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      `${p.first_name} ${p.last_name}`.toLowerCase().includes(q) ||
      p.document_number.toLowerCase().includes(q) ||
      p.registration_number.toLowerCase().includes(q)
    );
  });

  return (
    <div className="form-stack">
      <div className="subnav-tabs">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'list' ? 'active' : ''}`}
          onClick={() => setSubTab('list')}
        >
          Jugadores y Ficha Digital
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
          <form className="card form-stack" onSubmit={handleSavePlayer}>
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <h3>
                <UserCheck size={16} />{' '}
                {selectedPlayer
                  ? `Editar ficha (${selectedPlayer.registration_number})`
                  : 'Registrar jugador manualmente'}
              </h3>
              {selectedPlayer && (
                <button type="button" className="btn-secondary" onClick={clearForm}>
                  + Nuevo jugador
                </button>
              )}
            </div>

            <div className="form-grid">
              <label className="field-label">
                Nombres
                <input
                  className="field-input"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </label>
              <label className="field-label">
                Apellidos
                <input
                  className="field-input"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </label>
              <label className="field-label">
                Tipo de documento
                <select
                  className="field-select"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as PlayerDocumentType)}
                >
                  <option value="CI">Cédula de Identidad</option>
                  <option value="Pasaporte">Pasaporte</option>
                  <option value="Licencia">Licencia de conducir</option>
                </select>
              </label>
              <label className="field-label">
                Documento de identidad
                <input
                  className="field-input"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  required
                />
              </label>
              <label className="field-label">
                Fecha nacimiento {computedAge !== null ? `(${computedAge} años)` : ''}
                <input
                  type="date"
                  className="field-input"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </label>
              <label className="field-label">
                Nacionalidad
                <input
                  className="field-input"
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                />
              </label>
              <label className="field-label">
                Género
                <select
                  className="field-select"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'M' | 'F' | '')}
                >
                  <option value="M">Masculino</option>
                  <option value="F">Femenino (+2 años Art. 8°)</option>
                </select>
              </label>
              <label className="field-label">
                Teléfono
                <input
                  className="field-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <label className="field-label">
                Correo electrónico
                <input
                  type="email"
                  className="field-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field-label">
                Contacto de emergencia
                <input
                  className="field-input"
                  value={emergName}
                  onChange={(e) => setEmergName(e.target.value)}
                />
              </label>
              <label className="field-label">
                Teléfono de emergencia
                <input
                  className="field-input"
                  value={emergPhone}
                  onChange={(e) => setEmergPhone(e.target.value)}
                />
              </label>
              <label className="field-label">
                Tipo de sangre
                <input
                  className="field-input"
                  value={bloodType}
                  onChange={(e) => setBloodType(e.target.value)}
                  placeholder="Ej. O+, A-"
                />
              </label>
              <label className="field-label">
                Equipo actual
                <select
                  className="field-select"
                  value={currentTeamId}
                  onChange={(e) => setCurrentTeamId(e.target.value)}
                >
                  <option value="">Sin equipo asignado</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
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
                Número de camiseta
                <input
                  type="number"
                  className="field-input"
                  value={jerseyNumber}
                  onChange={(e) => setJerseyNumber(e.target.value)}
                />
              </label>
              <label className="field-label">
                Estado deportivo
                <select
                  className="field-select"
                  value={sportStatus}
                  onChange={(e) => setSportStatus(e.target.value as PlayerSportStatus)}
                >
                  {Object.entries(PLAYER_SPORT_STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Cuenta vinculada (Portal del Jugador)
                <select
                  className="field-select"
                  value={linkedUserId}
                  onChange={(e) => setLinkedUserId(e.target.value)}
                >
                  <option value="">Sin cuenta vinculada</option>
                  {leagueMembers.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.user_profiles?.full_name || m.user_profiles?.email || m.user_id} (
                      {m.roles?.name ?? 'Miembro'})
                    </option>
                  ))}
                </select>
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
                <Plus size={15} /> {selectedPlayer ? 'Guardar cambios' : 'Registrar jugador'}
              </button>
            </div>
          </form>

          {selectedPlayer && (
            <div className="grid-two">
              <div className="card form-stack">
                <h3>Fotografía y Carnet QR</h3>
                <PlayerCameraCapture
                  currentPhotoUrl={selectedPlayer.photo_url}
                  disabled={busy}
                  onCaptureFile={handleUploadPlayerPhoto}
                />
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => handleDownloadCarnet(selectedPlayer)}
                  >
                    <QrCode size={15} /> Descargar Carnet PDF con QR
                  </button>
                </div>
              </div>

              <div className="card form-stack">
                <h3>Documentos Privados (Art. 8° y 14°)</h3>
                <p className="muted">
                  Almacenados en bucket privado; nunca visibles en el portal público ni al escanear
                  el QR.
                </p>
                <div className="row-actions">
                  <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                    <FileText size={14} /> Subir foto documento identidad
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => handleUploadPrivateDoc('id_document', e)}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {idDocSignedUrl && (
                    <a
                      href={idDocSignedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="badge"
                    >
                      <FileCheck2 size={14} /> Ver documento
                    </a>
                  )}
                </div>

                <div className="row-actions">
                  <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                    <FileText size={14} /> Autorización menor (Libre)
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => handleUploadPrivateDoc('minor_authorization', e)}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {minorAuthSignedUrl && (
                    <a
                      href={minorAuthSignedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="badge"
                    >
                      <FileCheck2 size={14} /> Ver autorización
                    </a>
                  )}
                </div>
              </div>

              <div className="card form-stack">
                <h3>
                  <History size={15} /> Historial de equipos
                </h3>
                {teamHistory.length === 0 ? (
                  <p className="muted">Sin movimientos de equipo registrados aún.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                    {teamHistory.map((h) => (
                      <li key={h.id}>
                        <strong>{h.teams?.name ?? 'Equipo'}</strong> ({h.start_date}
                        {h.end_date ? ` → ${h.end_date}` : ' → Actual'}) — {h.notes}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="card form-stack">
                <h3>
                  <ShieldAlert size={15} /> Historial de sanciones, tarjetas y multas
                </h3>
                {(() => {
                  const elig = evaluatePlayerEligibility(
                    selectedPlayer.id,
                    playerSuspensions,
                    playerFines
                  );
                  return (
                    <>
                      <p className="muted" style={{ margin: 0 }}>
                        Estado actual:{' '}
                        <strong>{PLAYER_SPORT_STATUS_LABELS[selectedPlayer.sport_status]}</strong>
                        {elig.pendingFinesTotal > 0 &&
                          ` — Multas pendientes: $${elig.pendingFinesTotal.toFixed(2)}`}
                      </p>
                      {elig.upcomingEnablementAlert && (
                        <div className="badge">{elig.upcomingEnablementAlert}</div>
                      )}
                    </>
                  );
                })()}
                {playerSuspensions.length === 0 && playerFines.length === 0 ? (
                  <p className="muted">Sin sanciones ni multas registradas aún.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                    {playerSuspensions.map((s) => (
                      <li key={s.id}>
                        <strong>{SUSPENSION_REASON_LABELS[s.reason_type]}</strong> — {s.reason_detail}{' '}
                        ({s.is_pedagogical
                          ? 'Pedagógica'
                          : s.measure_unit === 'matches'
                            ? `${s.matches_served}/${s.matches_total} juego(s)`
                            : `Hasta ${s.end_date ?? '—'}`}{' '}
                        — {s.status})
                      </li>
                    ))}
                    {playerFines.map((f) => (
                      <li key={f.id}>
                        Multa ${Number(f.amount).toFixed(2)} ({f.source_type}) —{' '}
                        <strong>
                          {f.status === 'pending'
                            ? 'Pendiente de pago'
                            : f.status === 'paid'
                              ? 'Pagada'
                              : 'Exonerada'}
                        </strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div className="card">
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <h3>Jugadores registrados ({filteredPlayers.length})</h3>
              <input
                className="field-input"
                style={{ maxWidth: 260 }}
                placeholder="Buscar nombre, cédula o registro..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Registro</th>
                    <th>Jugador</th>
                    <th>Documento</th>
                    <th>Equipo</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPlayers.map((player) => {
                    const team = teams.find((t) => t.id === player.current_team_id);
                    return (
                      <tr key={player.id}>
                        <td>
                          <code>{player.registration_number}</code>
                        </td>
                        <td>
                          <strong>
                            {player.first_name} {player.last_name}
                          </strong>
                        </td>
                        <td>
                          {player.document_type}: {player.document_number}
                        </td>
                        <td>{team?.name ?? 'Sin equipo'}</td>
                        <td>
                          <span className="badge-neutral">
                            {PLAYER_SPORT_STATUS_LABELS[player.sport_status]}
                          </span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => startEditPlayer(player)}
                            >
                              Ver / Editar
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => handleDownloadCarnet(player)}
                            >
                              <QrCode size={14} /> PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredPlayers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        No hay jugadores registrados todavía.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <PlayerImportCustomizer
          leagueId={league.id}
          actorUserId={actorUserId}
          columns={importColumns}
          modalities={modalities}
          categories={categories}
          divisions={divisions}
          teams={teams}
          existingPlayers={players}
          onReload={loadData}
        />
      )}
    </div>
  );
}
