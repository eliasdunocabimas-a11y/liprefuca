import { useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileSearch,
  FileText,
  Gavel,
  Layers,
  LogOut,
  Megaphone,
  ShieldCheck,
  UserCheck,
  Users,
  UserSquare2,
  Video,
} from 'lucide-react';
import type { League, UserProfile } from '../types/database';
import { LeagueAndBrandPanel } from './LeagueAndBrandPanel';
import { RbacManagementPanel } from './RbacManagementPanel';
import { StructureManagementPanel } from './StructureManagementPanel';
import { TeamsManagementPanel } from './TeamsManagementPanel';
import { PlayersManagementPanel } from './PlayersManagementPanel';
import { TournamentsManagementPanel } from './TournamentsManagementPanel';
import { RefereeAndReportsPanel } from './RefereeAndReportsPanel';
import { DisciplineAndPaymentsPanel } from './DisciplineAndPaymentsPanel';
import { TransfersManagementPanel } from './TransfersManagementPanel';
import { StandingsAndStatsPanel } from './StandingsAndStatsPanel';
import { ReportsPanel } from './ReportsPanel';
import { PlayerPortalPanel } from './PlayerPortalPanel';
import { MediaAndGraphicsPanel } from './MediaAndGraphicsPanel';
import { SponsorsAndAdsPanel } from './SponsorsAndAdsPanel';
import { AuditPanel } from './AuditPanel';

