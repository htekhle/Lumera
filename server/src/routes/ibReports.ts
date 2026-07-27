/**
 * IB Manager Service Report Log.
 *
 * Every service delivered by an integrated-behavioural pod is logged here and
 * moves through a review workflow before it can be billed:
 *
 *   draft ──submit──> submitted ──review──> under_review ──approve──> approved
 *     ^                                          │
 *     └──────────────── return ──────────────────┘
 *
 * `approved` and `void` are terminal. Reports are never hard-deleted: voiding
 * preserves the log's continuity, which is what makes it usable as evidence in
 * a Medicaid or CARF audit.
 */
import { Router } from 'express';
import { z } from 'zod';
import { db, nextNumber, transact } from '../db/index.js';
import { recordAudit } from '../lib/audit.js';
import { requirePermission } from '../lib/auth.js';
import { ApiError, handler, paginate, parse, toCsv } from '../lib/http.js';
import { can } from '../lib/rbac.js';
import {
  computeUnits as unitsFor,
  isLegal,
  isLocked,
  LEGAL_FROM,
  TRANSITIONS,
  type ReportStatus,
} from '../lib/ibWorkflow.js';

export const ibReportsRouter = Router();

const SELECT = `
  SELECT r.*,
         mgr.first_name || ' ' || mgr.last_name AS ib_manager_name,
         perf.first_name || ' ' || perf.last_name AS performed_by_name,
         c.first_name || ' ' || c.last_name AS client_name,
         c.mrn AS client_mrn,
         c.risk_level AS client_risk_level,
         t.name AS care_team_name,
         l.name AS location_name,
         p.name AS program_name,
         sc.code AS service_code,
         sc.description AS service_code_description,
         cl.claim_no AS claim_no
    FROM ib_service_reports r
    LEFT JOIN employees mgr ON mgr.id = r.ib_manager_id
    LEFT JOIN employees perf ON perf.id = r.performed_by_id
    LEFT JOIN clients c ON c.id = r.client_id
    LEFT JOIN care_teams t ON t.id = r.care_team_id
    LEFT JOIN locations l ON l.id = r.location_id
    LEFT JOIN programs p ON p.id = r.program_id
    LEFT JOIN service_codes sc ON sc.id = r.service_code_id
    LEFT JOIN claims cl ON cl.id = r.claim_id
`;

const baseFields = {
  log_date: z.string().min(10, 'Date of service is required'),
  ib_manager_id: z.coerce.number().int().positive('Select the responsible IB Manager'),
  performed_by_id: z.coerce.number().int().positive().nullable().optional(),
  care_team_id: z.coerce.number().int().positive().nullable().optional(),
  location_id: z.coerce.number().int().positive().nullable().optional(),
  program_id: z.coerce.number().int().positive().nullable().optional(),
  client_id: z.coerce.number().int().positive().nullable().optional(),
  episode_id: z.coerce.number().int().positive().nullable().optional(),
  service_category: z.enum([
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
  ]),
  service_code_id: z.coerce.number().int().positive().nullable().optional(),
  activity_summary: z.string().min(3, 'Describe the service delivered'),
  modality: z.enum(['in_person', 'telehealth', 'phone', 'community', 'home', 'written']),
  place_of_service: z.string().nullable().optional(),
  start_time: z.string().nullable().optional(),
  end_time: z.string().nullable().optional(),
  duration_minutes: z.coerce.number().int().min(0).max(1440),
  travel_minutes: z.coerce.number().int().min(0).max(1440).optional(),
  travel_miles: z.coerce.number().min(0).max(2000).optional(),
  participants: z.string().nullable().optional(),
  collateral_contacts: z.string().nullable().optional(),
  presenting_situation: z.string().nullable().optional(),
  interventions: z.string().nullable().optional(),
  client_response: z.string().nullable().optional(),
  next_steps: z.string().nullable().optional(),
  goal_ids: z.array(z.coerce.number().int()).optional(),
  outcome_rating: z.coerce.number().int().min(1).max(5).nullable().optional(),
  risk_flag: z.enum(['none', 'low', 'moderate', 'high', 'imminent']).optional(),
  follow_up_required: z.coerce.boolean().optional(),
  follow_up_due_on: z.string().nullable().optional(),
  billable: z.coerce.boolean().optional(),
  authorization_id: z.coerce.number().int().positive().nullable().optional(),
  signature_name: z.string().nullable().optional(),
};

