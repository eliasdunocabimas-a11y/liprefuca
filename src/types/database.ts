export interface PublicLeagueSummary {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
}

export interface League extends PublicLeagueSummary {
  rif: string | null;
  country: string;
  city: string | null;
  is_active: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  is_platform_super_admin: boolean;
}

export interface PermissionItem {
  id: string;
  code: string;
  module: string;
  name: string;
  description: string | null;
}

export interface RoleDefinition {
  id: string;
  league_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_system: boolean;
  is_active: boolean;
}

export interface RolePermissionLink {
  id: string;
  role_id: string;
  permission_id: string;
}

export interface LeagueMemberRecord {
  id: string;
  league_id: string;
  user_id: string;
  role_id: string;
  status: 'active' | 'inactive' | 'suspended';
  user_profiles?: {
    id: string;
    full_name: string;
    email: string | null;
  } | null;
  roles?: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

export interface SportsModality {
  id: string;
  league_id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface Season {
  id: string;
  league_id: string;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  status: 'draft' | 'active' | 'finished' | 'archived';
  is_current: boolean;
}

export interface Category {
  id: string;
  league_id: string;
  modality_id: string;
  name: string;
  slug: string;
  birth_year_min: number | null;
  birth_year_max: number | null;
  female_extra_years: number;
  players_on_field: number | null;
  min_players_to_start: number | null;
  match_periods: number;
  period_duration_minutes: number | null;
  ball_size: string | null;
  substitutions_limit: number | null;
  allows_reentry: boolean;
  has_offside: boolean;
  allows_goalkeeper_passback: boolean;
  disciplinary_mode: 'pedagogical' | 'standard';
  sort_order: number;
  is_active: boolean;
}

export interface Division {
  id: string;
  league_id: string;
  category_id: string;
  name: string;
  slug: string;
  period_duration_override_minutes: number | null;
  promotion_slots: number;
  relegation_slots: number;
  sort_order: number;
  is_active: boolean;
}

export interface AuditLogEntry {
  id: string;
  league_id: string | null;
  actor_user_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}
