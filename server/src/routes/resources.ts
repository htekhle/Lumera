/**
 * Registers the CRUD surface for every ERP module.
 *
 * Each entry declares how a table is read (joins, searchable and filterable
 * columns) and what a valid write looks like. The shared factory in
 * `lib/resource.ts` turns that into a permission-checked, audited REST router.
 */
import { Router } from 'express';
import { z } from 'zod';
import { nextNumber } from '../db/index.js';
import { defineResource } from '../lib/resource.js';

// -----------------------------------------------------------------------------
// Field helpers — keep the schemas below readable.
// -----------------------------------------------------------------------------

const text = () => z.string().nullable().optional();
const requiredText = (message: string) => z.string().min(1, message);
const int = () => z.coerce.number().int().nullable().optional();
const money = () => z.coerce.number().int().nullable().optional();
const decimal = () => z.coerce.number().nullable().optional();
/** SQLite stores booleans as 0/1; accept either shape from the client. */
const flag = () =>
  z.coerce
    .boolean()
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? 1 : 0));

/** Builds create/update pairs: update is always the partial of create. */
function schemas<T extends z.ZodRawShape>(shape: T) {
  const createSchema = z.object(shape);
  return { createSchema, updateSchema: createSchema.partial() };
}

const fullName = (row: Record<string, unknown>) => `${row.first_name} ${row.last_name}`;

export const resourcesRouter = Router();

/** Mounts a resource at `/api/<path>`. */
const mount = (path: string, router: Router) => resourcesRouter.use(`/${path}`, router);

// -----------------------------------------------------------------------------
// Organisation
// -----------------------------------------------------------------------------

mount(
  'locations',
  defineResource({
    name: 'locations',
    table: 'locations',
    module: 'admin',
    alias: 'l',
    searchColumns: ['l.name', 'l.code', 'l.city'],
    filterColumns: ['status', 'type'],
    sortColumns: ['name', 'code', 'city', 'status'],
    defaultSort: 'l.name ASC',
    describe: (row) => String(row.name),
    ...schemas({
      code: requiredText('A short code is required'),
      name: requiredText('Name is required'),
      type: z.enum(['clinic', 'admin', 'telehealth', 'community', 'energy_site', 'warehouse']),
      address1: text(),
      address2: text(),
      city: text(),
      state: text(),
      zip: text(),
      county: text(),
      phone: text(),
      fax: text(),
      timezone: text(),
      npi: text(),
      place_of_service_code: text(),
      square_feet: int(),
      opened_on: text(),
      status: z.enum(['active', 'planned', 'closed']).optional(),
    }),
  }),
);

mount(
  'programs',
  defineResource({
    name: 'programs',
    table: 'programs',
    module: 'admin',
    alias: 'p',
    columns: ['l.name AS location_name', "m.first_name || ' ' || m.last_name AS manager_name"],
    joins: 'LEFT JOIN locations l ON l.id = p.location_id LEFT JOIN employees m ON m.id = p.manager_id',
    searchColumns: ['p.name', 'p.code'],
    filterColumns: ['status', 'service_line', 'location_id'],
    sortColumns: ['name', 'code', 'service_line'],
    defaultSort: 'p.name ASC',
    describe: (row) => String(row.name),
    ...schemas({
      code: requiredText('A short code is required'),
      name: requiredText('Name is required'),
      service_line: z.enum([
        'psychiatry',
        'therapy',
        'addiction',
        'childrens',
        'case_management',
        'crisis',
        'telehealth',
        'energy',
        'administration',
      ]),
      description: text(),
      location_id: int(),
      manager_id: int(),
      gl_code: text(),
      capacity: int(),
      status: z.enum(['active', 'paused', 'retired']).optional(),
    }),
  }),
);