const createSchema = z.object(baseFields);
const updateSchema = z.object(baseFields).partial();

/** Looks up the code's unit length, then floors the duration against it. */
function computeUnits(durationMinutes: number, serviceCodeId: number | null | undefined): number {
  if (!serviceCodeId) return 0;
  const code = db
    .prepare('SELECT unit_minutes FROM service_codes WHERE id = ?')
    .get(serviceCodeId) as { unit_minutes: number } | undefined;
  return unitsFor(durationMinutes, code?.unit_minutes ?? 15);
}

/** Expected reimbursement: the client's primary payer rate, else the list rate. */
function computeChargeCents(
  units: number,
  serviceCodeId: number | null | undefined,
  clientId: number | null | undefined,
): number {
  if (!serviceCodeId || units <= 0) return 0;

  const contracted = clientId
    ? (db
        .prepare(
          `SELECT pr.rate_cents
             FROM client_insurance ci
             JOIN payer_rates pr ON pr.payer_id = ci.payer_id
            WHERE ci.client_id = ? AND ci.rank = 'primary' AND ci.status = 'active'
              AND pr.service_code_id = ?
            ORDER BY pr.effective_from DESC LIMIT 1`,
        )
        .get(clientId, serviceCodeId) as { rate_cents: number } | undefined)
    : undefined;

  if (contracted) return contracted.rate_cents * units;

  const listed = db
    .prepare('SELECT default_rate_cents FROM service_codes WHERE id = ?')
    .get(serviceCodeId) as { default_rate_cents: number } | undefined;
  return (listed?.default_rate_cents ?? 0) * units;
}

/** Normalises validated input into database columns. */
function toColumns(input: Record<string, unknown>, existing?: Record<string, unknown>) {
  const payload: Record<string, unknown> = { ...input };

  if ('goal_ids' in payload) payload.goal_ids = JSON.stringify(payload.goal_ids ?? []);
  for (const flag of ['follow_up_required', 'billable']) {
    if (flag in payload) payload[flag] = payload[flag] ? 1 : 0;
  }

  const duration = (payload.duration_minutes ?? existing?.duration_minutes ?? 0) as number;
  const serviceCodeId = (payload.service_code_id ?? existing?.service_code_id ?? null) as
    | number
    | null;
  const clientId = (payload.client_id ?? existing?.client_id ?? null) as number | null;
  const billable = (payload.billable ?? existing?.billable ?? 1) as number;

  const units = computeUnits(duration, serviceCodeId);
  payload.units = units;
  payload.charge_cents = billable ? computeChargeCents(units, serviceCodeId, clientId) : 0;
  if (!billable) payload.billing_status = 'non_billable';

  return payload;
}

