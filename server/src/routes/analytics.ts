/**
 * Cross-module aggregates powering the command centre and the reports module.
 * Every figure is computed in SQL so the numbers stay consistent no matter
 * which screen asks for them.
 */
import { Router } from 'express';
import { db } from '../db/index.js';
import { requirePermission } from '../lib/auth.js';
import { handler } from '../lib/http.js';

export const analyticsRouter = Router();

const one = <T>(sql: string, ...params: unknown[]): T => db.prepare(sql).get(...params) as T;
const many = <T>(sql: string, ...params: unknown[]): T[] => db.prepare(sql).all(...params) as T[];

analyticsRouter.get(
  '/dashboard',
  requirePermission('dashboard:read'),
  handler((req, res) => {
    const days = Math.min(365, Math.max(7, Number.parseInt(String(req.query.days ?? '30'), 10) || 30));
    const since = `-${days} days`;

    const clients = one<Record<string, number>>(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
             SUM(CASE WHEN status = 'waitlist' THEN 1 ELSE 0 END) AS waitlist,
             SUM(CASE WHEN risk_level IN ('high','critical') THEN 1 ELSE 0 END) AS high_risk,
             SUM(CASE WHEN intake_date >= date('now', ?) THEN 1 ELSE 0 END) AS new_intakes,
             SUM(CASE WHEN consent_on_file = 0 AND status = 'active' THEN 1 ELSE 0 END) AS missing_consent
        FROM clients`, since);

    const ibLog = one<Record<string, number>>(`
      SELECT COUNT(*) AS reports,
             COALESCE(SUM(duration_minutes), 0) AS minutes,
             COALESCE(SUM(charge_cents), 0) AS charge_cents,
             SUM(CASE WHEN status IN ('submitted','under_review') THEN 1 ELSE 0 END) AS awaiting_review,
             SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
             SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END) AS returned,
             SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
             SUM(CASE WHEN follow_up_required = 1 AND follow_up_due_on <= date('now') THEN 1 ELSE 0 END) AS follow_ups_due,
             SUM(CASE WHEN risk_flag IN ('high','imminent') THEN 1 ELSE 0 END) AS high_risk
        FROM ib_service_reports
       WHERE log_date >= date('now', ?) AND status != 'void'`, since);

    const revenue = one<Record<string, number>>(`
      SELECT COALESCE(SUM(billed_cents), 0) AS billed_cents,
             COALESCE(SUM(paid_cents), 0) AS paid_cents,
             COALESCE(SUM(billed_cents - paid_cents - adjustment_cents), 0) AS outstanding_cents,
             SUM(CASE WHEN status = 'denied' THEN 1 ELSE 0 END) AS denied_count,
             COUNT(*) AS claim_count
        FROM claims
       WHERE service_from >= date('now', ?)`, since);

    // `resolved` counts only appointments whose time has passed — including
    // future bookings in the denominator would understate the attendance rate.
    const scheduling = one<Record<string, number>>(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN date(starts_at) < date('now') THEN 1 ELSE 0 END) AS resolved,
             SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
             SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_shows,
             SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
             SUM(CASE WHEN date(starts_at) = date('now') THEN 1 ELSE 0 END) AS today,
             SUM(CASE WHEN date(starts_at) > date('now') THEN 1 ELSE 0 END) AS upcoming
        FROM appointments
       WHERE date(starts_at) >= date('now', ?)`, since);

    const workforce = one<Record<string, number>>(`
      SELECT COUNT(*) AS headcount,
             COALESCE(SUM(fte), 0) AS fte,
             SUM(CASE WHEN status = 'onboarding' THEN 1 ELSE 0 END) AS onboarding,
             SUM(CASE WHEN status = 'leave' THEN 1 ELSE 0 END) AS on_leave
        FROM employees WHERE status != 'terminated'`);

    const compliance = one<Record<string, number>>(`
      SELECT
        (SELECT COUNT(*) FROM credentials
          WHERE expires_on IS NOT NULL AND expires_on <= date('now','+60 days') AND status != 'expired') AS credentials_expiring,
        (SELECT COUNT(*) FROM credentials WHERE expires_on IS NOT NULL AND expires_on < date('now')) AS credentials_expired,
        (SELECT COUNT(*) FROM incidents WHERE status != 'closed') AS open_incidents,
        (SELECT COUNT(*) FROM incidents WHERE severity IN ('high','sentinel') AND status != 'closed') AS serious_incidents,
        (SELECT COUNT(*) FROM audit_findings WHERE status IN ('open','in_progress')) AS open_findings,
        (SELECT COUNT(*) FROM treatment_plans WHERE status = 'active' AND review_due_on <= date('now','+14 days')) AS plans_due_review,
        (SELECT COUNT(*) FROM training_records WHERE status IN ('assigned','overdue')) AS training_outstanding`);

    const energy = one<Record<string, number>>(`
      SELECT COALESCE(SUM(CASE WHEN m.direction = 'consumption' THEN r.quantity ELSE 0 END), 0) AS consumed,
             COALESCE(SUM(CASE WHEN m.direction = 'generation' THEN r.quantity ELSE 0 END), 0) AS generated,
             COALESCE(SUM(r.cost_cents), 0) AS cost_cents,
             COALESCE(SUM(r.co2e_kg), 0) AS co2e_kg
        FROM energy_readings r
        JOIN energy_meters m ON m.id = r.meter_id
       WHERE r.period_start >= date('now','-365 days')`);

    // Daily service volume, gap-free enough for a sparkline.
    const serviceTrend = many(`
      SELECT log_date AS date,
             COUNT(*) AS reports,
             COALESCE(SUM(duration_minutes), 0) AS minutes,
             COALESCE(SUM(charge_cents), 0) AS charge_cents
        FROM ib_service_reports
       WHERE log_date >= date('now', ?) AND status != 'void'
       GROUP BY log_date ORDER BY log_date ASC`, since);

    const revenueTrend = many(`
      SELECT strftime('%Y-%m', service_from) AS month,
             COALESCE(SUM(billed_cents), 0) AS billed_cents,
             COALESCE(SUM(paid_cents), 0) AS paid_cents
        FROM claims
       WHERE service_from >= date('now','-12 months')
       GROUP BY month ORDER BY month ASC`);

    const payerMix = many(`
      SELECT p.name, p.type,
             COUNT(DISTINCT ci.client_id) AS clients,
             COALESCE(SUM(c.billed_cents), 0) AS billed_cents,
             COALESCE(SUM(c.paid_cents), 0) AS paid_cents
        FROM payers p
        LEFT JOIN client_insurance ci ON ci.payer_id = p.id AND ci.status = 'active'
        LEFT JOIN claims c ON c.payer_id = p.id
       GROUP BY p.id, p.name, p.type
       HAVING clients > 0 OR billed_cents > 0
       ORDER BY billed_cents DESC`);

    const teamLoad = many(`
      SELECT t.id, t.name,
             l.name AS location_name,
             mgr.first_name || ' ' || mgr.last_name AS ib_manager_name,
             t.panel_target,
             (SELECT COUNT(*) FROM clients c WHERE c.care_team_id = t.id AND c.status = 'active') AS panel_size,
             (SELECT COUNT(*) FROM ib_service_reports r
               WHERE r.care_team_id = t.id AND r.log_date >= date('now', ?) AND r.status != 'void') AS reports
        FROM care_teams t
        LEFT JOIN locations l ON l.id = t.location_id
        LEFT JOIN employees mgr ON mgr.id = t.ib_manager_id
       WHERE t.status = 'active'
       ORDER BY panel_size DESC`, since);

    const locationLoad = many(`
      SELECT l.id, l.name,
             (SELECT COUNT(*) FROM clients c WHERE c.primary_location_id = l.id AND c.status = 'active') AS active_clients,
             (SELECT COUNT(*) FROM employees e WHERE e.location_id = l.id AND e.status = 'active') AS staff,
             (SELECT COUNT(*) FROM appointments a
               WHERE a.location_id = l.id AND date(a.starts_at) >= date('now', ?)) AS appointments
        FROM locations l
       WHERE l.status = 'active' AND l.type IN ('clinic','admin','telehealth')
       ORDER BY active_clients DESC`, since);

    const attention = buildAttentionList();

    res.json({
      windowDays: days,
      clients,
      ibLog,
      revenue,
      scheduling,
      workforce,
      compliance,
      energy,
      serviceTrend,
      revenueTrend,
      payerMix,
      teamLoad,
      locationLoad,
      attention,
    });
  }),
);

