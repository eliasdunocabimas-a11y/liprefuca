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
  referee_edit_window_hours?: number;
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

export type TeamRegistrationStatus = 'pending' | 'active' | 'suspended' | 'withdrawn';

export interface PublicTeam {
  id: string;
  league_id: string;
  season_id: string;
  modality_id: string;
  category_id: string;
  division_id: string | null;
  name: string;
  slug: string;
  crest_url: string | null;
  coach_name: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  registration_status: TeamRegistrationStatus;
  club_name?: string | null;
}

export interface Team extends PublicTeam {
  delegate_name: string | null;
  delegate_phone: string | null;
  delegate_email: string | null;
  custom_fields: Record<string, string>;
  created_at: string;
}

export interface ImportColumnTemplate {
  id: string;
  league_id: string;
  entity_type: 'teams' | 'players' | 'transfers';
  column_key: string;
  header_label: string;
  target_field: string;
  is_required: boolean;
  is_active: boolean;
  is_system_protected: boolean;
  sort_order: number;
}

export interface ImportBatch {
  id: string;
  league_id: string;
  entity_type: 'teams' | 'players' | 'transfers';
  file_name: string;
  total_rows: number;
  imported_count: number;
  error_count: number;
  created_at: string;
}

export type PlayerDocumentType = 'CI' | 'Pasaporte' | 'Licencia';
export type PlayerSportStatus = 'enabled' | 'suspended' | 'inactive';

export interface Player {
  id: string;
  league_id: string;
  modality_id: string | null;
  category_id: string | null;
  division_id: string | null;
  current_team_id: string | null;
  first_name: string;
  last_name: string;
  document_type: PlayerDocumentType;
  document_number: string;
  birth_date: string | null;
  nationality: string;
  gender: 'M' | 'F' | null;
  phone: string | null;
  email: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  blood_type: string | null;
  jersey_number: number | null;
  registration_date: string;
  registration_number: string;
  qr_token: string;
  photo_url: string | null;
  id_document_path: string | null;
  minor_authorization_path: string | null;
  sport_status: PlayerSportStatus;
  user_id: string | null;
  custom_fields: Record<string, string>;
  created_at: string;
}

export interface PlayerTeamHistory {
  id: string;
  league_id: string;
  player_id: string;
  team_id: string | null;
  category_id: string | null;
  jersey_number: number | null;
  start_date: string;
  end_date: string | null;
  notes: string | null;
  teams?: { name: string } | null;
  categories?: { name: string } | null;
}

export interface PublicPlayerCard {
  player_id: string;
  league_id: string;
  qr_token: string;
  registration_number: string;
  full_name: string;
  photo_url: string | null;
  sport_status: PlayerSportStatus;
  league_name: string;
  league_short_name: string;
  league_logo_url: string | null;
  league_primary_color: string;
  team_name: string | null;
  team_crest_url: string | null;
  modality_name: string | null;
  category_name: string | null;
  division_name: string | null;
}

export type TournamentFormat = 'league' | 'groups_knockout' | 'knockout';
export type TournamentStatus = 'draft' | 'active' | 'finished' | 'archived';
export type StageType = 'regular' | 'groups' | 'knockout' | 'semifinal' | 'final';
export type MatchStatus =
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'postponed'
  | 'suspended'
  | 'forfeit'
  | 'cancelled';

export interface Tournament {
  id: string;
  league_id: string;
  season_id: string;
  modality_id: string;
  category_id: string;
  division_id: string | null;
  name: string;
  slug: string;
  format: TournamentFormat;
  points_win: number;
  points_draw: number;
  points_loss: number;
  forfeit_win_goals: number;
  forfeit_loss_goals: number;
  abandonment_point_deduction: number;
  technical_blowout_diff: number;
  is_home_and_away: boolean;
  status: TournamentStatus;
  rules_notes: string | null;
  annexes_closed?: boolean;
  annexes_closed_at?: string | null;
  created_at: string;
}

