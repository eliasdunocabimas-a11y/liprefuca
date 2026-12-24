import { jsPDF } from 'jspdf';
import { evaluatePlayerEligibility } from './disciplineEngine';
import { downloadMultiSheetXlsx } from './spreadsheet';
import type { StandingRow } from './standings';
import type {
  DisciplinaryFine,
  Match,
  MatchEvent,
  MatchReport,
  Player,
  PlayerSuspension,
  PlayerTransfer,
  PublicLeagueSummary,
  PublicSanctionBulletin,
  Team,
} from '../types/database';

export interface TeamAccountSummary {
  teamId: string;
  teamName: string;
  pendingFinesCount: number;
  pendingFinesAmount: number;
  paidFinesAmount: number;
  transfersOutCount: number;
  transfersInCount: number;
  originClubShareEarned: number;
  leagueShareFromTransfers: number;
}

export interface MatchdayEligibilityRow {
  playerId: string;
  registrationNumber: string;
  playerName: string;
  teamName: string;
  jerseyNumber: number | null;
  statusLabel: 'Habilitado' | 'BLOQUEADO';
  reason: string;
}

export function buildTeamAccountSummaries(params: {
  teams: Team[];
  fines: DisciplinaryFine[];
  transfers: PlayerTransfer[];
}): TeamAccountSummary[] {
  const { teams, fines, transfers } = params;
  return teams.map((team) => {
    const teamFines = fines.filter((f) => f.team_id === team.id);
    const pendingFines = teamFines.filter((f) => f.status === 'pending');
    const paidFines = teamFines.filter((f) => f.status === 'paid');

    const transfersOut = transfers.filter(
      (tr) => tr.origin_team_id === team.id && tr.status === 'approved'
    );
    const transfersIn = transfers.filter(
      (tr) => tr.destination_team_id === team.id && tr.status === 'approved'
    );

    return {
      teamId: team.id,
      teamName: team.name,
      pendingFinesCount: pendingFines.length,
      pendingFinesAmount: pendingFines.reduce((sum, f) => sum + Number(f.amount), 0),
      paidFinesAmount: paidFines.reduce((sum, f) => sum + Number(f.amount), 0),
      transfersOutCount: transfersOut.length,
      transfersInCount: transfersIn.length,
      originClubShareEarned: transfersOut.reduce((sum, tr) => sum + Number(tr.origin_club_fee_share), 0),
      leagueShareFromTransfers: transfersIn.reduce((sum, tr) => sum + Number(tr.league_fee_share), 0),
    };
  });
}

export function buildMatchdayEligibilityRows(params: {
  players: Player[];
  teams: Team[];
  suspensions: PlayerSuspension[];
  fines: DisciplinaryFine[];
  teamIdFilter?: string;
}): MatchdayEligibilityRow[] {
  const { players, teams, suspensions, fines, teamIdFilter } = params;
  const filtered = teamIdFilter
    ? players.filter((p) => p.current_team_id === teamIdFilter)
    : players;

  return filtered.map((p) => {
    const team = teams.find((t) => t.id === p.current_team_id);
    const elig = evaluatePlayerEligibility(p.id, suspensions, fines);
    return {
      playerId: p.id,
      registrationNumber: p.registration_number,
      playerName: `${p.first_name} ${p.last_name}`,
      teamName: team?.name ?? 'Sin equipo',
      jerseyNumber: p.jersey_number,
      statusLabel: elig.blocked || p.sport_status !== 'enabled' ? 'BLOQUEADO' : 'Habilitado',
      reason:
        elig.blocked
          ? elig.reasons.join(' | ')
          : p.sport_status === 'inactive'
            ? 'Jugador inactivo'
            : 'Solvente y habilitado',
    };
  });
}