function logEvent(
  reportId: number,
  event: string,
  fromStatus: string | null,
  toStatus: string | null,
  actor: { userId: number; displayName: string } | undefined,
  notes?: string | null,
) {
  db.prepare(
    `INSERT INTO ib_service_report_events
       (report_id, event, from_status, to_status, actor_user_id, actor_name, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    reportId,
    event,
    fromStatus,
    toStatus,
    actor?.userId ?? null,
    actor?.displayName ?? null,
    notes ?? null,
  );
}

// -----------------------------------------------------------------------------
// Query helpers
// -----------------------------------------------------------------------------

const FILTERS = [
  'status',
  'billing_status',
  'service_category',
  'modality',
  'risk_flag',
  'ib_manager_id',
  'performed_by_id',
  'care_team_id',
  'location_id',
  'program_id',
  'client_id',
] as const;

const SORTS: Record<string, string> = {
  log_date: 'r.log_date',
  report_no: 'r.report_no',
  duration_minutes: 'r.duration_minutes',
  charge_cents: 'r.charge_cents',
  status: 'r.status',
  created_at: 'r.created_at',
  client_name: 'client_name',
};

function buildQuery(query: Record<string, unknown>) {
  const clauses: string[] = [];
  const params: unknown[] = [];

  for (const filter of FILTERS) {
    const raw = query[filter];
    if (raw === undefined || raw === '' || raw === 'all') continue;
    const values = String(raw).split(',').filter(Boolean);
    clauses.push(`r.${filter} IN (${values.map(() => '?').join(', ')})`);
    params.push(...values);
  }

  if (typeof query.from === 'string' && query.from) {
    clauses.push('r.log_date >= ?');
    params.push(query.from);
  }
  if (typeof query.to === 'string' && query.to) {
    clauses.push('r.log_date <= ?');
    params.push(query.to);
  }
  if (query.follow_up === 'true') clauses.push('r.follow_up_required = 1');
  if (query.needs_action === 'true') clauses.push("r.status IN ('submitted','under_review','returned')");

  const search = typeof query.q === 'string' ? query.q.trim() : '';
  if (search) {
    const like = `%${search}%`;
    clauses.push(`(
      r.report_no LIKE ? OR r.activity_summary LIKE ? OR r.interventions LIKE ?
      OR c.first_name LIKE ? OR c.last_name LIKE ? OR c.mrn LIKE ?
      OR mgr.first_name LIKE ? OR mgr.last_name LIKE ?
    )`);
    params.push(like, like, like, like, like, like, like, like);
  }

  const sortKey = String(query.sort ?? 'log_date:desc');
  const [column, direction] = sortKey.split(':');
  const orderColumn = SORTS[column] ?? 'r.log_date';
  const orderDirection = direction?.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  return {
    where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    orderBy: `ORDER BY ${orderColumn} ${orderDirection}, r.id DESC`,
  };
}

const COUNT_FROM = `
  FROM ib_service_reports r
  LEFT JOIN clients c ON c.id = r.client_id
  LEFT JOIN employees mgr ON mgr.id = r.ib_manager_id
`;

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------

ibReportsRouter.get(
  '/',
  requirePermission('ib_reports:read'),
  handler((req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number.parseInt(String(req.query.pageSize ?? '25'), 10) || 25),
    );
    const { where, params, orderBy } = buildQuery(req.query as Record<string, unknown>);

    const rows = db
      .prepare(`${SELECT} ${where} ${orderBy} LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize) as Record<string, unknown>[];
    const { total } = db
      .prepare(`SELECT COUNT(*) AS total ${COUNT_FROM} ${where}`)
      .get(...params) as { total: number };

    res.json(paginate(rows, total, page, pageSize));
  }),
);

/** Headline figures for the log, honouring the caller's active filters. */
ibReportsRouter.get(
  '/summary',
  requirePermission('ib_reports:read'),
  handler((req, res) => {
    const { where, params } = buildQuery(req.query as Record<string, unknown>);

    const totals = db
      .prepare(
        `SELECT COUNT(*) AS reports,
                COALESCE(SUM(r.duration_minutes), 0) AS minutes,
                COALESCE(SUM(r.travel_miles), 0) AS miles,
                COALESCE(SUM(r.units), 0) AS units,
                COALESCE(SUM(r.charge_cents), 0) AS charge_cents,
                COUNT(DISTINCT r.client_id) AS clients_served,
                SUM(CASE WHEN r.status IN ('submitted','under_review') THEN 1 ELSE 0 END) AS awaiting_review,
                SUM(CASE WHEN r.status = 'returned' THEN 1 ELSE 0 END) AS returned,
                SUM(CASE WHEN r.status = 'draft' THEN 1 ELSE 0 END) AS drafts,
                SUM(CASE WHEN r.follow_up_required = 1 THEN 1 ELSE 0 END) AS follow_ups,
                SUM(CASE WHEN r.risk_flag IN ('high','imminent') THEN 1 ELSE 0 END) AS high_risk,
                SUM(CASE WHEN r.billing_status = 'unbilled' AND r.billable = 1 THEN 1 ELSE 0 END) AS unbilled
           ${COUNT_FROM} ${where}`,
      )
      .get(...params) as Record<string, number>;

    const byCategory = db
      .prepare(
        `SELECT r.service_category AS category, COUNT(*) AS reports,
                COALESCE(SUM(r.duration_minutes), 0) AS minutes,
                COALESCE(SUM(r.charge_cents), 0) AS charge_cents
           ${COUNT_FROM} ${where}
          GROUP BY r.service_category ORDER BY reports DESC`,
      )
      .all(...params);

    const byManager = db
      .prepare(
        `SELECT r.ib_manager_id AS id,
                mgr.first_name || ' ' || mgr.last_name AS name,
                COUNT(*) AS reports,
                COALESCE(SUM(r.duration_minutes), 0) AS minutes,
                COALESCE(SUM(r.charge_cents), 0) AS charge_cents,
                SUM(CASE WHEN r.status = 'approved' THEN 1 ELSE 0 END) AS approved
           ${COUNT_FROM} ${where}
          GROUP BY r.ib_manager_id, name ORDER BY reports DESC LIMIT 12`,
      )
      .all(...params);

    const trend = db
      .prepare(
        `SELECT r.log_date AS date, COUNT(*) AS reports,
                COALESCE(SUM(r.duration_minutes), 0) AS minutes
           ${COUNT_FROM} ${where}
          GROUP BY r.log_date ORDER BY r.log_date ASC LIMIT 120`,
      )
      .all(...params);

    res.json({ totals, byCategory, byManager, trend });
  }),
);

