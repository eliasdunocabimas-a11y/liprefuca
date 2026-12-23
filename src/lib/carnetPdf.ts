import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { League, Player } from '../types/database';

async function urlToDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function buildCarnetVerifyUrl(qrToken: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?carnet=${qrToken}`;
  }
  return `https://liprefuca.app/?carnet=${qrToken}`;
}

export async function generatePlayerCarnetPdf(params: {
  player: Player;
  league: League;
  teamName: string | null;
  categoryName: string | null;
  divisionName: string | null;
}): Promise<void> {
  const { player, league, teamName, categoryName, divisionName } = params;

  // Tamaño estándar de carnet (85.6mm x 54mm) en formato horizontal
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [85.6, 54],
  });

  // Banda superior con color institucional de la liga
  doc.setFillColor(league.primary_color || '#C8102E');
  doc.rect(0, 0, 85.6, 13, 'F');

  if (league.logo_url) {
    const logoData = await urlToDataUrl(league.logo_url);
    if (logoData) {
      doc.addImage(logoData, 'PNG', 3, 2, 9, 9);
    }
  }

  doc.setTextColor('#FFFFFF');
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(league.short_name || 'LIPRE FUCA', league.logo_url ? 14 : 4, 6.2);
  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.text('CARNET OFICIAL DE JUGADOR', league.logo_url ? 14 : 4, 10);

  // Foto del jugador
  doc.setDrawColor('#D1D5DB');
  doc.rect(4, 16, 20, 24);
  if (player.photo_url) {
    const photoData = await urlToDataUrl(player.photo_url);
    if (photoData) {
      doc.addImage(photoData, 'JPEG', 4.3, 16.3, 19.4, 23.4);
    }
  } else {
    doc.setTextColor('#6B7280');
    doc.setFontSize(7);
    doc.text('SIN FOTO', 7.5, 29);
  }

  // Datos del jugador (en el carnet físico sí figuran identificación, equipo, categoría y registro)
  doc.setTextColor('#111827');
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text(`${player.first_name} ${player.last_name}`.slice(0, 32), 26.5, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.text(`${player.document_type}: ${player.document_number}`, 26.5, 24);
  doc.text(`Equipo: ${(teamName || 'Sin equipo asignado').slice(0, 28)}`, 26.5, 28.5);
  doc.text(
    `Categoría: ${categoryName || '—'}${divisionName ? ` (${divisionName})` : ''}`,
    26.5,
    33
  );
  doc.setFont('helvetica', 'bold');
  doc.text(`Reg: ${player.registration_number}`, 26.5, 37.8);

  // Código QR hacia la validación pública sin login
  const verifyUrl = buildCarnetVerifyUrl(player.qr_token);
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 180 });
  doc.addImage(qrDataUrl, 'PNG', 63.5, 16, 18.5, 18.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);
  doc.setTextColor('#4B5563');
  doc.text('Escanear QR para validar', 62.5, 37);

  // Pie del carnet
  doc.setDrawColor('#E5E7EB');
  doc.line(4, 44, 81.6, 44);
  doc.setFontSize(5.8);
  doc.text(league.name.slice(0, 55), 4, 48.5);

  doc.save(`carnet_${player.registration_number}.pdf`);
}