/**
 * The "what needs me today" feed. Each entry is something with a deadline or a
 * risk attached, ranked so the most urgent surfaces first.
 */
function buildAttentionList() {
  const items: {
    severity: 'critical' | 'warning' | 'info';
    module: string;
    title: string;
    detail: string;
    count: number;
    link: string;
  }[] = [];

  const push = (
    severity: 'critical' | 'warning' | 'info',
    module: string,
    title: string,
    detail: string,
    count: number,
    link: string,
  ) => {
    if (count > 0) items.push({ severity, module, title, detail, count, link });
  };

  const scalar = (sql: string) => (one<{ n: number }>(sql)?.n ?? 0);

  push(
    'critical',
    'compliance',
    'Expired credentials',
    'Staff are working without a current licence or clearance on file.',
    scalar(`SELECT COUNT(*) AS n FROM credentials WHERE expires_on < date('now') AND status != 'revoked'`),
    '/compliance/credentials',
  );
  push(
    'critical',
    'compliance',
    'Serious incidents open',
    'High-severity or sentinel events still awaiting closure.',
    scalar(`SELECT COUNT(*) AS n FROM incidents WHERE severity IN ('high','sentinel') AND status != 'closed'`),
    '/compliance/incidents',
  );
  push(
    'critical',
    'ib_reports',
    'High-risk service reports',
    'Reports flagged high or imminent risk in the last 30 days.',
    scalar(`SELECT COUNT(*) AS n FROM ib_service_reports
             WHERE risk_flag IN ('high','imminent') AND log_date >= date('now','-30 days') AND status != 'void'`),
    '/ib-reports?risk_flag=high,imminent',
  );
  push(
    'warning',
    'ib_reports',
    'Reports awaiting review',
    'Submitted service reports that cannot be billed until approved.',
    scalar(`SELECT COUNT(*) AS n FROM ib_service_reports WHERE status IN ('submitted','under_review')`),
    '/ib-reports?status=submitted,under_review',
  );
  push(
    'warning',
    'ib_reports',
    'Follow-ups now due',
    'Service reports with a follow-up commitment that has come due.',
    scalar(`SELECT COUNT(*) AS n FROM ib_service_reports
             WHERE follow_up_required = 1 AND follow_up_due_on <= date('now') AND status != 'void'`),
    '/ib-reports?follow_up=true',
  );
  push(
    'warning',
    'compliance',
    'Credentials expiring in 60 days',
    'Start renewals now to avoid a lapse in billable coverage.',
    scalar(`SELECT COUNT(*) AS n FROM credentials
             WHERE expires_on BETWEEN date('now') AND date('now','+60 days')`),
    '/compliance/credentials',
  );
  push(
    'warning',
    'clinical',
    'Treatment plans due for review',
    'Plans reaching their review date within two weeks.',
    scalar(`SELECT COUNT(*) AS n FROM treatment_plans
             WHERE status = 'active' AND review_due_on <= date('now','+14 days')`),
    '/clinical/treatment-plans',
  );
  push(
    'warning',
    'clinical',
    'Unsigned clinical notes',
    'Notes older than 72 hours that are still not signed.',
    scalar(`SELECT COUNT(*) AS n FROM encounters
             WHERE note_status IN ('draft','pending_signature') AND encounter_date <= date('now','-3 days')`),
    '/clinical/encounters?note_status=draft,pending_signature',
  );
  push(
    'warning',
    'rcm',
    'Claims denied',
    'Denials need a correction or appeal before timely filing runs out.',
    scalar(`SELECT COUNT(*) AS n FROM claims WHERE status = 'denied'`),
    '/revenue/claims?status=denied',
  );
  push(
    'warning',
    'rcm',
    'Authorizations nearly exhausted',
    'Fewer than 10 units left, or expiring within 30 days.',
    scalar(`SELECT COUNT(*) AS n FROM authorizations
             WHERE status = 'active'
               AND (units_authorized - units_used <= 10 OR end_date <= date('now','+30 days'))`),
    '/revenue/authorizations',
  );
  push(
    'warning',
    'finance',
    'Invoices overdue',
    'Payables past their due date.',
    scalar(`SELECT COUNT(*) AS n FROM ap_invoices WHERE due_date < date('now') AND status NOT IN ('paid','void')`),
    '/finance/payables',
  );
  push(
    'info',
    'referrals',
    'Referrals not yet contacted',
    'New referrals waiting on a first outreach attempt.',
    scalar(`SELECT COUNT(*) AS n FROM referrals WHERE status = 'new'`),
    '/referrals',
  );
  push(
    'info',
    'assets',
    'Assets due for service',
    'Preventive maintenance coming due in the next 30 days.',
    scalar(`SELECT COUNT(*) AS n FROM assets
             WHERE next_service_on <= date('now','+30 days') AND status = 'in_service'`),
    '/operations/assets',
  );
  push(
    'info',
    'inventory',
    'Items below reorder point',
    'Stock that needs replenishing.',
    scalar(`SELECT COUNT(*) AS n FROM inventory_items WHERE on_hand <= reorder_point AND status = 'active'`),
    '/operations/inventory',
  );

  const rank = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => rank[a.severity] - rank[b.severity] || b.count - a.count);
}

