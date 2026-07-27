/**
 * A single mapping from domain status values to visual tone.
 *
 * Keeping this in one place is what stops "approved" being green on one screen
 * and blue on the next — the fastest way to make an enterprise app feel
 * untrustworthy.
 */

export type Tone = 'neutral' | 'positive' | 'caution' | 'critical' | 'info' | 'accent' | 'brand';

const TONES: Record<string, Tone> = {
  // IB service report workflow
  draft: 'neutral',
  submitted: 'info',
  under_review: 'accent',
  approved: 'positive',
  returned: 'caution',
  void: 'neutral',

  // Billing
  non_billable: 'neutral',
  unbilled: 'neutral',
  ready: 'info',
  billed: 'accent',
  paid: 'positive',
  partially_paid: 'caution',
  denied: 'critical',
  rejected: 'critical',
  appealed: 'caution',
  written_off: 'neutral',
  disputed: 'critical',

  // Generic lifecycle
  active: 'positive',
  inactive: 'neutral',
  open: 'info',
  closed: 'neutral',
  pending: 'caution',
  pending_approval: 'caution',
  pending_verification: 'caution',
  pending_signature: 'caution',
  in_progress: 'info',
  completed: 'positive',
  done: 'positive',
  cancelled: 'neutral',
  blocked: 'critical',
  suspended: 'critical',
  disabled: 'neutral',
  planned: 'neutral',
  forming: 'info',
  retired: 'neutral',
  paused: 'caution',
  expired: 'critical',
  expiring: 'caution',
  revoked: 'critical',
  exhausted: 'critical',
  termed: 'critical',
  overdue: 'critical',
  assigned: 'info',
  waived: 'neutral',
  superseded: 'neutral',
  discontinued: 'neutral',

  // Clients
  prospect: 'info',
  waitlist: 'caution',
  on_hold: 'caution',
  discharged: 'neutral',

  // Staff
  onboarding: 'info',
  leave: 'caution',
  terminated: 'neutral',

  // Clinical notes
  signed: 'positive',
  cosigned: 'positive',
  cosign_required: 'caution',
  locked: 'neutral',
  voided: 'neutral',

  // Scheduling
  scheduled: 'info',
  confirmed: 'brand',
  checked_in: 'accent',
  in_session: 'accent',
  no_show: 'critical',
  rescheduled: 'caution',

  // Risk and severity
  none: 'neutral',
  low: 'positive',
  moderate: 'caution',
  high: 'critical',
  critical: 'critical',
  imminent: 'critical',
  sentinel: 'critical',
  urgent: 'critical',
  emergent: 'critical',
  routine: 'neutral',
  normal: 'neutral',
  observation: 'neutral',
  minor: 'caution',
  major: 'critical',

  // Assets / procurement
  in_service: 'positive',
  in_repair: 'caution',
  standby: 'info',
  lost: 'critical',
  disposed: 'neutral',
  ordered: 'info',
  received: 'positive',
  partially_received: 'caution',
  accepted: 'positive',
  resolved: 'positive',
  accepted_risk: 'caution',
  remediation: 'caution',
  findings_issued: 'caution',
  under_review_status: 'accent',
  corrective_action: 'caution',
  investigating: 'info',
  contacted: 'info',
  admitted: 'positive',
  declined: 'neutral',
  duplicate: 'neutral',
  new: 'info',
  met: 'positive',
  partially_met: 'caution',
  deferred: 'neutral',
  reimbursed: 'positive',
  approved_status: 'positive',
};

export const toneFor = (status: string | null | undefined): Tone =>
  (status ? TONES[status] : undefined) ?? 'neutral';

/** Tailwind classes per tone, tuned so both schemes keep AA contrast. */
export const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-surface-sunken text-muted ring-1 ring-inset ring-hairline',
  positive: 'bg-positive/10 text-positive ring-1 ring-inset ring-positive/25',
  caution: 'bg-caution/10 text-caution ring-1 ring-inset ring-caution/25',
  critical: 'bg-critical/10 text-critical ring-1 ring-inset ring-critical/25',
  info: 'bg-info/10 text-info ring-1 ring-inset ring-info/25',
  accent: 'bg-accent/10 text-accent ring-1 ring-inset ring-accent/25',
  brand: 'bg-brand-500/10 text-brand-600 ring-1 ring-inset ring-brand-500/25',
};

/** Solid dot colour, for legends and inline indicators. */
export const TONE_DOTS: Record<Tone, string> = {
  neutral: 'bg-faint',
  positive: 'bg-positive',
  caution: 'bg-caution',
  critical: 'bg-critical',
  info: 'bg-info',
  accent: 'bg-accent',
  brand: 'bg-brand-500',
};