ibReportsRouter.get(
  '/export.csv',
  requirePermission('ib_reports:read', 'ib_reports:export'),
  handler((req, res) => {
    const { where, params, orderBy } = buildQuery(req.query as Record<string, unknown>);
    const rows = db.prepare(`${SELECT} ${where} ${orderBy} LIMIT 25000`).all(...params) as Record<
      string,
      unknown
    >[];

    const columns = [
      'report_no',
      'log_date',
      'status',
      'ib_manager_name',
      'performed_by_name',
      'client_mrn',
      'client_name',
      'care_team_name',
      'location_name',
      'service_category',
      'service_code',
      'modality',
      'start_time',
      'end_time',
      'duration_minutes',
      'units',
      'travel_miles',
      'risk_flag',
      'outcome_rating',
      'follow_up_required',
      'follow_up_due_on',
      'billable',
      'billing_status',
      'charge_cents',
      'activity_summary',
      'approved_at',
    ];

    recordAudit(req, {
      action: 'export',
      entity: 'ib_service_reports',
      summary: `Exported ${rows.length} IB service reports`,
    });

    res.type('text/csv').attachment(`ib-service-report-log-${new Date().toISOString().slice(0, 10)}.csv`);
    res.send(toCsv(rows, columns));
  }),
);

ibReportsRouter.get(
  '/:id',
  requirePermission('ib_reports:read'),
  handler((req, res) => {
    const report = db.prepare(`${SELECT} WHERE r.id = ?`).get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!report) throw ApiError.notFound('Service report not found');

    const events = db
      .prepare(
        'SELECT * FROM ib_service_report_events WHERE report_id = ? ORDER BY created_at ASC, id ASC',
      )
      .all(req.params.id);

    const goalIds = JSON.parse(String(report.goal_ids ?? '[]')) as number[];
    const goals =
      goalIds.length > 0
        ? db
            .prepare(
              `SELECT id, goal, objective, domain, progress_pct, status
                 FROM treatment_goals WHERE id IN (${goalIds.map(() => '?').join(', ')})`,
            )
            .all(...goalIds)
        : [];

    const available = LEGAL_FROM[report.status as ReportStatus] ?? [];
    const actions = available
      .filter((action) => can(req.auth!.permissions, TRANSITIONS[action].permission))
      .map((action) => ({ action, ...TRANSITIONS[action] }));

    res.json({ ...report, events, goals, availableActions: actions });
  }),
);

ibReportsRouter.post(
  '/',
  requirePermission('ib_reports:write'),
  handler((req, res) => {
    const input = parse(createSchema, req.body);
    const columns = toColumns(input as Record<string, unknown>);

    const report = transact(() => {
      const reportNo = nextNumber(
        'ib_service_reports',
        'report_no',
        `IBSR-${new Date().getFullYear()}-`,
      );
      const payload: Record<string, unknown> = {
        ...columns,
        report_no: reportNo,
        status: 'draft',
        created_by: req.auth!.userId,
        updated_by: req.auth!.userId,
      };
      const fields = Object.keys(payload).filter((key) => payload[key] !== undefined);
      const info = db
        .prepare(
          `INSERT INTO ib_service_reports (${fields.join(', ')})
           VALUES (${fields.map((field) => `@${field}`).join(', ')})`,
        )
        .run(payload);

      logEvent(Number(info.lastInsertRowid), 'created', null, 'draft', req.auth, null);
      return db.prepare(`${SELECT} WHERE r.id = ?`).get(info.lastInsertRowid) as Record<
        string,
        unknown
      >;
    });

    recordAudit(req, {
      action: 'create',
      entity: 'ib_service_reports',
      entityId: report.id as number,
      summary: `Created service report ${report.report_no}`,
      after: report,
    });
    res.status(201).json(report);
  }),
);

