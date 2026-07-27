/**
 * Role-based access control.
 *
 * Permissions are `module:action` strings. A role's grant list may contain the
 * wildcards `*` (everything) or `module:*` (every action on one module), which
 * keeps the matrix readable as it grows. The General Manager holds `*` — the
 * brief calls for a role that can see and edit every corner of the business.
 */

export const MODULES = [
  'dashboard',
  'ib_reports',
  'clients',
  'clinical',
  'scheduling',
  'referrals',
  'staff',
  'credentials',
  'timesheets',
  'rcm',
  'finance',
  'procurement',
  'vendors',
  'assets',
  'energy',
  'inventory',
  'compliance',
  'documents',
  'tasks',
  'reports',
  'admin',
  'audit',
] as const;

export type Module = (typeof MODULES)[number];
export type Action = 'read' | 'write' | 'delete' | 'approve' | 'export';

export const ROLES = [
  'general_manager',
  'executive',
  'clinical_director',
  'ib_manager',
  'prescriber',
  'clinician',
  'case_manager',
  'billing_specialist',
  'finance_manager',
  'hr_manager',
  'compliance_officer',
  'facilities_manager',
  'front_desk',
  'auditor',
] as const;

export type Role = (typeof ROLES)[number];

/** Human-facing labels for the admin console and profile menu. */
export const ROLE_LABELS: Record<Role, string> = {
  general_manager: 'General Manager',
  executive: 'Executive',
  clinical_director: 'Clinical Director',
  ib_manager: 'IB Manager',
  prescriber: 'Prescriber',
  clinician: 'Clinician',
  case_manager: 'Targeted Case Manager',
  billing_specialist: 'Billing Specialist',
  finance_manager: 'Finance Manager',
  hr_manager: 'HR Manager',
  compliance_officer: 'Compliance Officer',
  facilities_manager: 'Facilities Manager',
  front_desk: 'Front Desk',
  auditor: 'Auditor',
};

/** Every module readable, but nothing writable — used by `auditor`. */
const readEverything = MODULES.map((module) => `${module}:read`);

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  // Full control of the platform, including configuration and user management.
  general_manager: ['*'],

  executive: [
    ...readEverything,
    'reports:export',
    'finance:export',
    'rcm:export',
    'ib_reports:export',
    'tasks:write',
  ],

  clinical_director: [
    'dashboard:read',
    'ib_reports:*',
    'clients:*',
    'clinical:*',
    'scheduling:*',
    'referrals:*',
    'staff:read',
    'credentials:read',
    'timesheets:read',
    'timesheets:approve',
    'compliance:read',
    'compliance:write',
    'documents:*',
    'tasks:*',
    'reports:read',
    'reports:export',
    'rcm:read',
  ],

  // Owns the service report log for their pod end to end.
  ib_manager: [
    'dashboard:read',
    'ib_reports:read',
    'ib_reports:write',
    'ib_reports:approve',
    'ib_reports:export',
    'clients:read',
    'clients:write',
    'clinical:read',
    'clinical:write',
    'scheduling:read',
    'scheduling:write',
    'referrals:read',
    'referrals:write',
    'staff:read',
    'timesheets:read',
    'timesheets:approve',
    'compliance:read',
    'compliance:write',
    'documents:read',
    'documents:write',
    'tasks:*',
    'reports:read',
  ],

  prescriber: [
    'dashboard:read',
    'ib_reports:read',
    'ib_reports:write',
    'clients:read',
    'clients:write',
    'clinical:*',
    'scheduling:read',
    'scheduling:write',
    'documents:read',
    'documents:write',
    'tasks:read',
    'tasks:write',
  ],

  clinician: [
    'dashboard:read',
    'ib_reports:read',
    'ib_reports:write',
    'clients:read',
    'clients:write',
    'clinical:read',
    'clinical:write',
    'scheduling:read',
    'scheduling:write',
    'documents:read',
    'documents:write',
    'timesheets:read',
    'timesheets:write',
    'tasks:read',
    'tasks:write',
  ],

  case_manager: [
    'dashboard:read',
    'ib_reports:read',
    'ib_reports:write',
    'clients:read',
    'clients:write',
    'clinical:read',
    'scheduling:read',
    'scheduling:write',
    'referrals:read',
    'documents:read',
    'documents:write',
    'timesheets:read',
    'timesheets:write',
    'tasks:read',
    'tasks:write',
  ],

  billing_specialist: [
    'dashboard:read',
    'ib_reports:read',
    'rcm:*',
    'clients:read',
    'clinical:read',
    'finance:read',
    'reports:read',
    'reports:export',
    'tasks:read',
    'tasks:write',
  ],

  finance_manager: [
    'dashboard:read',
    'finance:*',
    'rcm:*',
    'procurement:*',
    'vendors:*',
    'assets:read',
    'energy:read',
    'inventory:read',
    'reports:*',
    'staff:read',
    'timesheets:read',
    'timesheets:approve',
    'tasks:*',
  ],

  hr_manager: [
    'dashboard:read',
    'staff:*',
    'credentials:*',
    'timesheets:*',
    'compliance:read',
    'documents:read',
    'documents:write',
    'reports:read',
    'tasks:*',
  ],

  compliance_officer: [
    'dashboard:read',
    'compliance:*',
    'audit:read',
    'audit:export',
    'ib_reports:read',
    'ib_reports:export',
    'clients:read',
    'clinical:read',
    'credentials:read',
    'documents:*',
    'reports:read',
    'reports:export',
    'tasks:*',
  ],

  facilities_manager: [
    'dashboard:read',
    'assets:*',
    'energy:*',
    'inventory:*',
    'procurement:read',
    'procurement:write',
    'vendors:read',
    'tasks:*',
    'reports:read',
  ],

  front_desk: [
    'dashboard:read',
    'scheduling:read',
    'scheduling:write',
    'clients:read',
    'clients:write',
    'referrals:read',
    'referrals:write',
    'documents:read',
    'tasks:read',
    'tasks:write',
  ],

  auditor: [...readEverything, 'audit:export', 'reports:export'],
};

/** Expands a role plus any per-user grants into a flat permission set. */
export function permissionsFor(role: Role, extra: string[] = []): Set<string> {
  return new Set([...(ROLE_PERMISSIONS[role] ?? []), ...extra]);
}

/** True when `granted` satisfies `required`, honouring `*` and `module:*`. */
export function can(granted: Set<string>, required: string): boolean {
  if (granted.has('*') || granted.has(required)) return true;
  const [module] = required.split(':');
  return granted.has(`${module}:*`);
}

/**
 * The full effective matrix for a role — used by the client to decide what to
 * render, and by the admin console to explain a role at a glance.
 */
export function effectiveMatrix(role: Role, extra: string[] = []): Record<Module, Action[]> {
  const granted = permissionsFor(role, extra);
  const actions: Action[] = ['read', 'write', 'delete', 'approve', 'export'];
  const matrix = {} as Record<Module, Action[]>;
  for (const module of MODULES) {
    matrix[module] = actions.filter((action) => can(granted, `${module}:${action}`));
  }
  return matrix;
}
