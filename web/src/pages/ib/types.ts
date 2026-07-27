/** Shared types and enum lists for the IB service report module. */

export const REPORT_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'approved',
  'returned',
  'void',
] as const;

export const BILLING_STATUSES = [
  'non_billable',
  'unbilled',
  'ready',
  'billed',
  'paid',
  'denied',
  'written_off',
] as const;

export const SERVICE_CATEGORIES = [
  'case_management',
  'care_coordination',
  'psychiatric_support',
  'therapy_support',
  'crisis_response',
  'outreach',
  'collateral_contact',
  'housing_support',
  'benefits_navigation',
  'transportation',
  'school_liaison',
  'court_liaison',
  'discharge_planning',
  'supervision',
  'quality_review',
  'administrative',
] as const;

export const MODALITIES = [
  'in_person',
  'telehealth',
  'phone',
  'community',
  'home',
  'written',
] as const;

export const RISK_FLAGS = ['none', 'low', 'moderate', 'high', 'imminent'] as const;

/** Categories that never involve a specific client. */
export const NON_CLIENT_CATEGORIES = new Set([
  'supervision',
  'quality_review',
  'administrative',
]);

export interface IbReport {
  id: number;
  report_no: string;
  log_date: string;
  ib_manager_id: number;
  ib_manager_name: string | null;
  performed_by_id: number | null;
  performed_by_name: string | null;
  care_team_id: number | null;
  care_team_name: string | null;
  location_id: number | null;
  location_name: string | null;
  program_id: number | null;
  program_name: string | null;
  client_id: number | null;
  client_name: string | null;
  client_mrn: string | null;
  client_risk_level: string | null;
  episode_id: number | null;
  service_category: string;
  service_code_id: number | null;
  service_code: string | null;
  service_code_description: string | null;
  activity_summary: string;
  modality: string;
  place_of_service: string | null;
  start_time: string | null;
  end_time: string | null;
  duration_minutes: number;
  units: number;
  travel_minutes: number;
  travel_miles: number;
  participants: string | null;
  collateral_contacts: string | null;
  presenting_situation: string | null;
  interventions: string | null;
  client_response: string | null;
  next_steps: string | null;
  goal_ids: string;
  outcome_rating: number | null;
  risk_flag: string;
  follow_up_required: number;
  follow_up_due_on: string | null;
  billable: number;
  billing_status: string;
  charge_cents: number;
  claim_id: number | null;
  claim_no: string | null;
  status: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  approved_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  signature_name: string | null;
  signature_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IbReportEvent {
  id: number;
  report_id: number;
  event: string;
  from_status: string | null;
  to_status: string | null;
  actor_name: string | null;
  notes: string | null;
  created_at: string;
}

export interface IbReportAction {
  action: string;
  to: string;
  label: string;
  verb: string;
  permission: string;
  requiresNote?: boolean;
}

export interface IbReportDetail extends IbReport {
  events: IbReportEvent[];
  goals: {
    id: number;
    goal: string;
    objective: string | null;
    domain: string | null;
    progress_pct: number;
    status: string;
  }[];
  availableActions: IbReportAction[];
}

export interface IbSummary {
  totals: {
    reports: number;
    minutes: number;
    miles: number;
    units: number;
    charge_cents: number;
    clients_served: number;
    awaiting_review: number;
    returned: number;
    drafts: number;
    follow_ups: number;
    high_risk: number;
    unbilled: number;
  };
  byCategory: { category: string; reports: number; minutes: number; charge_cents: number }[];
  byManager: {
    id: number;
    name: string;
    reports: number;
    minutes: number;
    charge_cents: number;
    approved: number;
  }[];
  trend: { date: string; reports: number; minutes: number }[];
}