ibReportsRouter.patch(
  '/:id',
  requirePermission('ib_reports:write'),
  handler((req, res) => {
    const existing = db.prepare('SELECT * FROM ib_service_reports WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) throw ApiError.notFound('Service report not found');

    // Approved and voided reports are the billing record of truth. Correcting
    // one means voiding it and logging a replacement, not editing in place.
    if (isLocked(existing.status as ReportStatus)) {
      throw ApiError.conflict(
        `Report ${existing.report_no} is ${existing.status} and can no longer be edited. Void it and log a corrected report instead.`,
      );
    }

    const input = parse(updateSchema, req.body);
    const columns = toColumns(input as Record<string, unknown>, existing);
    columns.updated_by = req.auth!.userId;

    const fields = Object.keys(columns).filter((key) => columns[key] !== undefined);
    if (fields.length === 0) throw ApiError.badRequest('No fields supplied');

    db.prepare(
      `UPDATE ib_service_reports
          SET ${fields.map((field) => `${field} = @${field}`).join(', ')},
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE id = @id`,
    ).run({ ...columns, id: req.params.id });

    logEvent(
      Number(req.params.id),
      'updated',
      String(existing.status),
      String(existing.status),
      req.auth,
      `${fields.length} field(s) changed`,
    );

    const report = db.prepare(`${SELECT} WHERE r.id = ?`).get(req.params.id) as Record<
      string,
      unknown
    >;
    recordAudit(req, {
      action: 'update',
      entity: 'ib_service_reports',
      entityId: req.params.id,
      summary: `Updated service report ${report.report_no}`,
      before: existing,
      after: report,
    });
    res.json(report);
  }),
);

const transitionSchema = z.object({
  action: z.string().min(1),
  notes: z.string().nullable().optional(),
  signature_name: z.string().nullable().optional(),
});

/** Drives the review workflow. The only way a report changes status. */
ibReportsRouter.post(
  '/:id/transition',
  requirePermission('ib_reports:read'),
  handler((req, res) => {
    const { action, notes, signature_name } = parse(transitionSchema, req.body);
    const transition = TRANSITIONS[action];
    if (!transition) throw ApiError.badRequest(`Unknown action "${action}"`);

    const existing = db.prepare('SELECT * FROM ib_service_reports WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) throw ApiError.notFound('Service report not found');

    const from = existing.status as ReportStatus;
    if (!isLegal(from, action)) {
      throw ApiError.conflict(`A report that is "${from}" cannot be ${transition.verb}.`, {
        from,
        allowed: LEGAL_FROM[from],
      });
    }
    if (!can(req.auth!.permissions, transition.permission)) {
      throw ApiError.forbidden(`You need ${transition.permission} to ${action} a report.`);
    }
    if (transition.requiresNote && !notes?.trim()) {
      throw ApiError.badRequest('A note explaining this decision is required.');
    }

    // Submitting is an attestation; require the signature and a service summary.
    if (action === 'submit') {
      if (!existing.activity_summary || String(existing.activity_summary).trim().length < 3) {
        throw ApiError.badRequest('Add a service summary before submitting.');
      }
      if (!Number(existing.duration_minutes)) {
        throw ApiError.badRequest('Record the service duration before submitting.');
      }
      if (!signature_name?.trim() && !existing.signature_name) {
        throw ApiError.badRequest('Type your name to attest to this report before submitting.');
      }
    }

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updates: Record<string, unknown> = { status: transition.to, updated_by: req.auth!.userId };

    switch (action) {
      case 'submit':
        updates.submitted_by = req.auth!.userId;
        updates.submitted_at = now;
        if (signature_name?.trim()) {
          updates.signature_name = signature_name.trim();
          updates.signature_at = now;
        }
        break;
      case 'start_review':
        updates.reviewed_by = req.auth!.userId;
        updates.reviewed_at = now;
        break;
      case 'approve':
        updates.approved_by = req.auth!.userId;
        updates.approved_at = now;
        updates.reviewed_by = existing.reviewed_by ?? req.auth!.userId;
        updates.reviewed_at = existing.reviewed_at ?? now;
        // Approval is what releases the service to the billing queue.
        if (existing.billable && existing.billing_status === 'unbilled') {
          updates.billing_status = 'ready';
        }
        break;
      case 'return':
        updates.review_notes = notes;
        updates.reviewed_by = req.auth!.userId;
        updates.reviewed_at = now;
        break;
      case 'reopen':
        updates.review_notes = null;
        break;
      case 'void':
        updates.voided_by = req.auth!.userId;
        updates.voided_at = now;
        updates.void_reason = notes;
        updates.billing_status = 'non_billable';
        break;
    }

    transact(() => {
      const fields = Object.keys(updates);
      db.prepare(
        `UPDATE ib_service_reports
            SET ${fields.map((field) => `${field} = @${field}`).join(', ')},
                updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
          WHERE id = @id`,
      ).run({ ...updates, id: req.params.id });

      logEvent(Number(req.params.id), action, from, transition.to, req.auth, notes ?? null);
    });

    const report = db.prepare(`${SELECT} WHERE r.id = ?`).get(req.params.id) as Record<
      string,
      unknown
    >;
    recordAudit(req, {
      action: 'transition',
      entity: 'ib_service_reports',
      entityId: req.params.id,
      summary: `${transition.label}: ${report.report_no}`,
      before: { status: from },
      after: { status: transition.to, notes },
    });
    res.json(report);
  }),
);

const bulkSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1, 'Select at least one report'),
  action: z.string().min(1),
  notes: z.string().nullable().optional(),
});