/** Accounts-receivable ageing, the standard revenue-cycle health check. */
analyticsRouter.get(
  '/ar-aging',
  requirePermission('rcm:read'),
  handler((_req, res) => {
    const buckets = many(`
      SELECT CASE
               WHEN age <= 30 THEN '0-30'
               WHEN age <= 60 THEN '31-60'
               WHEN age <= 90 THEN '61-90'
               WHEN age <= 120 THEN '91-120'
               ELSE '120+'
             END AS bucket,
             COUNT(*) AS claims,
             COALESCE(SUM(balance), 0) AS balance_cents
        FROM (
          SELECT CAST(julianday('now') - julianday(COALESCE(submitted_on, service_to)) AS INTEGER) AS age,
                 billed_cents - paid_cents - adjustment_cents AS balance
            FROM claims
           WHERE status NOT IN ('paid','written_off','draft')
        )
       WHERE balance > 0
       GROUP BY bucket`);

    const order = ['0-30', '31-60', '61-90', '91-120', '120+'];
    const byPayer = many(`
      SELECT p.name AS payer_name, p.type AS payer_type,
             COUNT(*) AS claims,
             COALESCE(SUM(c.billed_cents - c.paid_cents - c.adjustment_cents), 0) AS balance_cents,
             COALESCE(AVG(julianday('now') - julianday(COALESCE(c.submitted_on, c.service_to))), 0) AS avg_age_days
        FROM claims c JOIN payers p ON p.id = c.payer_id
       WHERE c.status NOT IN ('paid','written_off','draft')
       GROUP BY p.id ORDER BY balance_cents DESC`);

    const denials = many(`
      SELECT COALESCE(denial_reason, 'Unspecified') AS reason,
             COUNT(*) AS claims,
             COALESCE(SUM(billed_cents), 0) AS billed_cents
        FROM claims WHERE status IN ('denied','rejected')
       GROUP BY reason ORDER BY claims DESC LIMIT 10`);

    res.json({
      buckets: order.map(
        (bucket) =>
          buckets.find((row) => (row as { bucket: string }).bucket === bucket) ?? {
            bucket,
            claims: 0,
            balance_cents: 0,
          },
      ),
      byPayer,
      denials,
    });
  }),
);