export interface TournamentTeam {
  id: string;
  league_id: string;
  tournament_id: string;
  team_id: string;
  group_name: string;
  status: 'active' | 'disqualified' | 'withdrawn';
  forfeit_count: number;
  manual_point_adjustment: number;
}

export interface TournamentStage {
  id: string;
  league_id: string;
  tournament_id: string;
  name: string;
  stage_type: StageType;
  is_home_and_away: boolean;
  sort_order: number;
}

export interface Matchday {
  id: string;
  league_id: string;
  tournament_id: string;
  stage_id: string;
  name: string;
  matchday_number: number;
  start_date: string | null;
  end_date: string | null;
}

export interface Match {
  id: string;
  league_id: string;
  tournament_id: string;
  stage_id: string;
  matchday_id: string;
  home_team_id: string;
  away_team_id: string;
  leg_number: 1 | 2;
  scheduled_at: string | null;
  venue: string | null;
  referee_user_id: string | null;
  status: MatchStatus;
  status_reason: string | null;
  home_score: number | null;
  away_score: number | null;
}

export interface MatchScheduleHistory {
  id: string;
  league_id: string;
  match_id: string;
  old_scheduled_at: string | null;
  new_scheduled_at: string | null;
  old_venue: string | null;
  new_venue: string | null;
  old_status: string | null;
  new_status: string | null;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
}

export type MatchReportStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'yellow_card'
  | 'second_yellow'
  | 'red_card'
  | 'goalkeeper_appearance';

export interface MatchReport {
  id: string;
  league_id: string;
  tournament_id: string;
  match_id: string;
  referee_user_id: string | null;
  assistant_referees: string | null;
  home_coach_name: string | null;
  away_coach_name: string | null;
  home_score: number;
  away_score: number;
  is_forfeit: boolean;
  forfeit_winner_team_id: string | null;
  technical_blowout_sealed: boolean;
  mvp_player_id: string | null;
  incidents: string | null;
  status: MatchReportStatus;
  submitted_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  rejection_reason: string | null;
  last_edit_reason?: string | null;
  last_edited_at?: string | null;
  last_edited_by?: string | null;
  created_at: string;
}

export interface MatchEvent {
  id: string;
  league_id: string;
  report_id: string;
  match_id: string;
  team_id: string;
  player_id: string | null;
  event_type: MatchEventType;
  minute: number | null;
  counts_for_match_score: boolean;
  notes: string | null;
}

export interface MatchReportAudit {
  id: string;
  league_id: string;
  report_id: string;
  match_id: string;
  edited_by: string | null;
  reason: string;
  old_snapshot: Record<string, unknown>;
  new_snapshot: Record<string, unknown>;
  created_at: string;
}

export type FineSourceType = 'yellow_card' | 'second_yellow' | 'red_card' | 'committee' | 'manual';
export type FineStatus = 'pending' | 'paid' | 'waived';
export type SuspensionReasonType =
  | 'second_yellow'
  | 'red_card'
  | 'yellow_accumulation'
  | 'committee'
  | 'manual';
export type SuspensionStatus = 'active' | 'served' | 'lifted';

export interface DisciplineSettings {
  league_id: string;
  yellow_card_fee: number;
  second_yellow_fee: number;
  red_card_fee: number;
  committee_fee: number;
  yellows_for_suspension: number;
  second_yellow_matches: number;
  direct_red_matches: number;
  yellow_accumulation_matches: number;
  allow_partial_payments: boolean;
  block_ineligible_in_lineup: boolean;
  updated_at?: string;
}

export interface DisciplinaryFine {
  id: string;
  league_id: string;
  tournament_id: string | null;
  match_id: string | null;
  match_event_id: string | null;
  player_id: string | null;
  team_id: string | null;
  source_type: FineSourceType;
  amount: number;
  currency: string;
  status: FineStatus;
  notes: string | null;
  issued_at: string;
  paid_at: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  receipt_path: string | null;
  confirmed_by: string | null;
  created_at: string;
}

