import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { AuditLogEntry } from '../types/database';

interface AuditPanelProps {
  leagueId: string;
}

export function AuditPanel({ leagueId }: AuditPanelProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!supabase || !leagueId) return;
    let cancelled = false;
    setLoading(true);
    supabase
      .from('audit_logs')
      .select('*')
      .eq('league_id', leagueId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (cancelled) return;
        setLogs((data as AuditLogEntry[]) ?? []);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [leagueId]);

  return (
    <section className="card">
      <h3>
        <History size={16} /> Bitácora de Auditoría
      </h3>
      <p className="muted">Registro inmutable de operaciones administrativas de la liga.</p>

      {loading ? (
        <p className="muted">Cargando registros...</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Entidad</th>
                <th>Acción</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.created_at).toLocaleString()}</td>
                  <td>{entry.entity_type}</td>
                  <td>
                    <span className="badge-neutral">{entry.action}</span>
                  </td>
                  <td>
                    <code>{JSON.stringify(entry.new_data ?? entry.old_data ?? {})}</code>
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    No hay eventos registrados todavía en esta liga.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