/** Productivity: direct-service minutes per clinician against target. */
analyticsRouter.get(
  '/productivity',
  requirePermission('reports:read'),
  handler((req, res) => {
    const days = Math.min(365, Math.max(7, Number.parseInt(String(req.query.days ?? '30'), 10) || 30));
    const rows = many(`
      SELECT e.id, e.first_name || ' ' || e.last_name AS name, e.job_title, e.discipline,
             e.billable_target_hours, e.fte, l.name AS location_name,
             COALESCE((SELECT SUM(r.duration_minutes) FROM ib_service_reports r
                        WHERE r.performed_by_id = e.id AND r.log_date >= date('now', ?) AND r.status != 'void'), 0) AS ib_minutes,
             COALESCE((SELECT SUM(en.duration_minutes) FROM encounters en
                        WHERE en.employee_id = e.id AND en.encounter_date >= date('now', ?)), 0) AS encounter_minutes,
             COALESCE((SELECT SUM(r.charge_cents) FROM ib_service_reports r
                        WHERE r.performed_by_id = e.id AND r.log_date >= date('now', ?) AND r.status != 'void'), 0) AS charge_cents,
             (SELECT COUNT(*) FROM appointments a
               WHERE a.employee_id = e.id AND a.status = 'no_show' AND date(a.starts_at) >= date('now', ?)) AS no_shows
        FROM employees e
        LEFT JOIN locations l ON l.id = e.location_id
       WHERE e.status = 'active'
         AND e.discipline IN ('therapy','psychiatry','case_management','nursing','peer_support')
       ORDER BY ib_minutes + encounter_minutes DESC`,
      `-${days} days`, `-${days} days`, `-${days} days`, `-${days} days`);

    res.json({ windowDays: days, rows });
  }),
);

