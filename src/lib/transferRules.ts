import { evaluatePlayerEligibility } from './disciplineEngine';
import { normalizeLookupKey } from './spreadsheet';
import type {
  DisciplinaryFine,
  Match,
  Matchday,
  PlayerSuspension,
  Team,
  Tournament,
  TransferSettings,
  TransferStatus,
  TransferType,
} from '../types/database';

export const DEFAULT_TRANSFER_SETTINGS: Omit<TransferSettings, 'league_id'> = {
  transfer_fee: 10,
  league_share_pct: 50,
  origin_club_share_pct: 50,
  block_after_annexes_close: true,
  require_solvency: true,
  allow_transit_only_same_club: true,
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  draft: 'Borrador',
  requested: 'Solicitado',
  pending_approval: 'Pendiente de aprobación',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  cancelled: 'Anulado',
};

export const TRANSFER_TYPE_LABELS: Record<TransferType, string> = {
  club_transfer: 'Traspaso entre clubes ($10 — 50% liga / 50% club cedente)',
  same_club_transit: 'Jugador en tránsito (2 categorías del mismo club)',
};

export function areTournamentAnnexesClosed(
  tournament: Tournament | undefined | null,
  matchdays: Matchday[],
  matches: Match[]
): boolean {
  if (!tournament) return false;
  if (tournament.annexes_closed) return true;

  const round1MatchdayIds = new Set(
    matchdays
      .filter((md) => md.tournament_id === tournament.id && md.matchday_number === 1)
      .map((md) => md.id)
  );
  if (round1MatchdayIds.size === 0) return false;

  return matches.some(
    (m) =>
      m.tournament_id === tournament.id &&
      round1MatchdayIds.has(m.matchday_id) &&
      (m.status === 'completed' || m.status === 'forfeit')
  );
}

export function isSameClubTeams(origin: Team | undefined | null, destination: Team): boolean {
  if (!origin) return false;
  if (origin.id === destination.id) return true;

  const clubA = normalizeLookupKey(origin.club_name ?? '');
  const clubB = normalizeLookupKey(destination.club_name ?? '');
  if (clubA && clubB) {
    return clubA === clubB;
  }

  const emailA = normalizeLookupKey(origin.delegate_email ?? '');
  const emailB = normalizeLookupKey(destination.delegate_email ?? '');
  if (emailA && emailB && emailA === emailB) return true;

  const delA = normalizeLookupKey(origin.delegate_name ?? '');
  const delB = normalizeLookupKey(destination.delegate_name ?? '');
  if (delA && delB && delA === delB) return true;

  return false;
}

export function calculateTransferFeeSplit(
  transferType: TransferType,
  settings: Omit<TransferSettings, 'league_id'>
): { feeAmount: number; leagueShare: number; originClubShare: number } {
  if (transferType === 'same_club_transit') {
    return { feeAmount: 0, leagueShare: 0, originClubShare: 0 };
  }
  const feeAmount = Number(settings.transfer_fee);
  const leagueShare = Number(((feeAmount * settings.league_share_pct) / 100).toFixed(2));
  const originClubShare = Number(((feeAmount * settings.origin_club_share_pct) / 100).toFixed(2));
  return { feeAmount, leagueShare, originClubShare };
}

export interface TransferValidationResult {
  valid: boolean;
  solvencyVerified: boolean;
  solvencySummary: string;
  errors: string[];
}

export function validateTransferCandidate(params: {
  playerId: string;
  transferType: TransferType;
  originTeam: Team | undefined | null;
  destinationTeam: Team | undefined | null;
  tournament: Tournament | undefined | null;
  matchdays: Matchday[];
  matches: Match[];
  suspensions: PlayerSuspension[];
  fines: DisciplinaryFine[];
  settings: Omit<TransferSettings, 'league_id'>;
}): TransferValidationResult {
  const {
    playerId,
    transferType,
    originTeam,
    destinationTeam,
    tournament,
    matchdays,
    matches,
    suspensions,
    fines,
    settings,
  } = params;

  const errors: string[] = [];
  if (!destinationTeam) {
    errors.push('Debes seleccionar un equipo destino válido.');
  }

  const eligibility = evaluatePlayerEligibility(playerId, suspensions, fines);
  const solvencyVerified = !eligibility.blocked;
  const solvencySummary = solvencyVerified
    ? 'Solvente (sin multas impagas ni suspensiones activas)'
    : eligibility.reasons.join(' | ');

  if (settings.require_solvency && !solvencyVerified) {
    errors.push(`Solvencia requerida antes del traspaso: ${solvencySummary}`);
  }

  if (settings.block_after_annexes_close && areTournamentAnnexesClosed(tournament, matchdays, matches)) {
    errors.push(
      `Cierre de anexos (Jornada 1) ya efectuado en "${tournament?.name ?? 'torneo'}": no se admiten nuevos traspasos.`
    );
  }

  if (transferType === 'club_transfer' && originTeam && destinationTeam) {
    if (originTeam.id === destinationTeam.id) {
      errors.push('En traspaso entre clubes el equipo destino debe ser distinto al actual.');
    }
  }

  if (transferType === 'same_club_transit' && destinationTeam) {
    if (!originTeam) {
      errors.push('El jugador en tránsito debe estar inscrito en una categoría/equipo base del club.');
    } else if (settings.allow_transit_only_same_club && !isSameClubTeams(originTeam, destinationTeam)) {
      errors.push(
        `Regla jugador en tránsito (TRAS-01B): solo aplica entre dos categorías del mismo club (asigna el mismo Nombre de Club o Delegado en ambos equipos).`
      );
    } else if (originTeam.category_id === destinationTeam.category_id) {
      errors.push('Para jugador en tránsito, el equipo destino debe pertenecer a otra categoría del club.');
    }
  }

  return {
    valid: errors.length === 0,
    solvencyVerified,
    solvencySummary,
    errors,
  };
}
