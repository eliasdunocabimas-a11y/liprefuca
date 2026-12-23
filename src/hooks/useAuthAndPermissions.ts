import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { League, UserProfile } from '../types/database';

interface MemberContext {
  league_id: string;
  role_id: string;
  role_name: string;
  permission_codes: string[];
}

export function useAuthAndPermissions() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memberships, setMemberships] = useState<MemberContext[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const loadContext = useCallback(async (activeSession: Session | null) => {
    if (!supabase || !activeSession) {
      setProfile(null);
      setMemberships([]);
      setLeagues([]);
      setContextError(null);
      return;
    }

    setLoading(true);
    setContextError(null);
    const userId = activeSession.user.id;

    const [profileRes, memberRes, leagueRes] = await Promise.all([
      supabase
        .from('user_profiles')
        .select('id, full_name, email, phone, is_platform_super_admin')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('league_members')
        .select('league_id, role_id, status, roles(name, is_active, role_permissions(permissions(code)))')
        .eq('user_id', userId)
        .eq('status', 'active'),
      supabase.from('leagues').select('*').order('name', { ascending: true }),
    ]);

    const firstError = profileRes.error ?? memberRes.error ?? leagueRes.error;
    if (firstError) {
      setContextError(firstError.message);
    }

    setProfile((profileRes.data as UserProfile | null) ?? null);
    setLeagues((leagueRes.data as League[] | null) ?? []);

    const mappedMemberships: MemberContext[] = ((memberRes.data as unknown[]) ?? []).map((row) => {
      const r = row as {
        league_id: string;
        role_id: string;
        roles?: {
          name?: string;
          is_active?: boolean;
          role_permissions?: Array<{ permissions?: { code?: string } | null }>;
        } | null;
      };
      const codes =
        r.roles?.is_active && r.roles.role_permissions
          ? r.roles.role_permissions
              .map((rp) => rp.permissions?.code)
              .filter((code): code is string => Boolean(code))
          : [];
      return {
        league_id: r.league_id,
        role_id: r.role_id,
        role_name: r.roles?.name ?? 'Perfil',
        permission_codes: codes,
      };
    });

    setMemberships(mappedMemberships);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      const current = data.session ?? null;
      setSession(current);
      loadContext(current);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      loadContext(nextSession);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [loadContext]);

  const hasPermission = useCallback(
    (leagueId: string | null, permissionCode: string): boolean => {
      if (!session || !profile) return false;
      if (profile.is_platform_super_admin) return true;
      if (!leagueId) return false;
      const membership = memberships.find((m) => m.league_id === leagueId);
      return membership ? membership.permission_codes.includes(permissionCode) : false;
    },
    [session, profile, memberships]
  );

  const getRoleNameForLeague = useCallback(
    (leagueId: string | null): string | null => {
      if (profile?.is_platform_super_admin) return 'Super Admin de Plataforma';
      if (!leagueId) return null;
      return memberships.find((m) => m.league_id === leagueId)?.role_name ?? null;
    },
    [profile, memberships]
  );

  return {
    session,
    profile,
    memberships,
    leagues,
    loading,
    contextError,
    hasPermission,
    getRoleNameForLeague,
    refreshContext: () => loadContext(session),
  };
}
