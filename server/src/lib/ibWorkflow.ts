/**
 * The IB service report review workflow, as pure data and pure functions.
 *
 * Kept free of database and Express imports so the rules that decide what may
 * happen to a report can be reasoned about — and tested — on their own.
 *
 *   draft ──submit──▶ submitted ──start_review──▶ under_review ──approve──▶ approved
 *     ▲                                                  │
 *     └──────────── reopen ──── returned ◀── return ─────┘
 *
 * `approved` and `void` are terminal apart from voiding. Reports are never
 * hard-deleted: voiding keeps the log continuous for audit.
 */

export type ReportStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'returned'
  | 'void';

export interface Transition {
  to: ReportStatus;
  permission: string;
  /** Past-tense label used in history entries and toasts. */
  label: string;
  /** Past participle, so error messages read naturally. */
  verb: string;
  /** Requires an explanatory note before it may be applied. */
  requiresNote?: boolean;
}

export const TRANSITIONS: Record<string, Transition> = {
  submit: {
    to: 'submitted',
    permission: 'ib_reports:write',
    label: 'Submitted for review',
    verb: 'submitted',
  },
  start_review: {
    to: 'under_review',
    permission: 'ib_reports:approve',
    label: 'Review started',
    verb: 'moved into review',
  },
  approve: {
    to: 'approved',
    permission: 'ib_reports:approve',
    label: 'Approved',
    verb: 'approved',
  },
  return: {
    to: 'returned',
    permission: 'ib_reports:approve',
    label: 'Returned for correction',
    verb: 'returned',
    requiresNote: true,
  },
  reopen: {
    to: 'draft',
    permission: 'ib_reports:write',
    label: 'Reopened as draft',
    verb: 'reopened',
  },
  void: {
    to: 'void',
    permission: 'ib_reports:delete',
    label: 'Voided',
    verb: 'voided',
    requiresNote: true,
  },
};

/** Actions legally available from each status. */
export const LEGAL_FROM: Record<ReportStatus, string[]> = {
  draft: ['submit', 'void'],
  submitted: ['start_review', 'approve', 'return', 'void'],
  under_review: ['approve', 'return', 'void'],
  returned: ['submit', 'reopen', 'void'],
  approved: ['void'],
  void: [],
};

export const isLegal = (from: ReportStatus, action: string): boolean =>
  LEGAL_FROM[from]?.includes(action) ?? false;

/** Terminal statuses can no longer be edited in place — void and re-log instead. */
export const isLocked = (status: ReportStatus): boolean =>
  status === 'approved' || status === 'void';

/** Minutes floored against the code's unit length. Partial units are not billable. */
export function computeUnits(durationMinutes: number, unitMinutes: number): number {
  if (unitMinutes <= 0 || durationMinutes <= 0) return 0;
  return Math.floor(durationMinutes / unitMinutes);
}