type AdminSection =
  | 'league'
  | 'rbac'
  | 'structure'
  | 'teams'
  | 'players'
  | 'tournaments'
  | 'referee'
  | 'discipline'
  | 'transfers'
  | 'standings'
  | 'reports'
  | 'media'
  | 'ads'
  | 'player_portal'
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
  const canManageDiscipline = hasPermission(activeId, 'discipline.manage');
  const canConfirmPayments = hasPermission(activeId, 'payments.confirm');
  const canManageTransfers = hasPermission(activeId, 'transfers.manage');
  const canExportReports = isSuperAdmin || hasPermission(activeId, 'reports.export');
  const canManageVideos = hasPermission(activeId, 'videos.manage');
  const canManageAds = hasPermission(activeId, 'ads.manage');
  const canViewStandings =
    hasPermission(activeId, 'reports.view_approved') || canApproveReports || canManageTournaments;
  const canViewAudit = hasPermission(activeId, 'audit.view');

  const roleLabel = getRoleNameForLeague(activeId) ?? 'Usuario autenticado (sin perfil asignado aún)';
  const isPlayerRole = roleLabel.toLowerCase().includes('jugador');

  const navItems: { id: AdminSection; label: string; visible: boolean; icon: ReactNode }[] = [
    {
      id: 'league',
      label: 'Ligas y Logo',
      visible: canManageLeague || isSuperAdmin,
      icon: <Building2 size={16} />,
    },
    {
      id: 'rbac',
      label: 'Usuarios, Perfiles y Permisos',
      visible: canManageRoles || canManageMembers,
      icon: <Users size={16} />,
    },
    {
      id: 'structure',
      label: 'Estructura Deportiva',
      visible: canManageSeasons || canManageCategories,
      icon: <Layers size={16} />,
    },
    {
      id: 'teams',
      label: 'Equipos',
      visible: canManageTeams,
      icon: <Award size={16} />,
    },
    {
      id: 'players',
      label: 'Jugadores y Carnets',
      visible: canManagePlayers,
      icon: <UserSquare2 size={16} />,
    },
    {
      id: 'tournaments',
      label: 'Torneos y Calendario',
      visible: canManageTournaments,
      icon: <CalendarDays size={16} />,
    },
    {
      id: 'referee',
      label: 'Arbitraje y Actas',
      visible: canViewAssigned,
      icon: <ClipboardCheck size={16} />,
    },
    {
      id: 'discipline',
      label: 'Disciplina y Multas',
      visible: canManageDiscipline || canConfirmPayments,
      icon: <Gavel size={16} />,
    },
    {
      id: 'transfers',
      label: 'Traspasos',
      visible: canManageTransfers,
      icon: <ArrowLeftRight size={16} />,
    },
    {
      id: 'standings',
      label: 'Posiciones y Estadísticas',
      visible: canViewStandings,
      icon: <BarChart3 size={16} />,
    },
    {
      id: 'reports',
      label: 'Reportes PDF / Excel',
      visible: canExportReports,
      icon: <FileText size={16} />,
    },
    {
      id: 'media',
      label: 'Videos y Piezas',
      visible: canManageVideos,
      icon: <Video size={16} />,
    },
    {
      id: 'ads',
      label: 'Patrocinadores y Publicidad',
      visible: canManageAds,
      icon: <Megaphone size={16} />,
    },
    {
      id: 'player_portal',
      label: 'Mi Portal (Jugador)',
      visible: isPlayerRole || isSuperAdmin,
      icon: <UserCheck size={16} />,
    },
    {
      id: 'audit',
      label: 'Auditoría',
      visible: canViewAudit,
      icon: <FileSearch size={16} />,
    },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);
  const activeSection: AdminSection =
    visibleNavItems.find((item) => item.id === section)?.id ?? visibleNavItems[0]?.id ?? 'league';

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
      </section>

      {visibleNavItems.length === 0 ? (
        <section className="card">
          <h3>Panel de Usuario</h3>
          <p className="muted">
            Tu cuenta está autenticada. Los módulos operativos de arbitraje, ficha de jugador o
            gestión se habilitarán según los permisos asignados a tu perfil en la liga.
          </p>
        </section>
      ) : (
        <div className="admin-layout">
          <aside className="admin-sidebar card" aria-label="Navegación de módulos">
            <div className="sidebar-title">Módulos</div>
            <nav className="sidebar-nav">
              {visibleNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-btn ${activeSection === item.id ? 'active' : ''}`}
                  onClick={() => setSection(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </aside>

          <div className="admin-content">
            {activeSection === 'league' && (canManageLeague || isSuperAdmin) && profile && (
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

            {activeSection === 'rbac' && activeId && profile && (canManageRoles || canManageMembers) && (
              <RbacManagementPanel
                leagueId={activeId}
                actorUserId={profile.id}
                canManageRoles={canManageRoles}
                canManageMembers={canManageMembers}
                onChanged={onUpdated}
              />
            )}

            {activeSection === 'structure' &&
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

            {activeSection === 'teams' && activeId && profile && canManageTeams && (
              <TeamsManagementPanel leagueId={activeId} actorUserId={profile.id} />
            )}

            {activeSection === 'players' && selectedLeague && profile && canManagePlayers && (
              <PlayersManagementPanel league={selectedLeague} actorUserId={profile.id} />
            )}

            {activeSection === 'tournaments' && activeId && profile && canManageTournaments && (
              <TournamentsManagementPanel leagueId={activeId} actorUserId={profile.id} />
            )}

            {activeSection === 'referee' && activeId && profile && canViewAssigned && (
              <RefereeAndReportsPanel
                leagueId={activeId}
                actorUserId={profile.id}
                canSubmit={canSubmitReports}
                canApprove={canApproveReports}
                canAuditEdit={canAuditEditReports}
                refereeEditWindowHours={selectedLeague?.referee_edit_window_hours ?? 72}
              />
            )}

            {activeSection === 'discipline' &&
              activeId &&
              profile &&
              (canManageDiscipline || canConfirmPayments) && (
                <DisciplineAndPaymentsPanel
                  leagueId={activeId}
                  actorUserId={profile.id}
                  canManageDiscipline={canManageDiscipline}
                  canConfirmPayments={canConfirmPayments}
                />
              )}

            {activeSection === 'transfers' && activeId && profile && canManageTransfers && (
              <TransfersManagementPanel leagueId={activeId} actorUserId={profile.id} />
            )}

            {activeSection === 'standings' && activeId && canViewStandings && (
              <StandingsAndStatsPanel leagueId={activeId} />
            )}

            {activeSection === 'reports' && selectedLeague && canExportReports && (
              <ReportsPanel league={selectedLeague} />
            )}

            {activeSection === 'media' && activeId && profile && canManageVideos && (
              <MediaAndGraphicsPanel leagueId={activeId} actorUserId={profile.id} />
            )}

            {activeSection === 'ads' && activeId && profile && canManageAds && (
              <SponsorsAndAdsPanel leagueId={activeId} actorUserId={profile.id} />
            )}

            {activeSection === 'player_portal' && selectedLeague && profile && (isPlayerRole || isSuperAdmin) && (
              <PlayerPortalPanel league={selectedLeague} userId={profile.id} />
            )}

            {activeSection === 'audit' && activeId && canViewAudit && <AuditPanel leagueId={activeId} />}
          </div>
        </div>
      )}
    </div>
  );
}
