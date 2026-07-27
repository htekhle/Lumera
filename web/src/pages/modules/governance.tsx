/** Governance modules: incidents, audits, policies, tasks. */
import { AlertTriangle, ClipboardCheck, ListChecks, ShieldAlert } from 'lucide-react';
import { ResourcePage, StatRow, StatTile } from '../../components/ResourcePage';
import { enumOptions } from '../../components/FilterBar';
import { Badge, Meter, StatusBadge } from '../../components/ui';
import { useLookups } from '../../lib/hooks';
import { formatDate, formatDateTime, humanize, number, percent, relativeDays } from '../../lib/format';
import type { Column } from '../../components/DataTable';

const INCIDENT_TYPES = [
  'medication_error','client_injury','staff_injury','hipaa_breach','privacy','behavioral','elopement','suicide_attempt','death','grievance','property_damage','vehicle','safety_hazard','other',
] as const;

// -----------------------------------------------------------------------------

interface IncidentRow {
  id: number;
  incident_no: string;
  occurred_at: string;
  type: string;
  severity: string;
  description: string;
  location_name: string | null;
  client_name: string | null;
  reported_by_name: string | null;
  days_open: number | null;
  reportable_to: string | null;
  status: string;
}

export function IncidentsPage() {
  const lookups = useLookups();

  const columns: Column<IncidentRow>[] = [
    {
      key: 'incident_no',
      header: 'Incident',
      width: '160px',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink">{row.incident_no}</p>
          <p className="mt-0.5 text-2xs text-faint">{formatDateTime(row.occurred_at)}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type & description',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{humanize(row.type)}</p>
          <p className="truncate text-2xs text-faint">{row.description}</p>
        </div>
      ),
    },
    {
      key: 'location_name',
      header: 'Site',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.location_name ?? '—'}</span>,
    },
    {
      key: 'reported_by_name',
      header: 'Reported by',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.reported_by_name ?? '—'}</span>,
    },
    {
      key: 'severity',
      header: 'Severity',
      sortKey: 'severity',
      width: '112px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.severity} />
          {row.reportable_to && (
            <Badge tone="critical" dot={false} className="text-[10px]">
              Reportable
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '148px',
      render: (row) => (
        <div>
          <StatusBadge status={row.status} />
          {row.status !== 'closed' && row.days_open !== null && (
            <p
              className={
                row.days_open > 30 ? 'tabular mt-0.5 text-2xs text-critical' : 'tabular mt-0.5 text-2xs text-faint'
              }
            >
              open {row.days_open}d
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <ResourcePage<IncidentRow>
      title="Incidents"
      singular="Incident"
      description="Safety, privacy and clinical events — from report through root cause to corrective action."
      endpoint="incidents"
      module="compliance"
      searchPlaceholder="Search incident or description…"
      defaultSort="occurred_at:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['open', 'investigating', 'corrective_action', 'closed']),
        },
        { key: 'severity', label: 'Severity', options: enumOptions(['low', 'moderate', 'high', 'sentinel']) },
        { key: 'type', label: 'Type', options: enumOptions(INCIDENT_TYPES) },
        {
          key: 'location_id',
          label: 'Sites',
          allLabel: 'All sites',
          options: (lookups?.locations ?? []).map((location) => ({
            value: String(location.id),
            label: location.name,
          })),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching incidents" value={number(page?.total)} icon={ShieldAlert} />
            <StatTile
              label="Open"
              value={number(rows.filter((row) => row.status !== 'closed').length)}
              tone="caution"
            />
            <StatTile
              label="High or sentinel"
              value={number(rows.filter((row) => ['high', 'sentinel'].includes(row.severity)).length)}
              icon={AlertTriangle}
              tone="critical"
            />
            <StatTile
              label="Externally reportable"
              value={number(rows.filter((row) => row.reportable_to).length)}
              tone="critical"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'occurred_at', label: 'Occurred at', type: 'datetime', required: true, section: 'Event' },
        { name: 'discovered_at', label: 'Discovered at', type: 'datetime', section: 'Event' },
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          required: true,
          options: enumOptions(INCIDENT_TYPES),
          section: 'Event',
        },
        {
          name: 'severity',
          label: 'Severity',
          type: 'select',
          options: enumOptions(['low', 'moderate', 'high', 'sentinel']),
          section: 'Event',
        },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations', section: 'Event' },
        { name: 'client_id', label: 'Client', type: 'client', section: 'Event' },
        { name: 'employee_id', label: 'Staff involved', type: 'select', lookup: 'employees', section: 'Event' },
        { name: 'reported_by', label: 'Reported by', type: 'select', lookup: 'employees', section: 'Event' },
        { name: 'description', label: 'Description', type: 'textarea', required: true, wide: true, section: 'Account' },
        { name: 'immediate_action', label: 'Immediate action taken', type: 'textarea', wide: true, section: 'Account' },
        { name: 'root_cause', label: 'Root cause', type: 'textarea', wide: true, section: 'Resolution' },
        { name: 'corrective_action', label: 'Corrective action', type: 'textarea', wide: true, section: 'Resolution' },
        { name: 'reportable_to', label: 'Reportable to', type: 'text', hint: 'External body, if any', section: 'Resolution' },
        { name: 'reported_on', label: 'Reported on', type: 'date', section: 'Resolution' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['open', 'investigating', 'corrective_action', 'closed']),
          section: 'Resolution',
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface AuditRow {
  id: number;
  audit_no: string;
  type: string;
  scope: string;
  auditor: string | null;
  lead_name: string | null;
  location_name: string | null;
  sample_size: number | null;
  score_pct: number | null;
  findings_count: number;
  open_findings: number;
  due_on: string | null;
  status: string;
}

export function AuditsPage() {
  const columns: Column<AuditRow>[] = [
    {
      key: 'audit_no',
      header: 'Audit',
      width: '160px',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink">{row.audit_no}</p>
          <p className="mt-0.5 text-2xs uppercase tracking-wide text-faint">{row.type}</p>
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.scope}</p>
          <p className="truncate text-2xs text-faint">{row.auditor ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'lead_name',
      header: 'Lead',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.lead_name ?? '—'}</span>,
    },
    {
      key: 'score_pct',
      header: 'Score',
      align: 'right',
      sortKey: 'score_pct',
      width: '116px',
      render: (row) =>
        row.score_pct === null ? (
          <span className="text-xs text-faint">—</span>
        ) : (
          <div>
            <p
              className={
                row.score_pct >= 90
                  ? 'tabular text-xs font-medium text-positive'
                  : row.score_pct >= 80
                    ? 'tabular text-xs text-caution'
                    : 'tabular text-xs text-critical'
              }
            >
              {percent(row.score_pct, 1)}
            </p>
            <Meter
              value={row.score_pct}
              tone={row.score_pct >= 90 ? 'positive' : row.score_pct >= 80 ? 'caution' : 'critical'}
              className="mt-1"
            />
          </div>
        ),
    },
    {
      key: 'open_findings',
      header: 'Findings',
      align: 'right',
      width: '96px',
      render: (row) => (
        <span className={row.open_findings > 0 ? 'tabular text-xs text-caution' : 'tabular text-xs text-muted'}>
          {row.open_findings} / {row.findings_count}
        </span>
      ),
    },
    {
      key: 'due_on',
      header: 'Due',
      sortKey: 'due_on',
      width: '124px',
      render: (row) => (
        <span className="text-xs text-muted">{row.due_on ? relativeDays(row.due_on) : '—'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '148px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<AuditRow>
      title="Audits"
      singular="Audit"
      description="CARF, Medicaid, payer and internal reviews, with open findings still to remediate."
      endpoint="audits"
      module="compliance"
      searchPlaceholder="Search audit or scope…"
      defaultSort="due_on:asc"
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['planned', 'in_progress', 'findings_issued', 'remediation', 'closed']),
        },
        {
          key: 'type',
          label: 'Type',
          options: enumOptions(['carf', 'chart_audit', 'medicaid', 'hipaa', 'financial', 'internal', 'payer']),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        const scored = rows.filter((row) => row.score_pct !== null);
        return (
          <StatRow>
            <StatTile label="Matching audits" value={number(page?.total)} icon={ClipboardCheck} />
            <StatTile
              label="In progress"
              value={number(rows.filter((row) => ['in_progress', 'remediation'].includes(row.status)).length)}
              tone="info"
            />
            <StatTile
              label="Open findings"
              value={number(rows.reduce((total, row) => total + row.open_findings, 0))}
              tone="caution"
            />
            <StatTile
              label="Average score"
              value={
                scored.length > 0
                  ? percent(
                      scored.reduce((total, row) => total + (row.score_pct ?? 0), 0) / scored.length,
                      1,
                    )
                  : '—'
              }
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          required: true,
          options: enumOptions(['carf', 'chart_audit', 'medicaid', 'hipaa', 'financial', 'internal', 'payer']),
        },
        { name: 'scope', label: 'Scope', type: 'text', required: true, wide: true },
        { name: 'auditor', label: 'Auditor', type: 'text' },
        { name: 'lead_id', label: 'Internal lead', type: 'select', lookup: 'employees' },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations' },
        { name: 'period_start', label: 'Period start', type: 'date' },
        { name: 'period_end', label: 'Period end', type: 'date' },
        { name: 'sample_size', label: 'Sample size', type: 'number' },
        { name: 'score_pct', label: 'Score (%)', type: 'number' },
        { name: 'due_on', label: 'Due', type: 'date' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['planned', 'in_progress', 'findings_issued', 'remediation', 'closed']),
        },
        { name: 'summary', label: 'Summary', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface PolicyRow {
  id: number;
  code: string;
  title: string;
  category: string | null;
  version: string;
  owner_name: string | null;
  effective_on: string | null;
  review_due_on: string | null;
  status: string;
}

export function PoliciesPage() {
  const columns: Column<PolicyRow>[] = [
    {
      key: 'code',
      header: 'Policy',
      sortKey: 'code',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.title}</p>
          <p className="truncate font-mono text-2xs text-faint">
            {row.code} · v{row.version}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{humanize(row.category)}</span>,
    },
    {
      key: 'owner_name',
      header: 'Owner',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.owner_name ?? '—'}</span>,
    },
    {
      key: 'effective_on',
      header: 'Effective',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">{row.effective_on ? formatDate(row.effective_on) : '—'}</span>
      ),
    },
    {
      key: 'review_due_on',
      header: 'Review due',
      sortKey: 'review_due_on',
      width: '132px',
      render: (row) => {
        if (!row.review_due_on) return <span className="text-xs text-faint">—</span>;
        const overdue = new Date(row.review_due_on) < new Date();
        return (
          <span className={overdue ? 'text-xs font-medium text-critical' : 'text-xs text-muted'}>
            {relativeDays(row.review_due_on)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '128px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<PolicyRow>
      title="Policies"
      singular="Policy"
      description="The policy library, its owners, and which documents are due for review."
      endpoint="policies"
      module="compliance"
      searchPlaceholder="Search policy code or title…"
      defaultSort="code:asc"
      pageSize={50}
      columns={columns}
      filters={[
        {
          key: 'category',
          label: 'Category',
          options: enumOptions(['clinical', 'hr', 'privacy', 'safety', 'finance', 'it', 'governance', 'energy']),
        },
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['draft', 'active', 'under_review', 'retired']),
        },
      ]}
      fields={[
        { name: 'code', label: 'Code', type: 'text', required: true },
        { name: 'title', label: 'Title', type: 'text', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          options: enumOptions(['clinical', 'hr', 'privacy', 'safety', 'finance', 'it', 'governance', 'energy']),
        },
        { name: 'version', label: 'Version', type: 'text' },
        { name: 'owner_id', label: 'Owner', type: 'select', lookup: 'employees' },
        { name: 'effective_on', label: 'Effective on', type: 'date' },
        { name: 'review_due_on', label: 'Review due', type: 'date' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['draft', 'active', 'under_review', 'retired']),
        },
        { name: 'summary', label: 'Summary', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface TaskRow {
  id: number;
  title: string;
  description: string | null;
  assignee_name: string | null;
  entity_type: string | null;
  due_on: string | null;
  priority: string;
  status: string;
}

export function TasksPage() {
  const lookups = useLookups();

  const columns: Column<TaskRow>[] = [
    {
      key: 'title',
      header: 'Task',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.title}</p>
          <p className="truncate text-2xs text-faint">{row.description ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'assignee_name',
      header: 'Assignee',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">{row.assignee_name ?? 'Unassigned'}</span>
      ),
    },
    {
      key: 'entity_type',
      header: 'Relates to',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{humanize(row.entity_type)}</span>,
    },
    {
      key: 'due_on',
      header: 'Due',
      sortKey: 'due_on',
      width: '128px',
      render: (row) => {
        if (!row.due_on) return <span className="text-xs text-faint">—</span>;
        const overdue = new Date(row.due_on) < new Date() && !['done', 'cancelled'].includes(row.status);
        return (
          <span className={overdue ? 'text-xs font-medium text-critical' : 'text-xs text-muted'}>
            {relativeDays(row.due_on)}
          </span>
        );
      },
    },
    {
      key: 'priority',
      header: 'Priority',
      sortKey: 'priority',
      width: '104px',
      render: (row) =>
        ['low', 'normal'].includes(row.priority) ? (
          <span className="text-xs text-faint">{humanize(row.priority)}</span>
        ) : (
          <StatusBadge status={row.priority} />
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '124px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<TaskRow>
      title="Tasks"
      singular="Task"
      description="Work assigned across every module — credential renewals, denied claims, plan reviews and follow-ups."
      endpoint="tasks"
      module="tasks"
      searchPlaceholder="Search task…"
      defaultSort="due_on:asc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['open', 'in_progress', 'blocked', 'done', 'cancelled']),
        },
        { key: 'priority', label: 'Priority', options: enumOptions(['low', 'normal', 'high', 'urgent']) },
        {
          key: 'assignee_id',
          label: 'Assignees',
          allLabel: 'All assignees',
          options: (lookups?.employees ?? []).map((employee) => ({
            value: String(employee.id),
            label: employee.name,
          })),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        const now = new Date();
        return (
          <StatRow>
            <StatTile label="Matching tasks" value={number(page?.total)} icon={ListChecks} />
            <StatTile
              label="Overdue"
              value={number(
                rows.filter(
                  (row) =>
                    row.due_on && new Date(row.due_on) < now && !['done', 'cancelled'].includes(row.status),
                ).length,
              )}
              tone="critical"
            />
            <StatTile
              label="Urgent or high"
              value={number(rows.filter((row) => ['urgent', 'high'].includes(row.priority)).length)}
              tone="caution"
            />
            <StatTile
              label="Completed on page"
              value={number(rows.filter((row) => row.status === 'done').length)}
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'title', label: 'Title', type: 'text', required: true, wide: true },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        { name: 'assignee_id', label: 'Assignee', type: 'select', lookup: 'employees' },
        { name: 'due_on', label: 'Due', type: 'date' },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: enumOptions(['low', 'normal', 'high', 'urgent']),
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['open', 'in_progress', 'blocked', 'done', 'cancelled']),
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface ProgramRow {
  id: number;
  code: string;
  name: string;
  service_line: string;
  location_name: string | null;
  manager_name: string | null;
  capacity: number | null;
  gl_code: string | null;
  status: string;
}

export function ProgramsPage() {
  const columns: Column<ProgramRow>[] = [
    {
      key: 'name',
      header: 'Program',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate font-mono text-2xs text-faint">
            {row.code} · {humanize(row.service_line)}
          </p>
        </div>
      ),
    },
    {
      key: 'manager_name',
      header: 'Manager',
      render: (row) => <span className="text-xs text-ink">{row.manager_name ?? '—'}</span>,
    },
    {
      key: 'location_name',
      header: 'Base site',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.location_name ?? '—'}</span>,
    },
    {
      key: 'capacity',
      header: 'Capacity',
      align: 'right',
      secondary: true,
      width: '96px',
      render: (row) => (
        <span className="tabular text-xs text-muted">{row.capacity ? number(row.capacity) : '—'}</span>
      ),
    },
    {
      key: 'gl_code',
      header: 'GL',
      secondary: true,
      width: '72px',
      render: (row) => <span className="font-mono text-2xs text-muted">{row.gl_code ?? '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      width: '104px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<ProgramRow>
      title="Programs"
      singular="Program"
      description="Service lines, who runs them, and where they are based."
      endpoint="programs"
      module="admin"
      searchPlaceholder="Search program…"
      defaultSort="name:asc"
      columns={columns}
      filters={[
        {
          key: 'service_line',
          label: 'Service line',
          options: enumOptions([
            'psychiatry','therapy','addiction','childrens','case_management','crisis','telehealth','energy','administration',
          ]),
        },
        { key: 'status', label: 'Status', options: enumOptions(['active', 'paused', 'retired']) },
      ]}
      fields={[
        { name: 'code', label: 'Code', type: 'text', required: true },
        { name: 'name', label: 'Name', type: 'text', required: true },
        {
          name: 'service_line',
          label: 'Service line',
          type: 'select',
          required: true,
          options: enumOptions([
            'psychiatry','therapy','addiction','childrens','case_management','crisis','telehealth','energy','administration',
          ]),
        },
        { name: 'location_id', label: 'Base site', type: 'select', lookup: 'locations' },
        { name: 'manager_id', label: 'Manager', type: 'select', lookup: 'employees' },
        { name: 'capacity', label: 'Capacity', type: 'number' },
        { name: 'gl_code', label: 'GL code', type: 'text' },
        { name: 'status', label: 'Status', type: 'select', options: enumOptions(['active', 'paused', 'retired']) },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
      ]}
    />
  );
}
