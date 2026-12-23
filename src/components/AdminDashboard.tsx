import { useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import type { League, UserProfile } from '../types/database';
import { LeagueAndBrandPanel } from './LeagueAndBrandPanel';
import { RbacManagementPanel } from './RbacManagementPanel';
import { StructureManagementPanel } from './StructureManagementPanel';
import { TeamsManagementPanel } from './TeamsManagementPanel';
import { PlayersManagementPanel } from './PlayersManagementPanel';
import { TournamentsManagementPanel } from './TournamentsManagementPanel';
import { RefereeAndReportsPanel } from './RefereeAndReportsPanel';
import { StandingsAndStatsPanel } from './StandingsAndStatsPanel';
import { AuditPanel } from './AuditPanel';

type AdminSection =
  | 'league'
  | 'rbac'
  | 'structure'
  | 'teams'
  | 'players'
  | 'tournaments'
  | 'referee'
  | 'standings'
  | 'audit';

interface AdminDashboardProps {
  profile: UserProfile | null;
  userEmail: string | undefined;
  contextError?: string | null;
  leagues: League[];
  selectedLeagueId: string | null;
  onSelectLeague: (leagueId: string) => void;
  hasPermission: (leagueId: string | null, code: string) => boolean;
  getRoleNameForLeague: (leagueId: string | null) => string | null;
  onUpdated: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AdminDashboard({
  profile,
  userEmail,
  contextError,
  leagues,
  selectedLeagueId,
  onSelectLeague,
  hasPermission,
  getRoleNameForLeague,
  onUpdated,
  onSignOut,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('league');

  const selectedLeague = leagues.find((l) => l.id === selectedLeagueId) ?? leagues[0] ?? null;
  const activeId = selectedLeague?.id ?? null;
  const isSuperAdmin = Boolean(profile?.is_platform_super_admin);

  const canManageLeague = isSuperAdmin || hasPermission(activeId, 'leagues.manage');
  const canManageRoles = hasPermission(activeId, 'roles.manage');
  const canManageMembers = hasPermission(activeId, 'members.manage');
  const canManageSeasons = hasPermission(activeId, 'seasons.manage');
  const canManageCategories = hasPermission(activeId, 'categories.manage');
  const canManageTeams = hasPermission(activeId, 'teams.manage');
  const canManagePlayers = hasPermission(activeId, 'players.manage');
  const canManageTournaments = hasPermission(activeId, 'tournaments.manage');
  const canViewAssigned =
    hasPermission(activeId, 'matches.view_assigned') ||
    hasPermission(activeId, 'reports.submit') ||
    hasPermission(activeId, 'reports.approve');
  const canSubmitReports = hasPermission(activeId, 'reports.submit');
  const canApproveReports = hasPermission(activeId, 'reports.approve');
  const canAuditEditReports = hasPermission(activeId, 'reports.audit_edit');
  const canViewStandings =
    hasPermission(activeId, 'reports.view_approved') || canApproveReports || canManageTournaments;
  const canViewAudit = hasPermission(activeId, 'audit.view');

  const roleLabel = getRoleNameForLeague(activeId) ?? 'Usuario autenticado (sin perfil asignado aún)';

  return (
    <div className="form-stack">
      <section className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <span className="badge">
              <ShieldCheck size={14} /> {roleLabel}
            </span>
            <h2 style={{ margin: '0.4rem 0 0.15rem 0' }}>
              {profile?.full_name || userEmail || 'Usuario'}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {userEmail}
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={onSignOut}>
            <LogOut size={15} /> Cerrar sesión
          </button>
        </div>

        {contextError && (
          <div className="error-banner" style={{ marginTop: '0.85rem' }}>
            Error al cargar permisos del perfil: {contextError}
          </div>
        )}

        <div className="subnav-tabs" style={{ marginTop: '1rem' }}>
          {(canManageLeague || isSuperAdmin) && (
            <button
              type="button"
              className={`subtab-btn ${section === 'league' ? 'active' : ''}`}
              onClick={() => setSection('league')}
            >
              Ligas y Logo
            </button>
          )}
          {(canManageRoles || canManageMembers) && (
            <button
              type="button"
              className={`subtab-btn ${section === 'rbac' ? 'active' : ''}`}
              onClick={() => setSection('rbac')}
            >
              Usuarios, Perfiles y Permisos
            </button>
          )}
          {(canManageSeasons || canManageCategories) && (
            <button
              type="button"
              className={`subtab-btn ${section === 'structure' ? 'active' : ''}`}
              onClick={() => setSection('structure')}
            >
              Estructura Deportiva
            </button>
          )}
          {canManageTeams && (
            <button
              type="button"
              className={`subtab-btn ${section === 'teams' ? 'active' : ''}`}
              onClick={() => setSection('teams')}
            >
              Equipos
            </button>
          )}
          {canManagePlayers && (
            <button
              type="button"
              className={`subtab-btn ${section === 'players' ? 'active' : ''}`}
              onClick={() => setSection('players')}
            >
              Jugadores y Carnets
            </button>
          )}
          {canManageTournaments && (
            <button
              type="button"
              className={`subtab-btn ${section === 'tournaments' ? 'active' : ''}`}
              onClick={() => setSection('tournaments')}
            >
              Torneos y Calendario
            </button>
          )}
          {canViewAssigned && (
            <button
              type="button"
              className={`subtab-btn ${section === 'referee' ? 'active' : ''}`}
              onClick={() => setSection('referee')}
            >
              Arbitraje y Actas
            </button>
          )}
          {canViewStandings && (
            <button
              type="button"
              className={`subtab-btn ${section === 'standings' ? 'active' : ''}`}
              onClick={() => setSection('standings')}
            >
              Posiciones y Estadísticas
            </button>
          )}
          {canViewAudit && (
            <button
              type="button"
              className={`subtab-btn ${section === 'audit' ? 'active' : ''}`}
              onClick={() => setSection('audit')}
            >
              Auditoría
            </button>
          )}
        </div>
      </section>

      {!canManageLeague &&
        !isSuperAdmin &&
        !canManageRoles &&
        !canManageMembers &&
        !canManageSeasons &&
        !canManageCategories &&
        !canManageTeams &&
        !canManagePlayers &&
        !canManageTournaments &&
        !canViewAssigned &&
        !canViewStandings && (
          <section className="card">
            <h3>Panel de Usuario</h3>
            <p className="muted">
              Tu cuenta está autenticada. Los módulos operativos de arbitraje, ficha de jugador o
              gestión se habilitarán según los permisos asignados a tu perfil en la liga.
            </p>
          </section>
        )}

      {section === 'league' && (canManageLeague || isSuperAdmin) && profile && (
        <LeagueAndBrandPanel
          leagues={leagues}
          selectedLeague={selectedLeague}
          onSelectLeague={onSelectLeague}
          isSuperAdmin={isSuperAdmin}
          canManageLeague={canManageLeague}
          actorUserId={profile.id}
          onUpdated={onUpdated}
        />
      )}

      {section === 'rbac' && activeId && profile && (canManageRoles || canManageMembers) && (
        <RbacManagementPanel
          leagueId={activeId}
          actorUserId={profile.id}
          canManageRoles={canManageRoles}
          canManageMembers={canManageMembers}
          onChanged={onUpdated}
        />
      )}

      {section === 'structure' &&
        activeId &&
        profile &&
        (canManageSeasons || canManageCategories) && (
          <StructureManagementPanel
            leagueId={activeId}
            actorUserId={profile.id}
            canManageSeasons={canManageSeasons}
            canManageCategories={canManageCategories}
          />
        )}

      {section === 'teams' && activeId && profile && canManageTeams && (
        <TeamsManagementPanel leagueId={activeId} actorUserId={profile.id} />
      )}

      {section === 'players' && selectedLeague && profile && canManagePlayers && (
        <PlayersManagementPanel league={selectedLeague} actorUserId={profile.id} />
      )}

      {section === 'tournaments' && activeId && profile && canManageTournaments && (
        <TournamentsManagementPanel leagueId={activeId} actorUserId={profile.id} />
      )}

      {section === 'referee' && activeId && profile && canViewAssigned && (
        <RefereeAndReportsPanel
          leagueId={activeId}
          actorUserId={profile.id}
          canSubmit={canSubmitReports}
          canApprove={canApproveReports}
          canAuditEdit={canAuditEditReports}
        />
      )}

      {section === 'standings' && activeId && canViewStandings && (
        <StandingsAndStatsPanel leagueId={activeId} />
      )}

      {section === 'audit' && activeId && canViewAudit && <AuditPanel leagueId={activeId} />}
    </div>
  );
}
