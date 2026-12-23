import { supabase } from './supabase';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function recordAuditLog(params: {
  leagueId: string | null;
  actorUserId: string;
  entityType: string;
  entityId: string;
  action: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  reason?: string;
}): Promise<void> {
  if (!supabase) return;
  await supabase.from('audit_logs').insert({
    league_id: params.leagueId,
    actor_user_id: params.actorUserId,
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    old_data: params.oldData ?? null,
    new_data: params.newData ?? null,
    reason: params.reason ?? null,
  });
}
