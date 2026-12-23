import { useEffect, useState } from 'react';
import { QrCode, ShieldCheck, ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { PLAYER_SPORT_STATUS_LABELS } from '../lib/playerImport';
import type { PublicPlayerCard } from '../types/database';

interface CarnetVerifyViewProps {
  qrToken: string;
  onBack?: () => void;
}

export function CarnetVerifyView({ qrToken, onBack }: CarnetVerifyViewProps) {
  const [card, setCard] = useState<PublicPlayerCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !qrToken) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      qrToken.trim()
    );
    const column = isUuid ? 'qr_token' : 'registration_number';

    supabase
      .from('public_player_cards')
      .select('*')
      .eq(column, qrToken.trim())
      .maybeSingle()
      .then(({ data, error: queryErr }) => {
        if (cancelled) return;
        if (queryErr) {
          setError(queryErr.message);
        } else if (!data) {
          setError('Carnet no encontrado o pertenece a una liga inactiva.');
        } else {
          setCard(data as PublicPlayerCard);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [qrToken]);

  return (
    <section className="card form-stack" style={{ maxWidth: 520, margin: '0 auto' }}>
      <div className="row-actions" style={{ justifyContent: 'space-between' }}>
        <span className="badge">
          <QrCode size={14} /> Validación Oficial de Carnet
        </span>
        {onBack && (
          <button type="button" className="btn-secondary" onClick={onBack}>
            <ArrowLeft size={14} /> Volver
          </button>
        )}
      </div>

      {loading && <p className="muted">Verificando validez del carnet...</p>}
      {error && <div className="error-banner">{error}</div>}

      {card && (
        <div
          className="card form-stack"
          style={{ borderTop: `6px solid ${card.league_primary_color || '#C8102E'}` }}
        >
          <div className="brand-block">
            <div className="logo-placeholder">
              {card.league_logo_url ? (
                <img src={card.league_logo_url} alt={`Logo ${card.league_short_name}`} />
              ) : (
                <span>{card.league_short_name.slice(0, 2)}</span>
              )}
            </div>
            <div>
              <strong>{card.league_short_name}</strong>
              <div className="muted">{card.league_name}</div>
            </div>
          </div>

          <div className="row-actions" style={{ alignItems: 'center', gap: '1rem' }}>
            <div className="logo-placeholder" style={{ width: 88, height: 100 }}>
              {card.photo_url ? (
                <img src={card.photo_url} alt={card.full_name} />
              ) : (
                <span>{card.full_name.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div className="form-stack" style={{ gap: '0.35rem' }}>
              <h2 style={{ margin: 0 }}>{card.full_name}</h2>
              <div>
                <strong>Registro:</strong> {card.registration_number}
              </div>
              <div>
                <strong>Equipo:</strong> {card.team_name ?? 'Sin equipo asignado'}
              </div>
              <div>
                <strong>Categoría:</strong> {card.category_name ?? '—'}{' '}
                {card.division_name ? `(${card.division_name})` : ''}
              </div>
              <div>
                <span
                  className={card.sport_status === 'enabled' ? 'success-banner' : 'error-banner'}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.3rem 0.7rem' }}
                >
                  <ShieldCheck size={15} /> Estado: {PLAYER_SPORT_STATUS_LABELS[card.sport_status]}
                </span>
              </div>
            </div>
          </div>

          <p className="muted" style={{ fontSize: '0.8rem', margin: 0 }}>
            Por privacidad, los datos personales, documentos de identidad y estado de multas no se
            muestran en la consulta pública QR.
          </p>
        </div>
      )}
    </section>
  );
}