mount(
  'care-teams',
  defineResource({
    name: 'care_teams',
    table: 'care_teams',
    module: 'clients',
    alias: 't',
    columns: [
      'l.name AS location_name',
      "mgr.first_name || ' ' || mgr.last_name AS ib_manager_name",
      "rx.first_name || ' ' || rx.last_name AS prescriber_name",
      '(SELECT COUNT(*) FROM clients c WHERE c.care_team_id = t.id AND c.status = \'active\') AS panel_size',
      '(SELECT COUNT(*) FROM care_team_members m WHERE m.care_team_id = t.id AND m.left_on IS NULL) AS member_count',
    ],
    joins: `LEFT JOIN locations l ON l.id = t.location_id
            LEFT JOIN employees mgr ON mgr.id = t.ib_manager_id
            LEFT JOIN employees rx ON rx.id = t.prescriber_id`,
    searchColumns: ['t.name', 't.code'],
    filterColumns: ['status', 'location_id', 'ib_manager_id'],
    sortColumns: ['name', 'code', 'status'],
    defaultSort: 't.name ASC',
    describe: (row) => String(row.name),
    ...schemas({
      code: requiredText('A short code is required'),
      name: requiredText('Name is required'),
      location_id: int(),
      ib_manager_id: int(),
      prescriber_id: int(),
      panel_target: int(),
      status: z.enum(['active', 'forming', 'retired']).optional(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Workforce
// -----------------------------------------------------------------------------

mount(
  'employees',
  defineResource({
    name: 'employees',
    table: 'employees',
    module: 'staff',
    alias: 'e',
    columns: [
      'l.name AS location_name',
      'p.name AS program_name',
      "s.first_name || ' ' || s.last_name AS supervisor_name",
      `(SELECT COUNT(*) FROM credentials c
         WHERE c.employee_id = e.id AND c.expires_on IS NOT NULL
           AND c.expires_on <= date('now', '+60 days')
           AND c.status != 'expired') AS credentials_expiring`,
    ],
    joins: `LEFT JOIN locations l ON l.id = e.location_id
            LEFT JOIN programs p ON p.id = e.program_id
            LEFT JOIN employees s ON s.id = e.supervisor_id`,
    searchColumns: ['e.first_name', 'e.last_name', 'e.email', 'e.employee_no', 'e.job_title'],
    filterColumns: ['status', 'discipline', 'employment_type', 'location_id', 'program_id'],
    sortColumns: ['last_name', 'employee_no', 'job_title', 'hire_date', 'status'],
    defaultSort: 'e.last_name ASC',
    describe: fullName,
    beforeCreate: (input) => ({
      ...input,
      employee_no: input.employee_no ?? nextNumber('employees', 'employee_no', 'EMP-', 4),
    }),
    ...schemas({
      employee_no: text(),
      first_name: requiredText('First name is required'),
      last_name: requiredText('Last name is required'),
      preferred_name: text(),
      credentials_suffix: text(),
      email: z.string().email('Enter a valid email').nullable().optional(),
      phone: text(),
      job_title: requiredText('Job title is required'),
      discipline: z
        .enum([
          'psychiatry',
          'nursing',
          'therapy',
          'case_management',
          'peer_support',
          'billing',
          'finance',
          'hr',
          'compliance',
          'operations',
          'facilities',
          'it',
          'energy',
        ])
        .nullable()
        .optional(),
      employment_type: z.enum(['full_time', 'part_time', 'prn', 'contract', 'intern']).optional(),
      program_id: int(),
      location_id: int(),
      supervisor_id: int(),
      npi: text(),
      license_level: text(),
      hire_date: text(),
      termination_date: text(),
      fte: decimal(),
      comp_type: z.enum(['salary', 'hourly']).optional(),
      annual_salary_cents: money(),
      hourly_rate_cents: money(),
      billable_target_hours: decimal(),
      status: z.enum(['active', 'onboarding', 'leave', 'terminated']).optional(),
    }),
  }),
);

mount(
  'credentials',
  defineResource({
    name: 'credentials',
    table: 'credentials',
    module: 'credentials',
    alias: 'c',
    columns: [
      "e.first_name || ' ' || e.last_name AS employee_name",
      'e.job_title AS employee_title',
      'e.location_id AS employee_location_id',
      "CAST(julianday(c.expires_on) - julianday('now') AS INTEGER) AS days_until_expiry",
    ],
    joins: 'LEFT JOIN employees e ON e.id = c.employee_id',
    searchColumns: ['c.name', 'c.identifier', 'e.first_name', 'e.last_name'],
    filterColumns: ['status', 'type', 'employee_id'],
    sortColumns: ['expires_on', 'name', 'type', 'status'],
    defaultSort: 'c.expires_on ASC',
    dateColumn: 'expires_on',
    describe: (row) => `${row.name}`,
    ...schemas({
      employee_id: z.coerce.number().int().positive('Select an employee'),
      type: z.enum([
        'license',
        'certification',
        'dea',
        'caqh',
        'npi',
        'cpr',
        'cpi',
        'background_check',
        'tb_screening',
        'immunization',
        'malpractice',
        'driver_license',
      ]),
      name: requiredText('Name is required'),
      identifier: text(),
      issuing_body: text(),
      state: text(),
      issued_on: text(),
      expires_on: text(),
      status: z.enum(['active', 'expiring', 'expired', 'pending', 'revoked']).optional(),
      notes: text(),
    }),
  }),
);

mount(
  'training',
  defineResource({
    name: 'training_records',
    table: 'training_records',
    module: 'credentials',
    alias: 't',
    columns: ["e.first_name || ' ' || e.last_name AS employee_name"],
    joins: 'LEFT JOIN employees e ON e.id = t.employee_id',
    searchColumns: ['t.course', 'e.first_name', 'e.last_name'],
    filterColumns: ['status', 'category', 'employee_id'],
    sortColumns: ['completed_on', 'expires_on', 'course', 'status'],
    defaultSort: 't.expires_on ASC',
    describe: (row) => String(row.course),
    ...schemas({
      employee_id: z.coerce.number().int().positive('Select an employee'),
      course: requiredText('Course is required'),
      category: z
        .enum(['hipaa', 'safety', 'clinical', 'ethics', 'ehr', 'de_escalation', 'orientation', 'energy'])
        .nullable()
        .optional(),
      required: flag(),
      completed_on: text(),
      expires_on: text(),
      score: int(),
      status: z.enum(['assigned', 'in_progress', 'completed', 'overdue', 'waived']).optional(),
    }),
  }),
);

mount(
  'timesheets',
  defineResource({
    name: 'timesheets',
    table: 'timesheets',
    module: 'timesheets',
    alias: 't',
    columns: [
      "e.first_name || ' ' || e.last_name AS employee_name",
      'e.job_title AS employee_title',
      "a.first_name || ' ' || a.last_name AS approver_name",
    ],
    joins: 'LEFT JOIN employees e ON e.id = t.employee_id LEFT JOIN employees a ON a.id = t.approved_by',
    searchColumns: ['e.first_name', 'e.last_name'],
    filterColumns: ['status', 'employee_id'],
    sortColumns: ['period_start', 'total_hours', 'status'],
    defaultSort: 't.period_start DESC',
    dateColumn: 'period_start',
    describe: (row) => `${row.employee_name ?? 'timesheet'} ${row.period_start}`,
    ...schemas({
      employee_id: z.coerce.number().int().positive('Select an employee'),
      period_start: requiredText('Period start is required'),
      period_end: requiredText('Period end is required'),
      total_hours: decimal(),
      billable_hours: decimal(),
      status: z.enum(['open', 'submitted', 'approved', 'rejected', 'paid']).optional(),
      submitted_at: text(),
      approved_by: int(),
      approved_at: text(),
      notes: text(),
    }),
  }),
);

mount(
  'time-entries',
  defineResource({
    name: 'time_entries',
    table: 'time_entries',
    module: 'timesheets',
    alias: 'te',
    columns: ["e.first_name || ' ' || e.last_name AS employee_name", 'p.name AS program_name'],
    joins: 'LEFT JOIN employees e ON e.id = te.employee_id LEFT JOIN programs p ON p.id = te.program_id',
    searchColumns: ['te.notes', 'e.first_name', 'e.last_name'],
    filterColumns: ['employee_id', 'activity', 'timesheet_id', 'program_id'],
    sortColumns: ['work_date', 'hours'],
    defaultSort: 'te.work_date DESC',
    dateColumn: 'work_date',
    describe: (row) => `${row.hours}h ${row.activity}`,
    ...schemas({
      timesheet_id: int(),
      employee_id: z.coerce.number().int().positive('Select an employee'),
      work_date: requiredText('Work date is required'),
      hours: z.coerce.number().min(0).max(24),
      activity: z.enum([
        'direct_service',
        'documentation',
        'supervision',
        'travel',
        'training',
        'admin',
        'outreach',
        'on_call',
        'pto',
        'holiday',
      ]),
      billable: flag(),
      program_id: int(),
      notes: text(),
    }),
  }),
);

mount(
  'pto',
  defineResource({
    name: 'pto_requests',
    table: 'pto_requests',
    module: 'timesheets',
    alias: 'r',
    columns: ["e.first_name || ' ' || e.last_name AS employee_name"],
    joins: 'LEFT JOIN employees e ON e.id = r.employee_id',
    searchColumns: ['e.first_name', 'e.last_name', 'r.reason'],
    filterColumns: ['status', 'type', 'employee_id'],
    sortColumns: ['start_date', 'hours', 'status'],
    defaultSort: 'r.start_date DESC',
    dateColumn: 'start_date',
    describe: (row) => `${row.type} ${row.start_date}`,
    ...schemas({
      employee_id: z.coerce.number().int().positive('Select an employee'),
      type: z.enum(['vacation', 'sick', 'personal', 'bereavement', 'fmla', 'unpaid', 'jury']),
      start_date: requiredText('Start date is required'),
      end_date: requiredText('End date is required'),
      hours: z.coerce.number().min(0),
      reason: text(),
      status: z.enum(['pending', 'approved', 'denied', 'cancelled']).optional(),
      decided_by: int(),
      decided_at: text(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Clients and clinical
// -----------------------------------------------------------------------------

mount(
  'clients',
  defineResource({
    name: 'clients',
    table: 'clients',
    module: 'clients',
    alias: 'c',
    columns: [
      'l.name AS location_name',
      't.name AS care_team_name',
      "cl.first_name || ' ' || cl.last_name AS primary_clinician_name",
      "cm.first_name || ' ' || cm.last_name AS case_manager_name",
      "rx.first_name || ' ' || rx.last_name AS prescriber_name",
      'py.name AS primary_payer_name',
      "CAST((julianday('now') - julianday(c.date_of_birth)) / 365.25 AS INTEGER) AS age",
      '(SELECT MAX(e.encounter_date) FROM encounters e WHERE e.client_id = c.id) AS last_seen_on',
      "(SELECT COUNT(*) FROM ib_service_reports r WHERE r.client_id = c.id AND r.status != 'void') AS service_report_count",
    ],
    joins: `LEFT JOIN locations l ON l.id = c.primary_location_id
            LEFT JOIN care_teams t ON t.id = c.care_team_id
            LEFT JOIN employees cl ON cl.id = c.primary_clinician_id
            LEFT JOIN employees cm ON cm.id = c.case_manager_id
            LEFT JOIN employees rx ON rx.id = c.prescriber_id
            LEFT JOIN client_insurance ci ON ci.client_id = c.id AND ci.rank = 'primary' AND ci.status = 'active'
            LEFT JOIN payers py ON py.id = ci.payer_id`,
    searchColumns: ['c.first_name', 'c.last_name', 'c.mrn', 'c.phone', 'c.email', 'c.city'],
    filterColumns: [
      'status',
      'risk_level',
      'care_team_id',
      'primary_location_id',
      'primary_clinician_id',
      'case_manager_id',
      'county',
    ],
    sortColumns: ['last_name', 'mrn', 'intake_date', 'risk_level', 'status'],
    defaultSort: 'c.last_name ASC',
    describe: (row) => `${fullName(row)} (${row.mrn})`,
    beforeCreate: (input) => ({
      ...input,
      mrn: input.mrn ?? nextNumber('clients', 'mrn', 'LH-', 6),
    }),
    ...schemas({
      mrn: text(),
      first_name: requiredText('First name is required'),
      last_name: requiredText('Last name is required'),
      preferred_name: text(),
      date_of_birth: requiredText('Date of birth is required'),
      sex_at_birth: z.enum(['female', 'male', 'intersex', 'undisclosed']).nullable().optional(),
      gender_identity: text(),
      pronouns: text(),
      phone: text(),
      phone_alt: text(),
      email: text(),
      address1: text(),
      address2: text(),
      city: text(),
      state: text(),
      zip: text(),
      county: text(),
      preferred_language: text(),
      interpreter_needed: flag(),
      emergency_contact_name: text(),
      emergency_contact_phone: text(),
      emergency_contact_relation: text(),
      guardian_name: text(),
      primary_location_id: int(),
      care_team_id: int(),
      primary_clinician_id: int(),
      case_manager_id: int(),
      prescriber_id: int(),
      referral_source: text(),
      risk_level: z.enum(['low', 'moderate', 'high', 'critical']).optional(),
      status: z
        .enum(['prospect', 'waitlist', 'active', 'on_hold', 'discharged', 'inactive'])
        .optional(),
      consent_on_file: flag(),
      roi_on_file: flag(),
      portal_enabled: flag(),
      intake_date: text(),
      discharge_date: text(),
      notes: text(),
    }),
  }),
);

mount(
  'client-insurance',
  defineResource({
    name: 'client_insurance',
    table: 'client_insurance',
    module: 'clients',
    alias: 'ci',
    columns: ['p.name AS payer_name', 'p.type AS payer_type', "c.first_name || ' ' || c.last_name AS client_name"],
    joins: 'LEFT JOIN payers p ON p.id = ci.payer_id LEFT JOIN clients c ON c.id = ci.client_id',
    searchColumns: ['ci.member_id', 'p.name'],
    filterColumns: ['client_id', 'payer_id', 'rank', 'status'],
    sortColumns: ['rank', 'effective_from'],
    defaultSort: 'ci.rank ASC',
    describe: (row) => `${row.payer_name} ${row.member_id}`,
    ...schemas({
      client_id: z.coerce.number().int().positive('Select a client'),
      payer_id: z.coerce.number().int().positive('Select a payer'),
      rank: z.enum(['primary', 'secondary', 'tertiary']).optional(),
      member_id: requiredText('Member ID is required'),
      group_number: text(),
      subscriber_name: text(),
      relationship: text(),
      copay_cents: money(),
      deductible_cents: money(),
      effective_from: text(),
      effective_to: text(),
      verified_on: text(),
      status: z.enum(['active', 'inactive', 'termed', 'pending_verification']).optional(),
    }),
  }),
);

mount(
  'authorizations',
  defineResource({
    name: 'authorizations',
    table: 'authorizations',
    module: 'rcm',
    alias: 'a',
    columns: [
      "c.first_name || ' ' || c.last_name AS client_name",
      'c.mrn AS client_mrn',
      'p.name AS payer_name',
      'sc.code AS service_code',
      'a.units_authorized - a.units_used AS units_remaining',
      "CAST(julianday(a.end_date) - julianday('now') AS INTEGER) AS days_remaining",
    ],
    joins: `LEFT JOIN clients c ON c.id = a.client_id
            LEFT JOIN payers p ON p.id = a.payer_id
            LEFT JOIN service_codes sc ON sc.id = a.service_code_id`,
    searchColumns: ['a.auth_number', 'c.first_name', 'c.last_name', 'c.mrn'],
    filterColumns: ['status', 'client_id', 'payer_id'],
    sortColumns: ['end_date', 'start_date', 'units_used', 'status'],
    defaultSort: 'a.end_date ASC',
    dateColumn: 'end_date',
    describe: (row) => String(row.auth_number),
    ...schemas({
      client_id: z.coerce.number().int().positive('Select a client'),
      payer_id: z.coerce.number().int().positive('Select a payer'),
      auth_number: requiredText('Authorization number is required'),
      service_code_id: int(),
      units_authorized: z.coerce.number().int().min(0),
      units_used: int(),
      start_date: requiredText('Start date is required'),
      end_date: requiredText('End date is required'),
      status: z.enum(['active', 'exhausted', 'expired', 'pending', 'denied']).optional(),
      notes: text(),
    }),
  }),
);

mount(
  'episodes',
  defineResource({
    name: 'episodes',
    table: 'episodes',
    module: 'clients',
    alias: 'ep',
    columns: ["c.first_name || ' ' || c.last_name AS client_name", 'p.name AS program_name'],
    joins: 'LEFT JOIN clients c ON c.id = ep.client_id LEFT JOIN programs p ON p.id = ep.program_id',
    searchColumns: ['ep.episode_no', 'c.first_name', 'c.last_name'],
    filterColumns: ['status', 'client_id', 'program_id'],
    sortColumns: ['admission_date', 'discharge_date', 'status'],
    defaultSort: 'ep.admission_date DESC',
    describe: (row) => String(row.episode_no),
    beforeCreate: (input) => ({
      ...input,
      episode_no: input.episode_no ?? nextNumber('episodes', 'episode_no', 'EP-', 6),
    }),
    ...schemas({
      episode_no: text(),
      client_id: z.coerce.number().int().positive('Select a client'),
      program_id: int(),
      admission_date: requiredText('Admission date is required'),
      discharge_date: text(),
      discharge_reason: z
        .enum([
          'goals_met',
          'transferred',
          'moved',
          'declined_services',
          'lost_contact',
          'higher_level_of_care',
          'administrative',
          'deceased',
        ])
        .nullable()
        .optional(),
      level_of_care: text(),
      status: z.enum(['open', 'closed']).optional(),
    }),
  }),
);

mount(
  'diagnoses',
  defineResource({
    name: 'diagnoses',
    table: 'diagnoses',
    module: 'clinical',
    alias: 'd',
    columns: ["c.first_name || ' ' || c.last_name AS client_name"],
    joins: 'LEFT JOIN clients c ON c.id = d.client_id',
    searchColumns: ['d.icd10_code', 'd.description'],
    filterColumns: ['client_id', 'rank', 'status'],
    sortColumns: ['icd10_code', 'onset_date'],
    defaultSort: 'd.rank ASC',
    describe: (row) => `${row.icd10_code} ${row.description}`,
    ...schemas({
      client_id: z.coerce.number().int().positive('Select a client'),
      icd10_code: requiredText('ICD-10 code is required'),
      description: requiredText('Description is required'),
      rank: z.enum(['primary', 'secondary', 'rule_out']).optional(),
      onset_date: text(),
      diagnosed_by: int(),
      status: z.enum(['active', 'resolved', 'ruled_out']).optional(),
    }),
  }),
);

mount(
  'treatment-plans',
  defineResource({
    name: 'treatment_plans',
    table: 'treatment_plans',
    module: 'clinical',
    alias: 'tp',
    columns: [
      "c.first_name || ' ' || c.last_name AS client_name",
      'c.mrn AS client_mrn',
      "a.first_name || ' ' || a.last_name AS author_name",
      '(SELECT COUNT(*) FROM treatment_goals g WHERE g.plan_id = tp.id) AS goal_count',
      "CAST(julianday(tp.review_due_on) - julianday('now') AS INTEGER) AS days_until_review",
    ],
    joins: 'LEFT JOIN clients c ON c.id = tp.client_id LEFT JOIN employees a ON a.id = tp.authored_by',
    searchColumns: ['c.first_name', 'c.last_name', 'tp.summary'],
    filterColumns: ['status', 'client_id'],
    sortColumns: ['review_due_on', 'effective_from', 'status'],
    defaultSort: 'tp.review_due_on ASC',
    dateColumn: 'review_due_on',
    describe: (row) => `plan for ${row.client_name}`,
    ...schemas({
      client_id: z.coerce.number().int().positive('Select a client'),
      episode_id: int(),
      version: int(),
      effective_from: requiredText('Effective date is required'),
      review_due_on: text(),
      authored_by: int(),
      approved_by: int(),
      approved_at: text(),
      client_signed_on: text(),
      summary: text(),
      status: z.enum(['draft', 'active', 'under_review', 'expired', 'superseded']).optional(),
    }),
  }),
);

mount(
  'treatment-goals',
  defineResource({
    name: 'treatment_goals',
    table: 'treatment_goals',
    module: 'clinical',
    alias: 'g',
    searchColumns: ['g.goal', 'g.objective', 'g.domain'],
    filterColumns: ['plan_id', 'status', 'domain'],
    sortColumns: ['sequence', 'target_date', 'progress_pct'],
    defaultSort: 'g.sequence ASC',
    describe: (row) => String(row.goal),
    ...schemas({
      plan_id: z.coerce.number().int().positive('Select a plan'),
      sequence: int(),
      domain: text(),
      goal: requiredText('Goal is required'),
      objective: text(),
      intervention: text(),
      target_date: text(),
      progress_pct: int(),
      status: z.enum(['active', 'met', 'partially_met', 'deferred', 'discontinued']).optional(),
    }),
  }),
);

mount(
  'encounters',
  defineResource({
    name: 'encounters',
    table: 'encounters',
    module: 'clinical',
    alias: 'en',
    columns: [
      "c.first_name || ' ' || c.last_name AS client_name",
      'c.mrn AS client_mrn',
      "e.first_name || ' ' || e.last_name AS clinician_name",
      'sc.code AS service_code',
      'sc.description AS service_description',
      'l.name AS location_name',
    ],
    joins: `LEFT JOIN clients c ON c.id = en.client_id
            LEFT JOIN employees e ON e.id = en.employee_id
            LEFT JOIN service_codes sc ON sc.id = en.service_code_id
            LEFT JOIN locations l ON l.id = en.location_id`,
    searchColumns: ['c.first_name', 'c.last_name', 'c.mrn', 'en.assessment'],
    filterColumns: ['note_status', 'client_id', 'employee_id', 'modality', 'risk_flag', 'location_id'],
    sortColumns: ['encounter_date', 'duration_minutes', 'note_status'],
    defaultSort: 'en.encounter_date DESC',
    dateColumn: 'encounter_date',
    describe: (row) => `encounter ${row.encounter_date} for ${row.client_name}`,
    ...schemas({
      appointment_id: int(),
      client_id: z.coerce.number().int().positive('Select a client'),
      employee_id: z.coerce.number().int().positive('Select a clinician'),
      episode_id: int(),
      service_code_id: int(),
      location_id: int(),
      encounter_date: requiredText('Encounter date is required'),
      start_time: text(),
      end_time: text(),
      duration_minutes: int(),
      units: decimal(),
      modality: text(),
      place_of_service: text(),
      note_template: z
        .enum(['soap', 'dap', 'birp', 'psych_eval', 'tcm', 'group', 'crisis'])
        .optional(),
      subjective: text(),
      objective: text(),
      assessment: text(),
      plan: text(),
      mental_status: text(),
      risk_flag: z.enum(['none', 'low', 'moderate', 'high', 'imminent']).optional(),
      note_status: z
        .enum([
          'draft',
          'pending_signature',
          'signed',
          'cosign_required',
          'cosigned',
          'locked',
          'voided',
        ])
        .optional(),
      signed_by: int(),
      signed_at: text(),
      cosigned_by: int(),
      cosigned_at: text(),
      billable: flag(),
    }),
  }),
);

mount(
  'appointments',
  defineResource({
    name: 'appointments',
    table: 'appointments',
    module: 'scheduling',
    alias: 'a',
    columns: [
      "c.first_name || ' ' || c.last_name AS client_name",
      'c.mrn AS client_mrn',
      'c.phone AS client_phone',
      "e.first_name || ' ' || e.last_name AS clinician_name",
      'l.name AS location_name',
      'sc.code AS service_code',
      'sc.description AS service_description',
    ],
    joins: `LEFT JOIN clients c ON c.id = a.client_id
            LEFT JOIN employees e ON e.id = a.employee_id
            LEFT JOIN locations l ON l.id = a.location_id
            LEFT JOIN service_codes sc ON sc.id = a.service_code_id`,
    searchColumns: ['c.first_name', 'c.last_name', 'c.mrn', 'e.last_name'],
    filterColumns: ['status', 'employee_id', 'client_id', 'location_id', 'modality'],
    sortColumns: ['starts_at', 'status'],
    defaultSort: 'a.starts_at ASC',
    dateColumn: 'starts_at',
    describe: (row) => `appointment ${row.starts_at}`,
    ...schemas({
      client_id: int(),
      employee_id: z.coerce.number().int().positive('Select a provider'),
      location_id: int(),
      service_code_id: int(),
      starts_at: requiredText('Start time is required'),
      ends_at: requiredText('End time is required'),
      modality: z.enum(['in_person', 'telehealth', 'phone', 'community', 'home']).optional(),
      room: text(),
      status: z
        .enum([
          'scheduled',
          'confirmed',
          'checked_in',
          'in_session',
          'completed',
          'no_show',
          'cancelled',
          'rescheduled',
        ])
        .optional(),
      cancel_reason: text(),
      notes: text(),
    }),
  }),
);

mount(
  'referrals',
  defineResource({
    name: 'referrals',
    table: 'referrals',
    module: 'referrals',
    alias: 'r',
    columns: ["a.first_name || ' ' || a.last_name AS assigned_to_name"],
    joins: 'LEFT JOIN employees a ON a.id = r.assigned_to',
    searchColumns: ['r.first_name', 'r.last_name', 'r.source_name', 'r.referral_no', 'r.phone'],
    filterColumns: ['status', 'source_type', 'urgency', 'assigned_to', 'county'],
    sortColumns: ['received_at', 'urgency', 'status'],
    defaultSort: 'r.received_at DESC',
    describe: (row) => `${row.referral_no} ${fullName(row)}`,
    beforeCreate: (input) => ({
      ...input,
      referral_no: input.referral_no ?? nextNumber('referrals', 'referral_no', 'REF-', 6),
      received_at: input.received_at ?? new Date().toISOString(),
    }),
    ...schemas({
      referral_no: text(),
      received_at: text(),
      source_type: z.enum([
        'self',
        'family',
        'primary_care',
        'hospital',
        'school',
        'court',
        'dcbs',
        'employer_eap',
        'crisis_line',
        'community_agency',
        'other',
      ]),
      source_name: text(),
      first_name: requiredText('First name is required'),
      last_name: requiredText('Last name is required'),
      date_of_birth: text(),
      phone: text(),
      county: text(),
      service_requested: text(),
      urgency: z.enum(['routine', 'urgent', 'emergent']).optional(),
      assigned_to: int(),
      status: z
        .enum(['new', 'contacted', 'scheduled', 'admitted', 'declined', 'lost', 'duplicate'])
        .optional(),
      first_contact_at: text(),
      scheduled_at: text(),
      converted_client_id: int(),
      notes: text(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Revenue cycle
// -----------------------------------------------------------------------------

mount(
  'payers',
  defineResource({
    name: 'payers',
    table: 'payers',
    module: 'rcm',
    alias: 'p',
    columns: [
      '(SELECT COUNT(*) FROM client_insurance ci WHERE ci.payer_id = p.id AND ci.status = \'active\') AS covered_clients',
      "(SELECT COALESCE(SUM(c.billed_cents - c.paid_cents), 0) FROM claims c WHERE c.payer_id = p.id AND c.status NOT IN ('paid','written_off')) AS outstanding_cents",
    ],
    searchColumns: ['p.name', 'p.payer_code', 'p.plan_name'],
    filterColumns: ['status', 'type'],
    sortColumns: ['name', 'type', 'avg_days_to_pay'],
    defaultSort: 'p.name ASC',
    describe: (row) => String(row.name),
    ...schemas({
      name: requiredText('Name is required'),
      type: z.enum(['medicaid', 'medicare', 'commercial', 'eap', 'grant', 'self_pay']),
      payer_code: text(),
      plan_name: text(),
      phone: text(),
      portal_url: text(),
      timely_filing_days: int(),
      avg_days_to_pay: int(),
      requires_auth: flag(),
      contract_start: text(),
      contract_end: text(),
      status: z.enum(['active', 'pending', 'terminated']).optional(),
    }),
  }),
);

mount(
  'service-codes',
  defineResource({
    name: 'service_codes',
    table: 'service_codes',
    module: 'rcm',
    alias: 'sc',
    searchColumns: ['sc.code', 'sc.description'],
    filterColumns: ['category', 'service_line', 'active'],
    sortColumns: ['code', 'default_rate_cents', 'category'],
    defaultSort: 'sc.code ASC',
    describe: (row) => `${row.code} ${row.description}`,
    ...schemas({
      code: requiredText('Code is required'),
      modifier: text(),
      description: requiredText('Description is required'),
      service_line: requiredText('Service line is required'),
      category: z.enum([
        'evaluation',
        'psychotherapy',
        'medication_management',
        'case_management',
        'group',
        'crisis',
        'peer_support',
        'testing',
        'screening',
        'travel',
        'non_billable',
      ]),
      unit_minutes: int(),
      default_rate_cents: money(),
      requires_auth: flag(),
      min_license_level: text(),
      telehealth_eligible: flag(),
      active: flag(),
    }),
  }),
);

mount(
  'claims',
  defineResource({
    name: 'claims',
    table: 'claims',
    module: 'rcm',
    alias: 'cl',
    columns: [
      "c.first_name || ' ' || c.last_name AS client_name",
      'c.mrn AS client_mrn',
      'p.name AS payer_name',
      'p.type AS payer_type',
      'cl.billed_cents - cl.paid_cents - cl.adjustment_cents AS balance_cents',
      "CAST(julianday('now') - julianday(COALESCE(cl.submitted_on, cl.service_to)) AS INTEGER) AS age_days",
    ],
    joins: 'LEFT JOIN clients c ON c.id = cl.client_id LEFT JOIN payers p ON p.id = cl.payer_id',
    searchColumns: ['cl.claim_no', 'c.first_name', 'c.last_name', 'c.mrn', 'cl.denial_reason'],
    filterColumns: ['status', 'payer_id', 'client_id'],
    sortColumns: ['submitted_on', 'billed_cents', 'paid_cents', 'status', 'service_from'],
    defaultSort: 'cl.service_from DESC',
    dateColumn: 'service_from',
    describe: (row) => String(row.claim_no),
    beforeCreate: (input) => ({
      ...input,
      claim_no: input.claim_no ?? nextNumber('claims', 'claim_no', `CLM-${new Date().getFullYear()}-`),
    }),
    ...schemas({
      claim_no: text(),
      client_id: z.coerce.number().int().positive('Select a client'),
      payer_id: z.coerce.number().int().positive('Select a payer'),
      service_from: requiredText('Service start is required'),
      service_to: requiredText('Service end is required'),
      billed_cents: money(),
      allowed_cents: money(),
      paid_cents: money(),
      adjustment_cents: money(),
      patient_resp_cents: money(),
      status: z
        .enum([
          'draft',
          'ready',
          'submitted',
          'accepted',
          'rejected',
          'paid',
          'partially_paid',
          'denied',
          'appealed',
          'written_off',
        ])
        .optional(),
      submitted_on: text(),
      paid_on: text(),
      denial_code: text(),
      denial_reason: text(),
      clearinghouse_ref: text(),
      era_ref: text(),
      notes: text(),
    }),
  }),
);

mount(
  'payments',
  defineResource({
    name: 'payments',
    table: 'payments',
    module: 'rcm',
    alias: 'pm',
    columns: [
      'cl.claim_no AS claim_no',
      "c.first_name || ' ' || c.last_name AS client_name",
      'p.name AS payer_name',
    ],
    joins: `LEFT JOIN claims cl ON cl.id = pm.claim_id
            LEFT JOIN clients c ON c.id = pm.client_id
            LEFT JOIN payers p ON p.id = pm.payer_id`,
    searchColumns: ['pm.reference', 'cl.claim_no', 'c.last_name'],
    filterColumns: ['type', 'method', 'payer_id', 'client_id'],
    sortColumns: ['received_on', 'amount_cents'],
    defaultSort: 'pm.received_on DESC',
    dateColumn: 'received_on',
    describe: (row) => `payment ${row.reference ?? row.id}`,
    ...schemas({
      claim_id: int(),
      client_id: int(),
      payer_id: int(),
      type: z.enum(['insurance', 'patient', 'adjustment', 'refund', 'grant']).optional(),
      amount_cents: z.coerce.number().int(),
      method: z.enum(['eft', 'check', 'card', 'cash', 'era', 'writeoff']).nullable().optional(),
      received_on: requiredText('Received date is required'),
      reference: text(),
      notes: text(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Finance and procurement
// -----------------------------------------------------------------------------

mount(
  'gl-accounts',
  defineResource({
    name: 'gl_accounts',
    table: 'gl_accounts',
    module: 'finance',
    alias: 'g',
    searchColumns: ['g.code', 'g.name'],
    filterColumns: ['type', 'active'],
    sortColumns: ['code', 'name', 'type'],
    defaultSort: 'g.code ASC',
    describe: (row) => `${row.code} ${row.name}`,
    ...schemas({
      code: requiredText('Code is required'),
      name: requiredText('Name is required'),
      type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
      parent_id: int(),
      active: flag(),
    }),
  }),
);

mount(
  'budgets',
  defineResource({
    name: 'budgets',
    table: 'budgets',
    module: 'finance',
    alias: 'b',
    columns: [
      'p.name AS program_name',
      'l.name AS location_name',
      'a.code AS account_code',
      'a.name AS account_name',
      'b.actual_cents - b.budget_cents AS variance_cents',
    ],
    joins: `LEFT JOIN programs p ON p.id = b.program_id
            LEFT JOIN locations l ON l.id = b.location_id
            LEFT JOIN gl_accounts a ON a.id = b.account_id`,
    searchColumns: ['p.name', 'a.name'],
    filterColumns: ['fiscal_year', 'period_month', 'program_id', 'location_id', 'account_id'],
    sortColumns: ['fiscal_year', 'period_month', 'budget_cents'],
    defaultSort: 'b.period_month ASC',
    describe: (row) => `${row.fiscal_year}-${row.period_month} ${row.account_name}`,
    ...schemas({
      fiscal_year: z.coerce.number().int(),
      period_month: z.coerce.number().int().min(1).max(12),
      program_id: int(),
      location_id: int(),
      account_id: int(),
      budget_cents: money(),
      actual_cents: money(),
    }),
  }),
);

mount(
  'vendors',
  defineResource({
    name: 'vendors',
    table: 'vendors',
    module: 'vendors',
    alias: 'v',
    columns: [
      '(SELECT COUNT(*) FROM purchase_orders po WHERE po.vendor_id = v.id) AS po_count',
      "(SELECT COALESCE(SUM(i.amount_cents - i.paid_cents), 0) FROM ap_invoices i WHERE i.vendor_id = v.id AND i.status != 'paid') AS payable_cents",
    ],
    searchColumns: ['v.name', 'v.contact_name', 'v.email'],
    filterColumns: ['status', 'category'],
    sortColumns: ['name', 'category', 'rating', 'status'],
    defaultSort: 'v.name ASC',
    describe: (row) => String(row.name),
    ...schemas({
      name: requiredText('Name is required'),
      category: z
        .enum([
          'clinical_supplies',
          'office',
          'it',
          'facilities',
          'utilities',
          'energy',
          'professional_services',
          'staffing',
          'insurance',
          'marketing',
          'other',
        ])
        .nullable()
        .optional(),
      contact_name: text(),
      email: text(),
      phone: text(),
      address: text(),
      tax_id: text(),
      payment_terms: text(),
      w9_on_file: flag(),
      insurance_expires_on: text(),
      rating: int(),
      status: z.enum(['active', 'pending_review', 'suspended', 'inactive']).optional(),
    }),
  }),
);

mount(
  'purchase-orders',
  defineResource({
    name: 'purchase_orders',
    table: 'purchase_orders',
    module: 'procurement',
    alias: 'po',
    columns: [
      'v.name AS vendor_name',
      'l.name AS location_name',
      "r.first_name || ' ' || r.last_name AS requested_by_name",
      '(SELECT COUNT(*) FROM purchase_order_lines pl WHERE pl.po_id = po.id) AS line_count',
    ],
    joins: `LEFT JOIN vendors v ON v.id = po.vendor_id
            LEFT JOIN locations l ON l.id = po.location_id
            LEFT JOIN employees r ON r.id = po.requested_by`,
    searchColumns: ['po.po_no', 'v.name', 'po.notes'],
    filterColumns: ['status', 'vendor_id', 'location_id'],
    sortColumns: ['order_date', 'total_cents', 'status'],
    defaultSort: 'po.order_date DESC',
    dateColumn: 'order_date',
    describe: (row) => String(row.po_no),
    beforeCreate: (input) => ({
      ...input,
      po_no: input.po_no ?? nextNumber('purchase_orders', 'po_no', `PO-${new Date().getFullYear()}-`, 5),
    }),
    ...schemas({
      po_no: text(),
      vendor_id: z.coerce.number().int().positive('Select a vendor'),
      location_id: int(),
      program_id: int(),
      requested_by: int(),
      approved_by: int(),
      approved_at: text(),
      order_date: requiredText('Order date is required'),
      expected_on: text(),
      received_on: text(),
      subtotal_cents: money(),
      tax_cents: money(),
      total_cents: money(),
      status: z
        .enum([
          'draft',
          'pending_approval',
          'approved',
          'ordered',
          'partially_received',
          'received',
          'cancelled',
          'closed',
        ])
        .optional(),
      notes: text(),
    }),
  }),
);

mount(
  'ap-invoices',
  defineResource({
    name: 'ap_invoices',
    table: 'ap_invoices',
    module: 'finance',
    alias: 'i',
    columns: [
      'v.name AS vendor_name',
      'i.amount_cents - i.paid_cents AS balance_cents',
      "CAST(julianday('now') - julianday(i.due_date) AS INTEGER) AS days_overdue",
    ],
    joins: 'LEFT JOIN vendors v ON v.id = i.vendor_id',
    searchColumns: ['i.invoice_no', 'v.name'],
    filterColumns: ['status', 'vendor_id'],
    sortColumns: ['due_date', 'issue_date', 'amount_cents', 'status'],
    defaultSort: 'i.due_date ASC',
    dateColumn: 'due_date',
    describe: (row) => `${row.vendor_name} ${row.invoice_no}`,
    ...schemas({
      invoice_no: requiredText('Invoice number is required'),
      vendor_id: z.coerce.number().int().positive('Select a vendor'),
      po_id: int(),
      issue_date: requiredText('Issue date is required'),
      due_date: requiredText('Due date is required'),
      amount_cents: z.coerce.number().int(),
      paid_cents: money(),
      status: z
        .enum(['pending', 'approved', 'scheduled', 'paid', 'partially_paid', 'disputed', 'void'])
        .optional(),
      paid_on: text(),
      account_id: int(),
      notes: text(),
    }),
  }),
);

mount(
  'expenses',
  defineResource({
    name: 'expenses',
    table: 'expenses',
    module: 'finance',
    alias: 'x',
    columns: ["e.first_name || ' ' || e.last_name AS employee_name"],
    joins: 'LEFT JOIN employees e ON e.id = x.employee_id',
    searchColumns: ['x.description', 'e.first_name', 'e.last_name'],
    filterColumns: ['status', 'category', 'employee_id'],
    sortColumns: ['incurred_on', 'amount_cents', 'status'],
    defaultSort: 'x.incurred_on DESC',
    dateColumn: 'incurred_on',
    describe: (row) => `${row.category} expense`,
    ...schemas({
      employee_id: z.coerce.number().int().positive('Select an employee'),
      incurred_on: requiredText('Date is required'),
      category: z.enum(['mileage', 'meals', 'lodging', 'training', 'supplies', 'licensure', 'other']),
      description: text(),
      amount_cents: z.coerce.number().int(),
      miles: decimal(),
      receipt_ref: text(),
      status: z.enum(['draft', 'submitted', 'approved', 'rejected', 'reimbursed']).optional(),
      approved_by: int(),
      reimbursed_on: text(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Assets, energy and inventory
// -----------------------------------------------------------------------------

mount(
  'assets',
  defineResource({
    name: 'assets',
    table: 'assets',
    module: 'assets',
    alias: 'a',
    columns: [
      'l.name AS location_name',
      "e.first_name || ' ' || e.last_name AS assigned_to_name",
      'v.name AS vendor_name',
      "CAST(julianday(a.next_service_on) - julianday('now') AS INTEGER) AS days_until_service",
    ],
    joins: `LEFT JOIN locations l ON l.id = a.location_id
            LEFT JOIN employees e ON e.id = a.assigned_to
            LEFT JOIN vendors v ON v.id = a.vendor_id`,
    searchColumns: ['a.name', 'a.asset_tag', 'a.serial_number', 'a.model'],
    filterColumns: ['status', 'category', 'location_id', 'assigned_to'],
    sortColumns: ['name', 'asset_tag', 'next_service_on', 'cost_cents', 'status'],
    defaultSort: 'a.asset_tag ASC',
    dateColumn: 'next_service_on',
    describe: (row) => `${row.asset_tag} ${row.name}`,
    beforeCreate: (input) => ({
      ...input,
      asset_tag: input.asset_tag ?? nextNumber('assets', 'asset_tag', 'AST-', 5),
    }),
    ...schemas({
      asset_tag: text(),
      name: requiredText('Name is required'),
      category: z.enum([
        'it_hardware',
        'clinical_equipment',
        'furniture',
        'vehicle',
        'facility',
        'hvac',
        'solar_pv',
        'battery_storage',
        'generator',
        'ev_charger',
        'network',
        'other',
      ]),
      location_id: int(),
      assigned_to: int(),
      vendor_id: int(),
      manufacturer: text(),
      model: text(),
      serial_number: text(),
      purchase_on: text(),
      cost_cents: money(),
      useful_life_months: int(),
      warranty_expires_on: text(),
      service_interval_days: int(),
      last_service_on: text(),
      next_service_on: text(),
      capacity_kw: decimal(),
      status: z
        .enum(['in_service', 'in_repair', 'standby', 'retired', 'lost', 'disposed'])
        .optional(),
      notes: text(),
    }),
  }),
);

mount(
  'asset-service-logs',
  defineResource({
    name: 'asset_service_logs',
    table: 'asset_service_logs',
    module: 'assets',
    alias: 's',
    columns: ['a.name AS asset_name', 'a.asset_tag AS asset_tag', 'v.name AS vendor_name'],
    joins: 'LEFT JOIN assets a ON a.id = s.asset_id LEFT JOIN vendors v ON v.id = s.vendor_id',
    searchColumns: ['s.findings', 'a.name', 'a.asset_tag'],
    filterColumns: ['asset_id', 'type', 'vendor_id'],
    sortColumns: ['service_on', 'cost_cents'],
    defaultSort: 's.service_on DESC',
    dateColumn: 'service_on',
    describe: (row) => `${row.type} on ${row.asset_tag}`,
    ...schemas({
      asset_id: z.coerce.number().int().positive('Select an asset'),
      service_on: requiredText('Service date is required'),
      type: z.enum(['preventive', 'corrective', 'inspection', 'calibration', 'upgrade']),
      performed_by: text(),
      vendor_id: int(),
      cost_cents: money(),
      downtime_hours: decimal(),
      findings: text(),
      next_due_on: text(),
    }),
  }),
);

mount(
  'energy-meters',
  defineResource({
    name: 'energy_meters',
    table: 'energy_meters',
    module: 'energy',
    alias: 'm',
    columns: [
      'l.name AS location_name',
      'a.name AS asset_name',
      '(SELECT COUNT(*) FROM energy_readings r WHERE r.meter_id = m.id) AS reading_count',
    ],
    joins: 'LEFT JOIN locations l ON l.id = m.location_id LEFT JOIN assets a ON a.id = m.asset_id',
    searchColumns: ['m.meter_no', 'm.utility', 'l.name'],
    filterColumns: ['type', 'direction', 'location_id', 'status'],
    sortColumns: ['meter_no', 'type'],
    defaultSort: 'm.meter_no ASC',
    describe: (row) => String(row.meter_no),
    ...schemas({
      meter_no: requiredText('Meter number is required'),
      location_id: z.coerce.number().int().positive('Select a location'),
      asset_id: int(),
      type: z.enum(['electric', 'gas', 'water', 'solar_pv', 'battery', 'ev_charger']),
      direction: z.enum(['consumption', 'generation']).optional(),
      unit: text(),
      utility: text(),
      account_ref: text(),
      status: z.enum(['active', 'inactive']).optional(),
    }),
  }),
);

mount(
  'energy-readings',
  defineResource({
    name: 'energy_readings',
    table: 'energy_readings',
    module: 'energy',
    alias: 'r',
    columns: [
      'm.meter_no AS meter_no',
      'm.type AS meter_type',
      'm.unit AS unit',
      'm.direction AS direction',
      'l.name AS location_name',
    ],
    joins: 'LEFT JOIN energy_meters m ON m.id = r.meter_id LEFT JOIN locations l ON l.id = m.location_id',
    searchColumns: ['m.meter_no', 'l.name'],
    filterColumns: ['meter_id', 'source'],
    sortColumns: ['period_start', 'quantity', 'cost_cents'],
    defaultSort: 'r.period_start DESC',
    dateColumn: 'period_start',
    describe: (row) => `reading ${row.period_start}`,
    ...schemas({
      meter_id: z.coerce.number().int().positive('Select a meter'),
      period_start: requiredText('Period start is required'),
      period_end: requiredText('Period end is required'),
      quantity: z.coerce.number(),
      cost_cents: money(),
      demand_kw: decimal(),
      co2e_kg: decimal(),
      source: z.enum(['utility_bill', 'meter_read', 'inverter', 'estimate']).optional(),
    }),
  }),
);

mount(
  'inventory',
  defineResource({
    name: 'inventory_items',
    table: 'inventory_items',
    module: 'inventory',
    alias: 'i',
    columns: [
      'l.name AS location_name',
      'v.name AS vendor_name',
      'CASE WHEN i.on_hand <= i.reorder_point THEN 1 ELSE 0 END AS needs_reorder',
    ],
    joins: 'LEFT JOIN locations l ON l.id = i.location_id LEFT JOIN vendors v ON v.id = i.vendor_id',
    searchColumns: ['i.name', 'i.sku', 'i.category'],
    filterColumns: ['status', 'category', 'location_id'],
    sortColumns: ['name', 'sku', 'on_hand'],
    defaultSort: 'i.name ASC',
    describe: (row) => `${row.sku} ${row.name}`,
    ...schemas({
      sku: requiredText('SKU is required'),
      name: requiredText('Name is required'),
      category: text(),
      unit: text(),
      location_id: int(),
      on_hand: decimal(),
      reorder_point: decimal(),
      reorder_qty: decimal(),
      unit_cost_cents: money(),
      vendor_id: int(),
      is_controlled: flag(),
      status: z.enum(['active', 'discontinued']).optional(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Compliance and quality
// -----------------------------------------------------------------------------

mount(
  'incidents',
  defineResource({
    name: 'incidents',
    table: 'incidents',
    module: 'compliance',
    alias: 'i',
    columns: [
      'l.name AS location_name',
      "c.first_name || ' ' || c.last_name AS client_name",
      "r.first_name || ' ' || r.last_name AS reported_by_name",
      "CAST(julianday('now') - julianday(i.occurred_at) AS INTEGER) AS days_open",
    ],
    joins: `LEFT JOIN locations l ON l.id = i.location_id
            LEFT JOIN clients c ON c.id = i.client_id
            LEFT JOIN employees r ON r.id = i.reported_by`,
    searchColumns: ['i.incident_no', 'i.description', 'i.type'],
    filterColumns: ['status', 'type', 'severity', 'location_id'],
    sortColumns: ['occurred_at', 'severity', 'status'],
    defaultSort: 'i.occurred_at DESC',
    dateColumn: 'occurred_at',
    describe: (row) => String(row.incident_no),
    beforeCreate: (input) => ({
      ...input,
      incident_no: input.incident_no ?? nextNumber('incidents', 'incident_no', `INC-${new Date().getFullYear()}-`, 5),
    }),
    ...schemas({
      incident_no: text(),
      occurred_at: requiredText('Occurrence time is required'),
      discovered_at: text(),
      location_id: int(),
      client_id: int(),
      employee_id: int(),
      reported_by: int(),
      type: z.enum([
        'medication_error',
        'client_injury',
        'staff_injury',
        'hipaa_breach',
        'privacy',
        'behavioral',
        'elopement',
        'suicide_attempt',
        'death',
        'grievance',
        'property_damage',
        'vehicle',
        'safety_hazard',
        'other',
      ]),
      severity: z.enum(['low', 'moderate', 'high', 'sentinel']).optional(),
      description: requiredText('Description is required'),
      immediate_action: text(),
      root_cause: text(),
      corrective_action: text(),
      reportable_to: text(),
      reported_on: text(),
      status: z.enum(['open', 'investigating', 'corrective_action', 'closed']).optional(),
      closed_by: int(),
      closed_at: text(),
    }),
  }),
);

mount(
  'audits',
  defineResource({
    name: 'audits',
    table: 'audits',
    module: 'compliance',
    alias: 'a',
    columns: [
      'l.name AS location_name',
      "e.first_name || ' ' || e.last_name AS lead_name",
      "(SELECT COUNT(*) FROM audit_findings f WHERE f.audit_id = a.id AND f.status != 'resolved') AS open_findings",
    ],
    joins: 'LEFT JOIN locations l ON l.id = a.location_id LEFT JOIN employees e ON e.id = a.lead_id',
    searchColumns: ['a.audit_no', 'a.scope', 'a.auditor'],
    filterColumns: ['status', 'type', 'location_id'],
    sortColumns: ['due_on', 'score_pct', 'status'],
    defaultSort: 'a.due_on ASC',
    dateColumn: 'due_on',
    describe: (row) => String(row.audit_no),
    beforeCreate: (input) => ({
      ...input,
      audit_no: input.audit_no ?? nextNumber('audits', 'audit_no', `AUD-${new Date().getFullYear()}-`, 4),
    }),
    ...schemas({
      audit_no: text(),
      type: z.enum(['carf', 'chart_audit', 'medicaid', 'hipaa', 'financial', 'internal', 'payer']),
      scope: requiredText('Scope is required'),
      period_start: text(),
      period_end: text(),
      auditor: text(),
      lead_id: int(),
      location_id: int(),
      sample_size: int(),
      score_pct: decimal(),
      findings_count: int(),
      due_on: text(),
      status: z
        .enum(['planned', 'in_progress', 'findings_issued', 'remediation', 'closed'])
        .optional(),
      summary: text(),
    }),
  }),
);

mount(
  'audit-findings',
  defineResource({
    name: 'audit_findings',
    table: 'audit_findings',
    module: 'compliance',
    alias: 'f',
    columns: ['a.audit_no AS audit_no', "e.first_name || ' ' || e.last_name AS owner_name"],
    joins: 'LEFT JOIN audits a ON a.id = f.audit_id LEFT JOIN employees e ON e.id = f.owner_id',
    searchColumns: ['f.finding', 'f.standard', 'f.reference'],
    filterColumns: ['audit_id', 'severity', 'status', 'owner_id'],
    sortColumns: ['due_on', 'severity', 'status'],
    defaultSort: 'f.due_on ASC',
    describe: (row) => String(row.reference ?? row.id),
    ...schemas({
      audit_id: z.coerce.number().int().positive('Select an audit'),
      reference: text(),
      severity: z.enum(['observation', 'minor', 'major', 'critical']).optional(),
      finding: requiredText('Finding is required'),
      standard: text(),
      owner_id: int(),
      due_on: text(),
      remediation: text(),
      status: z.enum(['open', 'in_progress', 'resolved', 'accepted_risk']).optional(),
    }),
  }),
);

mount(
  'policies',
  defineResource({
    name: 'policies',
    table: 'policies',
    module: 'compliance',
    alias: 'p',
    columns: ["e.first_name || ' ' || e.last_name AS owner_name"],
    joins: 'LEFT JOIN employees e ON e.id = p.owner_id',
    searchColumns: ['p.code', 'p.title', 'p.summary'],
    filterColumns: ['status', 'category'],
    sortColumns: ['review_due_on', 'code', 'title'],
    defaultSort: 'p.code ASC',
    dateColumn: 'review_due_on',
    describe: (row) => `${row.code} ${row.title}`,
    ...schemas({
      code: requiredText('Code is required'),
      title: requiredText('Title is required'),
      category: z
        .enum(['clinical', 'hr', 'privacy', 'safety', 'finance', 'it', 'governance', 'energy'])
        .nullable()
        .optional(),
      version: text(),
      owner_id: int(),
      effective_on: text(),
      review_due_on: text(),
      status: z.enum(['draft', 'active', 'under_review', 'retired']).optional(),
      summary: text(),
    }),
  }),
);

// -----------------------------------------------------------------------------
// Cross-cutting
// -----------------------------------------------------------------------------

mount(
  'tasks',
  defineResource({
    name: 'tasks',
    table: 'tasks',
    module: 'tasks',
    alias: 't',
    columns: ["e.first_name || ' ' || e.last_name AS assignee_name"],
    joins: 'LEFT JOIN employees e ON e.id = t.assignee_id',
    searchColumns: ['t.title', 't.description'],
    filterColumns: ['status', 'priority', 'assignee_id', 'entity_type'],
    sortColumns: ['due_on', 'priority', 'status', 'created_at'],
    defaultSort: 't.due_on ASC',
    dateColumn: 'due_on',
    describe: (row) => String(row.title),
    beforeCreate: (input, req) => ({ ...input, created_by: req.auth?.userId ?? null }),
    ...schemas({
      title: requiredText('Title is required'),
      description: text(),
      entity_type: text(),
      entity_id: int(),
      assignee_id: int(),
      due_on: text(),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      status: z.enum(['open', 'in_progress', 'blocked', 'done', 'cancelled']).optional(),
      completed_at: text(),
    }),
  }),
);

mount(
  'documents',
  defineResource({
    name: 'documents',
    table: 'documents',
    module: 'documents',
    alias: 'd',
    searchColumns: ['d.name', 'd.category'],
    filterColumns: ['entity_type', 'entity_id', 'category', 'confidential'],
    sortColumns: ['uploaded_at', 'name', 'expires_on'],
    defaultSort: 'd.uploaded_at DESC',
    describe: (row) => String(row.name),
    beforeCreate: (input, req) => ({ ...input, uploaded_by: req.auth?.userId ?? null }),
    ...schemas({
      entity_type: requiredText('Entity type is required'),
      entity_id: int(),
      name: requiredText('Name is required'),
      category: z
        .enum([
          'consent',
          'roi',
          'insurance_card',
          'assessment',
          'plan',
          'correspondence',
          'invoice',
          'contract',
          'credential',
          'policy',
          'incident',
          'other',
        ])
        .nullable()
        .optional(),
      mime_type: text(),
      size_bytes: int(),
      storage_key: text(),
      confidential: flag(),
      expires_on: text(),
    }),
  }),
);

mount(
  'announcements',
  defineResource({
    name: 'announcements',
    table: 'announcements',
    module: 'admin',
    alias: 'a',
    searchColumns: ['a.title', 'a.body'],
    filterColumns: ['severity', 'audience'],
    sortColumns: ['published_at', 'severity'],
    defaultSort: 'a.published_at DESC',
    describe: (row) => String(row.title),
    beforeCreate: (input, req) => ({
      ...input,
      created_by: req.auth?.userId ?? null,
      published_at: input.published_at ?? new Date().toISOString(),
    }),
    ...schemas({
      title: requiredText('Title is required'),
      body: requiredText('Body is required'),
      severity: z.enum(['info', 'success', 'warning', 'critical']).optional(),
      audience: text(),
      published_at: text(),
      expires_at: text(),
    }),
  }),
);