/**
 * Applies one transition across many reports — how a manager clears a review
 * queue. Reports that cannot legally make the move are reported back rather
 * than failing the whole batch.
 */
ibReportsRouter.post(
  '/bulk-transition',
  requirePermission('ib_reports:approve'),
  handler((req, res) => {
    const { ids, action, notes } = parse(bulkSchema, req.body);
    const transition = TRANSITIONS[action];
    if (!transition) throw ApiError.badRequest(`Unknown action "${action}"`);
    if (!can(req.auth!.permissions, transition.permission)) {
      throw ApiError.forbidden(`You need ${transition.permission} to ${action} reports.`);
    }
    if (transition.requiresNote && !notes?.trim()) {
      throw ApiError.badRequest('A note explaining this decision is required.');
    }

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const applied: string[] = [];
    const skipped: { id: number; reason: string }[] = [];

    transact(() => {
      for (const id of ids) {
        const row = db.prepare('SELECT * FROM ib_service_reports WHERE id = ?').get(id) as
          | Record<string, unknown>
          | undefined;
        if (!row) {
          skipped.push({ id, reason: 'Not found' });
          continue;
        }
        const from = row.status as ReportStatus;
        if (!isLegal(from, action)) {
          skipped.push({ id, reason: `Cannot ${action} a report that is ${from}` });
          continue;
        }

        const updates: Record<string, unknown> = {
          status: transition.to,
          updated_by: req.auth!.userId,
        };
        if (action === 'approve') {
          updates.approved_by = req.auth!.userId;
          updates.approved_at = now;
          updates.reviewed_by = row.reviewed_by ?? req.auth!.userId;
          updates.reviewed_at = row.reviewed_at ?? now;
          if (row.billable && row.billing_status === 'unbilled') updates.billing_status = 'ready';
        }
        if (action === 'return') {
          updates.review_notes = notes;
          updates.reviewed_by = req.auth!.userId;
          updates.reviewed_at = now;
        }
        if (action === 'void') {
          updates.voided_by = req.auth!.userId;
          updates.voided_at = now;
          updates.void_reason = notes;
          updates.billing_status = 'non_billable';
        }

        const fields = Object.keys(updates);
        db.prepare(
          `UPDATE ib_service_reports
              SET ${fields.map((field) => `${field} = @${field}`).join(', ')},
                  updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
            WHERE id = @id`,
        ).run({ ...updates, id });

        logEvent(id, action, from, transition.to, req.auth, notes ?? null);
        applied.push(String(row.report_no));
      }
    });

    recordAudit(req, {
      action: 'transition',
      entity: 'ib_service_reports',
      summary: `${transition.label} in bulk: ${applied.length} report(s), ${skipped.length} skipped`,
      after: { applied, skipped },
    });
    res.json({ applied: applied.length, skipped, reportNumbers: applied });
  }),
);