export interface PlayerSuspension {
  id: string;
  league_id: string;
  tournament_id: string | null;
  stage_id: string | null;
  match_id: string | null;
  match_event_id: string | null;
  player_id: string;
  team_id: string | null;
  reason_type: SuspensionReasonType;
  reason_detail: string;
  measure_unit: 'matches' | 'until_date';
  matches_total: number;
  matches_served: number;
  end_date: string | null;
  is_pedagogical: boolean;
  status: SuspensionStatus;
  served_match_ids: string[];
  created_at: string;
}

export interface FinePaymentLog {
  id: string;
  league_id: string;
  fine_id: string;
  player_id: string | null;
  team_id: string | null;
  action: 'charge' | 'full_payment' | 'waived';
  amount: number;
  payment_method: string | null;
  payment_reference: string | null;
  receipt_path: string | null;
  notes: string | null;
  actor_user_id: string | null;
  created_at: string;
}

export type TransferType = 'club_transfer' | 'same_club_transit';
export type TransferStatus =
  | 'draft'
  | 'requested'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface TransferSettings {
  league_id: string;
  transfer_fee: number;
  league_share_pct: number;
  origin_club_share_pct: number;
  block_after_annexes_close: boolean;
  require_solvency: boolean;
  allow_transit_only_same_club: boolean;
  updated_at?: string;
}

export interface PlayerTransfer {
  id: string;
  league_id: string;
  tournament_id: string | null;
  player_id: string;
  transfer_type: TransferType;
  origin_team_id: string | null;
  destination_team_id: string;
  origin_category_id: string | null;
  destination_category_id: string | null;
  destination_division_id: string | null;
  status: TransferStatus;
  solvency_verified: boolean;
  solvency_notes: string | null;
  fee_amount: number;
  league_fee_share: number;
  origin_club_fee_share: number;
  payment_status: 'pending' | 'paid' | 'waived';
  payment_reference: string | null;
  requested_by: string | null;
  requested_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_reason: string | null;
  notes: string | null;
  created_at: string;
}

export interface PublicSanctionBulletin {
  suspension_id: string;
  league_id: string;
  tournament_id: string | null;
  player_id: string;
  player_name: string;
  team_name: string | null;
  category_name: string | null;
  reason_type: SuspensionReasonType;
  reason_detail: string;
  measure_unit: 'matches' | 'until_date';
  matches_total: number;
  matches_served: number;
  end_date: string | null;
  is_pedagogical: boolean;
  status: SuspensionStatus;
  updated_at: string;
}

export interface MatchVideo {
  id: string;
  league_id: string;
  tournament_id: string | null;
  match_id: string | null;
  title: string;
  category_tag: 'partido' | 'jugada' | 'resumen';
  video_url: string;
  storage_path: string | null;
  is_public: boolean;
  description: string | null;
  created_at: string;
}

export interface MatchGraphicCard {
  id: string;
  league_id: string;
  match_id: string;
  report_id: string | null;
  headline: string;
  highlight_note: string | null;
  accent_color: string | null;
  is_public: boolean;
  created_at: string;
}

export interface Sponsor {
  id: string;
  league_id: string;
  name: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  contract_amount: number;
  payment_status: 'pending' | 'paid' | 'overdue';
  payment_reference: string | null;
  contract_start: string | null;
  contract_end: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export type AdPlacement = 'entry_interstitial' | 'home_banner';
export type AdCampaignStatus = 'draft' | 'active' | 'paused' | 'finished';
export type AdEventType = 'impression' | 'effective_view' | 'click';

export interface AdCampaign {
  id: string;
  league_id: string;
  sponsor_id: string;
  title: string;
  placement: AdPlacement;
  image_url: string;
  target_url: string | null;
  cta_text: string | null;
  start_date: string;
  end_date: string;
  status: AdCampaignStatus;
  skip_after_seconds: number;
  launch_delay_seconds: number;
  effective_view_seconds: number;
  frequency_mode: 'once_per_session' | 'once_per_hours';
  frequency_hours: number;
  created_at: string;
}

export interface AdEvent {
  id: string;
  league_id: string;
  campaign_id: string;
  event_type: AdEventType;
  visitor_session_key: string | null;
  created_at: string;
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