/** Energy: consumption, generation, spend and carbon by site. */
analyticsRouter.get(
  '/energy',
  requirePermission('energy:read'),
  handler((_req, res) => {
    const bySite = many(`
      SELECT l.id, l.name,
             COALESCE(SUM(CASE WHEN m.direction = 'consumption' THEN r.quantity ELSE 0 END), 0) AS consumed,
             COALESCE(SUM(CASE WHEN m.direction = 'generation' THEN r.quantity ELSE 0 END), 0) AS generated,
             COALESCE(SUM(r.cost_cents), 0) AS cost_cents,
             COALESCE(SUM(r.co2e_kg), 0) AS co2e_kg,
             (SELECT COALESCE(SUM(a.capacity_kw), 0) FROM assets a
               WHERE a.location_id = l.id AND a.category IN ('solar_pv','battery_storage','generator')) AS capacity_kw
        FROM locations l
        LEFT JOIN energy_meters m ON m.location_id = l.id
        LEFT JOIN energy_readings r ON r.meter_id = m.id AND r.period_start >= date('now','-12 months')
       GROUP BY l.id, l.name
      HAVING consumed > 0 OR generated > 0 OR capacity_kw > 0
       ORDER BY cost_cents DESC`);

    const monthly = many(`
      SELECT strftime('%Y-%m', r.period_start) AS month,
             COALESCE(SUM(CASE WHEN m.direction = 'consumption' THEN r.quantity ELSE 0 END), 0) AS consumed,
             COALESCE(SUM(CASE WHEN m.direction = 'generation' THEN r.quantity ELSE 0 END), 0) AS generated,
             COALESCE(SUM(r.cost_cents), 0) AS cost_cents,
             COALESCE(SUM(r.co2e_kg), 0) AS co2e_kg
        FROM energy_readings r JOIN energy_meters m ON m.id = r.meter_id
       WHERE r.period_start >= date('now','-24 months')
       GROUP BY month ORDER BY month ASC`);

    res.json({ bySite, monthly });
  }),
);
