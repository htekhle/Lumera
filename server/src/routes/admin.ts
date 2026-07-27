/**
 * Administration: user accounts, the audit trail, organisation settings, and
 * the lookup bundle the client uses to populate every select control.
 */
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { recordAudit } from '../lib/audit.js';
import { hashPassword, requireAuth, requirePermission } from '../lib/auth.js';
import { ApiError, handler, paginate, parse, toCsv } from '../lib/http.js';
import { effectiveMatrix, ROLE_LABELS, ROLES, type Role } from '../lib/rbac.js';

export const adminRouter = Router();

const USER_SELECT = `
  SELECT u.id, u.email, u.display_name, u.role, u.status, u.extra_permissions,
         u.must_change_password, u.last_login_at, u.created_at, u.employee_id,
         e.first_name || ' ' || e.last_name AS employee_name,
         e.job_title AS employee_title,
         l.name AS location_name
    FROM users u
    LEFT JOIN employees e ON e.id = u.employee_id
    LEFT JOIN locations l ON l.id = e.location_id
`;

adminRouter.get(
  '/users',
  requirePermission('admin:read'),
  handler((req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(200, Number.parseInt(String(req.query.pageSize ?? '50'), 10) || 50);

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (req.query.role && req.query.role !== 'all') {
      clauses.push('u.role = ?');
      params.push(req.query.role);
    }
    if (req.query.status && req.query.status !== 'all') {
      clauses.push('u.status = ?');
      params.push(req.query.status);
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      clauses.push('(u.email LIKE ? OR u.display_name LIKE ?)');
      params.push(`%${req.query.q.trim()}%`, `%${req.query.q.trim()}%`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    const rows = db
      .prepare(`${USER_SELECT} ${where} ORDER BY u.display_name ASC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize);
    const { total } = db
      .prepare(`SELECT COUNT(*) AS total FROM users u ${where}`)
      .get(...params) as { total: number };

    res.json(paginate(rows, total, page, pageSize));
  }),
);

const userCreateSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  display_name: z.string().min(2, 'Display name is required'),
  role: z.enum(ROLES),
  employee_id: z.coerce.number().int().positive().nullable().optional(),
  password: z
    .string()
    .min(12, 'Use at least 12 characters')
    .regex(/[a-z]/, 'Include a lowercase letter')
    .regex(/[A-Z]/, 'Include an uppercase letter')
    .regex(/[0-9]/, 'Include a number'),
  extra_permissions: z.array(z.string()).optional(),
  status: z.enum(['active', 'suspended', 'disabled']).optional(),
  must_change_password: z.coerce.boolean().optional(),
});

adminRouter.post(
  '/users',
  requirePermission('admin:write'),
  handler((req, res) => {
    const input = parse(userCreateSchema, req.body);
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(input.email);
    if (existing) throw ApiError.conflict('An account with that email already exists');

    const info = db
      .prepare(
        `INSERT INTO users
           (email, display_name, role, employee_id, password_hash, extra_permissions, status, must_change_password)
         VALUES (@email, @display_name, @role, @employee_id, @password_hash, @extra_permissions, @status, @must_change_password)`,
      )
      .run({
        email: input.email,
        display_name: input.display_name,
        role: input.role,
        employee_id: input.employee_id ?? null,
        password_hash: hashPassword(input.password),
        extra_permissions: JSON.stringify(input.extra_permissions ?? []),
        status: input.status ?? 'active',
        must_change_password: input.must_change_password === false ? 0 : 1,
      });

    const user = db.prepare(`${USER_SELECT} WHERE u.id = ?`).get(info.lastInsertRowid);
    recordAudit(req, {
      action: 'create',
      entity: 'users',
      entityId: Number(info.lastInsertRowid),
      summary: `Created ${input.role} account for ${input.email}`,
      after: user,
    });
    res.status(201).json(user);
  }),
);

const userUpdateSchema = z.object({
  display_name: z.string().min(2).optional(),
  role: z.enum(ROLES).optional(),
  employee_id: z.coerce.number().int().positive().nullable().optional(),
  extra_permissions: z.array(z.string()).optional(),
  status: z.enum(['active', 'suspended', 'disabled']).optional(),
  password: z.string().min(12).optional(),
});

adminRouter.patch(
  '/users/:id',
  requirePermission('admin:write'),
  handler((req, res) => {
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) throw ApiError.notFound('User not found');

    const input = parse(userUpdateSchema, req.body);

    // Locking yourself out is always a mistake, never an intention.
    if (Number(req.params.id) === req.auth!.userId) {
      if (input.role && input.role !== existing.role) {
        throw ApiError.badRequest('You cannot change your own role.');
      }
      if (input.status && input.status !== 'active') {
        throw ApiError.badRequest('You cannot disable your own account.');
      }
    }

    // The platform must always retain at least one active General Manager.
    if (
      existing.role === 'general_manager' &&
      ((input.role && input.role !== 'general_manager') ||
        (input.status && input.status !== 'active'))
    ) {
      const { n } = db
        .prepare(
          `SELECT COUNT(*) AS n FROM users WHERE role = 'general_manager' AND status = 'active' AND id != ?`,
        )
        .get(req.params.id) as { n: number };
      if (n === 0) {
        throw ApiError.conflict(
          'This is the last active General Manager. Promote another account first.',
        );
      }
    }

    const updates: Record<string, unknown> = {};
    if (input.display_name !== undefined) updates.display_name = input.display_name;
    if (input.role !== undefined) updates.role = input.role;
    if (input.employee_id !== undefined) updates.employee_id = input.employee_id;
    if (input.status !== undefined) updates.status = input.status;
    if (input.extra_permissions !== undefined) {
      updates.extra_permissions = JSON.stringify(input.extra_permissions);
    }
    if (input.password) {
      updates.password_hash = hashPassword(input.password);
      updates.must_change_password = 1;
    }
    if (Object.keys(updates).length === 0) throw ApiError.badRequest('No fields supplied');

    db.prepare(
      `UPDATE users SET ${Object.keys(updates)
        .map((field) => `${field} = @${field}`)
        .join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = @id`,
    ).run({ ...updates, id: req.params.id });

    const user = db.prepare(`${USER_SELECT} WHERE u.id = ?`).get(req.params.id);
    recordAudit(req, {
      action: 'update',
      entity: 'users',
      entityId: req.params.id,
      summary: `Updated account ${existing.email}`,
      before: { ...existing, password_hash: '[redacted]' },
      after: user,
    });
    res.json(user);
  }),
);

/** The permission matrix for every role — powers the admin console's role view. */
adminRouter.get(
  '/roles',
  requirePermission('admin:read'),
  handler((_req, res) => {
    res.json(
      ROLES.map((role) => ({
        role,
        label: ROLE_LABELS[role],
        permissions: effectiveMatrix(role),
        userCount: (
          db.prepare('SELECT COUNT(*) AS n FROM users WHERE role = ?').get(role) as { n: number }
        ).n,
      })),
    );
  }),
);

// -----------------------------------------------------------------------------
// Audit trail
// -----------------------------------------------------------------------------

function auditQuery(query: Record<string, unknown>) {
  const clauses: string[] = [];
  const params: unknown[] = [];
  for (const field of ['action', 'entity', 'actor_user_id', 'entity_id'] as const) {
    if (query[field] && query[field] !== 'all') {
      clauses.push(`${field} = ?`);
      params.push(query[field]);
    }
  }
  if (typeof query.q === 'string' && query.q.trim()) {
    clauses.push('(summary LIKE ? OR actor_name LIKE ? OR entity LIKE ?)');
    const like = `%${query.q.trim()}%`;
    params.push(like, like, like);
  }
  if (typeof query.from === 'string' && query.from) {
    clauses.push('created_at >= ?');
    params.push(query.from);
  }
  if (typeof query.to === 'string' && query.to) {
    clauses.push('created_at <= ?');
    params.push(`${query.to}T23:59:59Z`);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

adminRouter.get(
  '/audit-log',
  requirePermission('audit:read'),
  handler((req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(200, Number.parseInt(String(req.query.pageSize ?? '50'), 10) || 50);
    const { where, params } = auditQuery(req.query as Record<string, unknown>);

    const rows = db
      .prepare(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize);
    const { total } = db
      .prepare(`SELECT COUNT(*) AS total FROM audit_log ${where}`)
      .get(...params) as { total: number };

    res.json(paginate(rows, total, page, pageSize));
  }),
);

adminRouter.get(
  '/audit-log/export.csv',
  requirePermission('audit:read', 'audit:export'),
  handler((req, res) => {
    const { where, params } = auditQuery(req.query as Record<string, unknown>);
    const rows = db
      .prepare(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT 50000`)
      .all(...params) as Record<string, unknown>[];

    recordAudit(req, {
      action: 'export',
      entity: 'audit_log',
      summary: `Exported ${rows.length} audit entries`,
    });
    res.type('text/csv').attachment(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`);
    res.send(
      toCsv(rows, [
        'created_at',
        'actor_name',
        'action',
        'entity',
        'entity_id',
        'summary',
        'ip',
        'user_agent',
      ]),
    );
  }),
);

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

adminRouter.get(
  '/settings',
  requirePermission('admin:read'),
  handler((_req, res) => {
    res.json(db.prepare('SELECT * FROM settings ORDER BY category, key').all());
  }),
);

adminRouter.put(
  '/settings/:key',
  requirePermission('admin:write'),
  handler((req, res) => {
    const { value } = parse(z.object({ value: z.string() }), req.body);
    const existing = db.prepare('SELECT * FROM settings WHERE key = ?').get(req.params.key) as
      | Record<string, unknown>
      | undefined;
    if (!existing) throw ApiError.notFound('Unknown setting');

    db.prepare(
      `UPDATE settings
          SET value = ?, updated_by = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE key = ?`,
    ).run(value, req.auth!.userId, req.params.key);

    recordAudit(req, {
      action: 'update',
      entity: 'settings',
      entityId: req.params.key,
      summary: `Changed setting ${req.params.key}`,
      before: { value: existing.value },
      after: { value },
    });
    res.json(db.prepare('SELECT * FROM settings WHERE key = ?').get(req.params.key));
  }),
);

// -----------------------------------------------------------------------------
// Lookups
// -----------------------------------------------------------------------------

/**
 * One request that fills every dropdown in the app. Small, cacheable, and it
 * saves the client a dozen round-trips on first paint.
 */
adminRouter.get(
  '/lookups',
  requireAuth,
  handler((_req, res) => {
    res.json({
      locations: db
        .prepare("SELECT id, code, name, type FROM locations WHERE status = 'active' ORDER BY name")
        .all(),
      programs: db
        .prepare("SELECT id, code, name, service_line FROM programs WHERE status = 'active' ORDER BY name")
        .all(),
      careTeams: db
        .prepare(
          `SELECT t.id, t.code, t.name, t.ib_manager_id,
                  mgr.first_name || ' ' || mgr.last_name AS ib_manager_name
             FROM care_teams t LEFT JOIN employees mgr ON mgr.id = t.ib_manager_id
            WHERE t.status = 'active' ORDER BY t.name`,
        )
        .all(),
      employees: db
        .prepare(
          `SELECT id, employee_no, first_name || ' ' || last_name AS name, job_title,
                  discipline, credentials_suffix, location_id
             FROM employees WHERE status IN ('active','onboarding','leave')
            ORDER BY last_name, first_name`,
        )
        .all(),
      ibManagers: db
        .prepare(
          `SELECT DISTINCT e.id, e.first_name || ' ' || e.last_name AS name, e.job_title
             FROM employees e
             LEFT JOIN care_teams t ON t.ib_manager_id = e.id
             LEFT JOIN care_team_members m ON m.employee_id = e.id AND m.team_role = 'ib_manager'
            WHERE e.status = 'active' AND (t.id IS NOT NULL OR m.id IS NOT NULL)
            ORDER BY name`,
        )
        .all(),
      payers: db
        .prepare("SELECT id, name, type FROM payers WHERE status = 'active' ORDER BY name")
        .all(),
      serviceCodes: db
        .prepare(
          `SELECT id, code, modifier, description, category, service_line,
                  unit_minutes, default_rate_cents
             FROM service_codes WHERE active = 1 ORDER BY code`,
        )
        .all(),
      glAccounts: db
        .prepare('SELECT id, code, name, type FROM gl_accounts WHERE active = 1 ORDER BY code')
        .all(),
      vendors: db
        .prepare("SELECT id, name, category FROM vendors WHERE status = 'active' ORDER BY name")
        .all(),
      roles: ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] })),
    });
  }),
);

/** Typeahead over clients — deliberately narrow, and permission-gated. */
adminRouter.get(
  '/client-search',
  requirePermission('clients:read'),
  handler((req, res) => {
    const term = String(req.query.q ?? '').trim();
    if (term.length < 2) return res.json([]);
    const like = `%${term}%`;
    res.json(
      db
        .prepare(
          `SELECT id, mrn, first_name || ' ' || last_name AS name, date_of_birth, status,
                  risk_level, care_team_id
             FROM clients
            WHERE first_name LIKE ? OR last_name LIKE ? OR mrn LIKE ?
            ORDER BY last_name LIMIT 20`,
        )
        .all(like, like, like),
    );
  }),
);
