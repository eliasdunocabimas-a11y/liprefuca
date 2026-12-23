import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, Save, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { recordAuditLog, slugify } from '../lib/audit';
import type {
  LeagueMemberRecord,
  PermissionItem,
  RoleDefinition,
  RolePermissionLink,
} from '../types/database';

interface RbacManagementPanelProps {
  leagueId: string;
  actorUserId: string;
  canManageRoles: boolean;
  canManageMembers: boolean;
  onChanged: () => Promise<void>;
}

export function RbacManagementPanel({
  leagueId,
  actorUserId,
  canManageRoles,
  canManageMembers,
  onChanged,
}: RbacManagementPanelProps) {
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [rolePerms, setRolePerms] = useState<RolePermissionLink[]>([]);
  const [members, setMembers] = useState<LeagueMemberRecord[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');

  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  const [newUserFullName, setNewUserFullName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [assignRoleId, setAssignRoleId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!supabase || !leagueId) return;
    const [rolesRes, permsRes, rpRes, memRes] = await Promise.all([
      supabase.from('roles').select('*').eq('league_id', leagueId).order('name'),
      supabase.from('permissions').select('*').order('module').order('name'),
      supabase.from('role_permissions').select('id, role_id, permission_id'),
      supabase
        .from('league_members')
        .select('id, league_id, user_id, role_id, status, user_profiles(id, full_name, email), roles(id, name, slug)')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false }),
    ]);

    const loadedRoles = (rolesRes.data as RoleDefinition[]) ?? [];
    setRoles(loadedRoles);
    setPermissions((permsRes.data as PermissionItem[]) ?? []);
    setRolePerms((rpRes.data as RolePermissionLink[]) ?? []);
    setMembers((memRes.data as unknown as LeagueMemberRecord[]) ?? []);

    if (loadedRoles.length > 0 && !loadedRoles.some((r) => r.id === selectedRoleId)) {
      setSelectedRoleId(loadedRoles[0].id);
      setAssignRoleId(loadedRoles[0].id);
    }
  }, [leagueId, selectedRoleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;
  const selectedRolePermIds = new Set(
    rolePerms.filter((rp) => rp.role_id === selectedRoleId).map((rp) => rp.permission_id)
  );

  const permissionsByModule = permissions.reduce<Record<string, PermissionItem[]>>((acc, perm) => {
    if (!acc[perm.module]) acc[perm.module] = [];
    acc[perm.module].push(perm);
    return acc;
  }, {});

  async function handleCreateRole(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageRoles) return;
    setBusy(true);
    setFeedback(null);

    const slug = slugify(newRoleName);
    const { data, error } = await supabase
      .from('roles')
      .insert({
        league_id: leagueId,
        name: newRoleName.trim(),
        slug,
        description: newRoleDesc.trim() || null,
        is_system: false,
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
        entityType: 'role',
        entityId: data.id,
        action: 'create',
        newData: { name: newRoleName.trim(), slug },
      });
      setNewRoleName('');
      setNewRoleDesc('');
      await loadData();
      setSelectedRoleId(data.id);
      setFeedback({ type: 'success', text: 'Perfil dinámico creado. Ahora marca sus permisos.' });
    }
    setBusy(false);
  }

  async function handleTogglePermission(permissionId: string, currentlyChecked: boolean) {
    if (!supabase || !selectedRoleId || !canManageRoles) return;
    setBusy(true);
    setFeedback(null);

    if (currentlyChecked) {
      const { error } = await supabase
        .from('role_permissions')
        .delete()
        .eq('role_id', selectedRoleId)
        .eq('permission_id', permissionId);
      if (error) {
        setFeedback({ type: 'error', text: error.message });
      }
    } else {
      const { error } = await supabase
        .from('role_permissions')
        .insert({ role_id: selectedRoleId, permission_id: permissionId });
      if (error) {
        setFeedback({ type: 'error', text: error.message });
      }
    }

    await recordAuditLog({
      leagueId,
      actorUserId,
      entityType: 'role_permission',
      entityId: `${selectedRoleId}:${permissionId}`,
      action: currentlyChecked ? 'revoke' : 'grant',
    });

    await loadData();
    await onChanged();
    setBusy(false);
  }

  async function handleToggleRoleActive(role: RoleDefinition) {
    if (!supabase || !canManageRoles) return;
    setBusy(true);
    const { error } = await supabase
      .from('roles')
      .update({ is_active: !role.is_active })
      .eq('id', role.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'role',
        entityId: role.id,
        action: 'toggle_active',
        oldData: { is_active: role.is_active },
        newData: { is_active: !role.is_active },
      });
      await loadData();
      await onChanged();
    }
    setBusy(false);
  }

  async function handleAssignMember(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !canManageMembers || !assignRoleId) return;
    setBusy(true);
    setFeedback(null);

    const { data, error } = await supabase.functions.invoke('manage-league-user', {
      body: {
        leagueId,
        roleId: assignRoleId,
        fullName: newUserFullName.trim(),
        email: newUserEmail.trim().toLowerCase(),
        phone: newUserPhone.trim() || undefined,
        password: newUserPassword.trim() || undefined,
      },
    });

    let fnError: string | null =
      data && typeof data === 'object' && 'error' in data ? String(data.error) : null;

    if (!fnError && error) {
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          const errBody = (await ctx.json()) as { error?: string };
          fnError = errBody.error ?? error.message;
        } else {
          fnError = error.message;
        }
      } catch {
        fnError = error.message;
      }
    }

    if (fnError) {
      setFeedback({ type: 'error', text: fnError });
    } else {
      setNewUserFullName('');
      setNewUserEmail('');
      setNewUserPhone('');
      setNewUserPassword('');
      await loadData();
      await onChanged();
      setFeedback({
        type: 'success',
        text: 'Usuario creado/asignado correctamente con su perfil de acceso.',
      });
    }
    setBusy(false);
  }

  async function handleChangeMemberStatus(member: LeagueMemberRecord, status: 'active' | 'inactive' | 'suspended') {
    if (!supabase || !canManageMembers) return;
    setBusy(true);
    const { error } = await supabase.from('league_members').update({ status }).eq('id', member.id);
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await recordAuditLog({
        leagueId,
        actorUserId,
        entityType: 'league_member',
        entityId: member.id,
        action: 'status_change',
        oldData: { status: member.status },
        newData: { status },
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

      {canManageRoles && (
        <div className="grid-two">
          <div className="card form-stack">
            <h3>
              <KeyRound size={16} /> Perfiles configurables de la liga
            </h3>
            <form className="form-stack" onSubmit={handleCreateRole}>
              <label className="field-label">
                Nombre del nuevo perfil
                <input
                  className="field-input"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Ej. Delegado de Campo / Tesorero"
                  required
                />
              </label>
              <label className="field-label">
                Descripción
                <input
                  className="field-input"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Alcance del perfil"
                />
              </label>
              <div>
                <button type="submit" className="btn-primary" disabled={busy}>
                  <Plus size={15} /> Agregar perfil
                </button>
              </div>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Perfil</th>
                    <th>Estado</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role) => (
                    <tr key={role.id}>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setSelectedRoleId(role.id)}
                          style={{
                            borderColor:
                              role.id === selectedRoleId ? 'var(--brand-primary)' : undefined,
                          }}
                        >
                          {role.name}
                        </button>
                      </td>
                      <td>
                        <span className="badge-neutral">
                          {role.is_active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleToggleRoleActive(role)}
                          disabled={busy}
                        >
                          {role.is_active ? 'Desactivar' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card form-stack">
            <h3>
              <Save size={16} /> Permisos de: {selectedRole?.name ?? 'Selecciona un perfil'}
            </h3>
            <p className="muted">
              Cada cambio se guarda inmediatamente y se aplica mediante RLS en base de datos.
            </p>
            <div className="form-stack">
              {Object.entries(permissionsByModule).map(([moduleName, perms]) => (
                <div key={moduleName} className="perm-group">
                  <h4>{moduleName}</h4>
                  <div className="form-stack" style={{ gap: '0.45rem' }}>
                    {perms.map((perm) => {
                      const checked = selectedRolePermIds.has(perm.id);
                      return (
                        <label key={perm.id} className="field-inline">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy || !selectedRole}
                            onChange={() => handleTogglePermission(perm.id, checked)}
                          />
                          <span>
                            <strong>{perm.name}</strong>{' '}
                            <span className="muted">({perm.code})</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {canManageMembers && (
        <div className="card form-stack">
          <h3>
            <UserPlus size={16} /> Crear cuenta de acceso y asignar perfil
          </h3>
          <p className="muted">
            Crea usuarios para directivos, administradores, árbitros o jugadores directamente desde
            aquí. Si indicas una contraseña inicial (mín. 6 caracteres) podrá ingresar de inmediato;
            si la dejas vacía se enviará invitación por correo o se asignará si ya existe.
          </p>
          <form className="form-grid" onSubmit={handleAssignMember}>
            <label className="field-label">
              Nombre completo
              <input
                className="field-input"
                value={newUserFullName}
                onChange={(e) => setNewUserFullName(e.target.value)}
                placeholder="Ej. Carlos Pérez"
                required
              />
            </label>
            <label className="field-label">
              Correo electrónico
              <input
                type="email"
                className="field-input"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="usuario@correo.com"
                required
              />
            </label>
            <label className="field-label">
              Teléfono (opcional)
              <input
                className="field-input"
                value={newUserPhone}
                onChange={(e) => setNewUserPhone(e.target.value)}
                placeholder="0414-0000000"
              />
            </label>
            <label className="field-label">
              Contraseña inicial (opcional)
              <input
                type="password"
                className="field-input"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                placeholder="Mín. 6 caracteres"
              />
            </label>
            <label className="field-label">
              Perfil en esta liga
              <select
                className="field-select"
                value={assignRoleId}
                onChange={(e) => setAssignRoleId(e.target.value)}
                required
              >
                {roles
                  .filter((r) => r.is_active)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </label>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" className="btn-primary" disabled={busy}>
                Crear / Asignar acceso
              </button>
            </div>
          </form>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Correo</th>
                  <th>Perfil</th>
                  <th>Estado</th>
                  <th>Cambiar estado</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>{member.user_profiles?.full_name ?? '—'}</td>
                    <td>{member.user_profiles?.email ?? '—'}</td>
                    <td>{member.roles?.name ?? '—'}</td>
                    <td>
                      <span className="badge-neutral">{member.status}</span>
                    </td>
                    <td>
                      <select
                        className="field-select"
                        value={member.status}
                        disabled={busy}
                        onChange={(e) =>
                          handleChangeMemberStatus(
                            member,
                            e.target.value as 'active' | 'inactive' | 'suspended'
                          )
                        }
                      >
                        <option value="active">Activo</option>
                        <option value="inactive">Inactivo</option>
                        <option value="suspended">Suspendido</option>
                      </select>
                    </td>
                  </tr>
                ))}
                {members.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No hay miembros asignados todavía a esta liga.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