function drawLeagueHeader(
  doc: jsPDF,
  league: Pick<PublicLeagueSummary, 'short_name' | 'name' | 'primary_color'>,
  title: string,
  subtitle: string
): number {
  doc.setFillColor(league.primary_color || '#C8102E');
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor('#FFFFFF');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`${league.short_name} — ${title}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle.slice(0, 95), 14, 18);
  doc.setTextColor('#111827');
  return 34;
}

export function generateMatchReportPdf(params: {
  league: Pick<PublicLeagueSummary, 'short_name' | 'name' | 'primary_color'>;
  tournamentName: string;
  match: Match;
  report: MatchReport;
  homeTeamName: string;
  awayTeamName: string;
  events: MatchEvent[];
  players: Array<{ id: string; first_name: string; last_name: string }>;
}): void {
  const { league, tournamentName, match, report, homeTeamName, awayTeamName, events, players } =
    params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawLeagueHeader(
    doc,
    league,
    'ACTA OFICIAL DE PARTIDO',
    `${tournamentName} | ${match.venue ?? 'Sede por definir'} | ${
      match.scheduled_at ? new Date(match.scheduled_at).toLocaleString() : ''
    }`
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${homeTeamName}  ${report.home_score}  -  ${report.away_score}  ${awayTeamName}`, 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Estado acta: ${report.status.toUpperCase()}`, 14, y);
  y += 6;
  if (report.is_forfeit) {
    doc.text('Resultado decidido por Forfait (2 x 0).', 14, y);
    y += 6;
  }
  if (report.technical_blowout_sealed) {
    doc.text('Sellado por goleada técnica (9 goles — Art. 17°).', 14, y);
    y += 6;
  }
  doc.text(
    `DT Local: ${report.home_coach_name ?? '—'} | DT Visitante: ${report.away_coach_name ?? '—'}`,
    14,
    y
  );
  y += 6;
  doc.text(`Asistentes / Mesa: ${report.assistant_referees ?? '—'}`, 14, y);
  y += 8;

  if (report.mvp_player_id) {
    const mvp = players.find((p) => p.id === report.mvp_player_id);
    if (mvp) {
      doc.setFont('helvetica', 'bold');
      doc.text(`Figura del partido: ${mvp.first_name} ${mvp.last_name}`, 14, y);
      doc.setFont('helvetica', 'normal');
      y += 7;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.text('Eventos del encuentro (goles, tarjetas y arquero)', 14, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  if (events.length === 0) {
    doc.text('Sin eventos registrados.', 14, y);
    y += 6;
  } else {
    for (const ev of events) {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      const pl = players.find((p) => p.id === ev.player_id);
      const teamLabel = ev.team_id === match.home_team_id ? homeTeamName : awayTeamName;
      doc.text(
        `${ev.minute ?? '—'}' | ${ev.event_type} | ${
          pl ? `${pl.first_name} ${pl.last_name}` : 'Jugador'
        } (${teamLabel})`,
        14,
        y
      );
      y += 5.5;
    }
  }

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Observaciones e incidencias:', 14, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const splitNotes = doc.splitTextToSize(report.incidents || 'Sin incidencias reportadas.', 180);
  doc.text(splitNotes, 14, y);

  doc.save(`acta_${homeTeamName}_vs_${awayTeamName}.pdf`.replace(/\s+/g, '_'));
}

export function generateWeeklyBulletinPdf(params: {
  league: Pick<PublicLeagueSummary, 'short_name' | 'name' | 'primary_color'>;
  tournamentName: string;
  standings: StandingRow[];
  recentResults: Array<{ label: string; score: string; date: string }>;
  sanctions: PublicSanctionBulletin[];
}): void {
  const { league, tournamentName, standings, recentResults, sanctions } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawLeagueHeader(
    doc,
    league,
    'BOLETÍN SEMANAL OFICIAL',
    `${tournamentName} — Emitido: ${new Date().toLocaleDateString()}`
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Resultados Oficiales Aprobados', 14, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (recentResults.length === 0) {
    doc.text('Sin resultados aprobados todavía.', 14, y);
    y += 6;
  } else {
    for (const r of recentResults.slice(0, 18)) {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }
      doc.text(`• ${r.label}: ${r.score} (${r.date})`, 14, y);
      y += 5;
    }
  }

  y += 4;
  if (y > 240) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Tabla de Posiciones', 14, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  for (const s of standings.slice(0, 20)) {
    if (y > 272) {
      doc.addPage();
      y = 20;
    }
    doc.text(
      `${s.position}. ${s.teamName} (${s.groupName}) — PJ:${s.played} G:${s.won} E:${s.drawn} P:${s.lost} DG:${s.goalDifference} Pts:${s.points}`,
      14,
      y
    );
    y += 5;
  }

  y += 4;
  if (y > 240) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. Sancionados y Suspensiones Vigentes (Art. 2° d)', 14, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const activeSanctions = sanctions.filter((s) => s.status === 'active' && !s.is_pedagogical);
  if (activeSanctions.length === 0) {
    doc.text('Sin jugadores sancionados vigentes.', 14, y);
  } else {
    for (const s of activeSanctions) {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }
      const pendingText =
        s.measure_unit === 'matches'
          ? `${s.matches_served}/${s.matches_total} juego(s)`
          : `Hasta ${s.end_date ?? '—'}`;
      doc.text(
        `• ${s.player_name} (${s.team_name ?? 'Sin equipo'}) — ${s.reason_detail} [${pendingText}]`,
        14,
        y
      );
      y += 5;
    }
  }

  doc.save(`boletin_semanal_${league.short_name}.pdf`.replace(/\s+/g, '_'));
}

export async function exportTeamAccountExcel(
  summaries: TeamAccountSummary[],
  leagueShortName: string
): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Estado de Cuenta',
        headers: [
          'Equipo',
          'Multas pendientes',
          'Saldo pendiente (USD)',
          'Multas pagadas (USD)',
          'Traspasos salida',
          'Ingreso club cedente (USD)',
          'Traspasos entrada',
          'Aporte liga (USD)',
        ],
        sampleRows: summaries.map((s) => [
          s.teamName,
          s.pendingFinesCount,
          s.pendingFinesAmount,
          s.paidFinesAmount,
          s.transfersOutCount,
          s.originClubShareEarned,
          s.transfersInCount,
          s.leagueShareFromTransfers,
        ]),
      },
    ],
    `estado_cuenta_equipos_${leagueShortName}.xlsx`
  );
}

export function generateTeamAccountPdf(
  league: Pick<PublicLeagueSummary, 'short_name' | 'name' | 'primary_color'>,
  summaries: TeamAccountSummary[]
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawLeagueHeader(
    doc,
    league,
    'ESTADO DE CUENTA POR EQUIPO',
    `Multas y Traspasos — ${new Date().toLocaleDateString()}`
  );
  doc.setFontSize(9);
  for (const s of summaries) {
    if (y > 272) {
      doc.addPage();
      y = 20;
    }
    doc.text(
      `${s.teamName} | Pendiente: $${s.pendingFinesAmount.toFixed(2)} (${s.pendingFinesCount}) | Pagado: $${s.paidFinesAmount.toFixed(2)} | Club cedente: $${s.originClubShareEarned.toFixed(2)}`,
      14,
      y
    );
    y += 5.5;
  }
  doc.save(`estado_cuenta_${league.short_name}.pdf`);
}

export async function exportMatchdayEligibilityExcel(
  rows: MatchdayEligibilityRow[],
  leagueShortName: string
): Promise<void> {
  await downloadMultiSheetXlsx(
    [
      {
        sheet: 'Habilitados',
        headers: ['Registro', 'Jugador', 'Equipo', 'Dorsal', 'Estado', 'Detalle'],
        sampleRows: rows.map((r) => [
          r.registrationNumber,
          r.playerName,
          r.teamName,
          r.jerseyNumber ?? '',
          r.statusLabel,
          r.reason,
        ]),
      },
    ],
    `habilitados_jornada_${leagueShortName}.xlsx`
  );
}

export function generateMatchdayEligibilityPdf(
  league: Pick<PublicLeagueSummary, 'short_name' | 'name' | 'primary_color'>,
  rows: MatchdayEligibilityRow[]
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawLeagueHeader(
    doc,
    league,
    'HABILITADOS Y SUSPENDIDOS POR JORNADA',
    `Control reglamentario — ${new Date().toLocaleDateString()}`
  );
  doc.setFontSize(8.8);
  for (const r of rows) {
    if (y > 272) {
      doc.addPage();
      y = 20;
    }
    doc.text(
      `[${r.statusLabel}] ${r.playerName} (${r.teamName}) #${r.jerseyNumber ?? '—'} — ${r.reason}`,
      14,
      y
    );
    y += 5.2;
  }
  doc.save(`habilitados_${league.short_name}.pdf`);
}
