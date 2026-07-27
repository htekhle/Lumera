/** Workforce modules: staff directory, credentials, timesheets. */
import { BadgeAlert, BadgeCheck, Clock, Users } from 'lucide-react';
import { ResourcePage, StatRow, StatTile } from '../../components/ResourcePage';
import { enumOptions } from '../../components/FilterBar';
import { Avatar, Badge, StatusBadge } from '../../components/ui';
import { useLookups } from '../../lib/hooks';
import { formatDate, humanize, money, number, relativeDays } from '../../lib/format';
import type { Column } from '../../components/DataTable';

const DISCIPLINES = [
  'psychiatry','nursing','therapy','case_management','peer_support','billing','finance','hr','compliance','operations','facilities','it','energy',
] as const;

// -----------------------------------------------------------------------------

interface EmployeeRow {
  id: number;
  employee_no: string;
  first_name: string;
  last_name: string;
  credentials_suffix: string | null;
  job_title: string;
  discipline: string | null;
  email: string | null;
  employment_type: string;
  location_name: string | null;
  supervisor_name: string | null;
  hire_date: string | null;
  fte: number;
  credentials_expiring: number;
  status: string;
}

export function StaffPage() {
  const lookups = useLookups();

  const columns: Column<EmployeeRow>[] = [
    {
      key: 'name',
      header: 'Employee',
      sortKey: 'last_name',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={`${row.first_name} ${row.last_name}`} size="xs" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">
              {row.first_name} {row.last_name}
              {row.credentials_suffix && (
                <span className="ml-1 font-normal text-faint">{row.credentials_suffix}</span>
              )}
            </p>
            <p className="truncate text-2xs text-faint">{row.job_title}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'discipline',
      header: 'Discipline',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{humanize(row.discipline)}</span>,
    },
    {
      key: 'location_name',
      header: 'Site',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.location_name ?? '—'}</span>,
    },
    {
      key: 'supervisor_name',
      header: 'Reports to',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.supervisor_name ?? '—'}</span>,
    },
    {
      key: 'fte',
      header: 'FTE',
      align: 'right',
      width: '72px',
      render: (row) => <span className="tabular text-xs text-ink">{row.fte.toFixed(1)}</span>,
    },
    {
      key: 'hire_date',
      header: 'Tenure',
      sortKey: 'hire_date',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">{row.hire_date ? relativeDays(row.hire_date) : '—'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '134px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.credentials_expiring > 0 && (
            <Badge tone="caution" dot={false} className="text-[10px]">
              {row.credentials_expiring} expiring
            </Badge>
          )}
        </div>
      ),
    },
  ];

  return (
    <ResourcePage<EmployeeRow>
      title="Staff Directory"
      singular="Employee"
      description="Everyone who works at Lumera — their discipline, site, reporting line and credential standing."
      endpoint="employees"
      module="staff"
      searchPlaceholder="Search name, title, email…"
      defaultSort="last_name:asc"
      columns={columns}
      filters={[
        { key: 'status', label: 'Status', options: enumOptions(['active', 'onboarding', 'leave', 'terminated']) },
        { key: 'discipline', label: 'Discipline', options: enumOptions(DISCIPLINES) },
        {
          key: 'employment_type',
          label: 'Type',
          options: enumOptions(['full_time', 'part_time', 'prn', 'contract', 'intern']),
        },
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
            <StatTile label="Matching staff" value={number(page?.total)} icon={Users} />
            <StatTile
              label="FTE on page"
              value={rows.reduce((total, row) => total + row.fte, 0).toFixed(1)}
              tone="info"
            />
            <StatTile
              label="Onboarding"
              value={number(rows.filter((row) => row.status === 'onboarding').length)}
              tone="info"
            />
            <StatTile
              label="Credential alerts"
              value={number(rows.filter((row) => row.credentials_expiring > 0).length)}
              icon={BadgeAlert}
              tone="caution"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'first_name', label: 'First name', type: 'text', required: true, section: 'Identity' },
        { name: 'last_name', label: 'Last name', type: 'text', required: true, section: 'Identity' },
        { name: 'preferred_name', label: 'Preferred name', type: 'text', section: 'Identity' },
        { name: 'credentials_suffix', label: 'Credentials', type: 'text', hint: 'e.g. LCSW, APRN', section: 'Identity' },
        { name: 'email', label: 'Email', type: 'text', section: 'Identity' },
        { name: 'phone', label: 'Phone', type: 'text', section: 'Identity' },
        { name: 'job_title', label: 'Job title', type: 'text', required: true, section: 'Role' },
        { name: 'discipline', label: 'Discipline', type: 'select', options: enumOptions(DISCIPLINES), section: 'Role' },
        {
          name: 'employment_type',
          label: 'Employment type',
          type: 'select',
          options: enumOptions(['full_time', 'part_time', 'prn', 'contract', 'intern']),
          section: 'Role',
        },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations', section: 'Role' },
        { name: 'program_id', label: 'Program', type: 'select', lookup: 'programs', section: 'Role' },
        { name: 'supervisor_id', label: 'Supervisor', type: 'select', lookup: 'employees', section: 'Role' },
        { name: 'npi', label: 'NPI', type: 'text', section: 'Role' },
        { name: 'license_level', label: 'License level', type: 'text', hint: 'independent / supervised', section: 'Role' },
        { name: 'hire_date', label: 'Hire date', type: 'date', section: 'Employment' },
        { name: 'termination_date', label: 'Termination date', type: 'date', section: 'Employment' },
        { name: 'fte', label: 'FTE', type: 'number', section: 'Employment' },
        { name: 'annual_salary_cents', label: 'Annual salary', type: 'money', section: 'Employment' },
        { name: 'hourly_rate_cents', label: 'Hourly rate', type: 'money', section: 'Employment' },
        { name: 'billable_target_hours', label: 'Weekly direct-service target', type: 'number', section: 'Employment' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'onboarding', 'leave', 'terminated']),
          section: 'Employment',
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface CredentialRow {
  id: number;
  employee_name: string | null;
  employee_title: string | null;
  type: string;
  name: string;
  identifier: string | null;
  issuing_body: string | null;
  expires_on: string | null;
  days_until_expiry: number | null;
  status: string;
}

export function CredentialsPage() {
  const columns: Column<CredentialRow>[] = [
    {
      key: 'employee_name',
      header: 'Employee',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.employee_name}</p>
          <p className="truncate text-2xs text-faint">{row.employee_title}</p>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Credential',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.name}</p>
          <p className="truncate text-2xs text-faint">
            {humanize(row.type)}
            {row.identifier && ` · ${row.identifier}`}
          </p>
        </div>
      ),
    },
    {
      key: 'issuing_body',
      header: 'Issuer',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.issuing_body ?? '—'}</span>,
    },
    {
      key: 'expires_on',
      header: 'Expires',
      sortKey: 'expires_on',
      width: '150px',
      render: (row) => {
        if (!row.expires_on) return <span className="text-xs text-faint">No expiry</span>;
        const days = row.days_until_expiry ?? 999;
        return (
          <div>
            <p
              className={
                days < 0
                  ? 'text-xs font-medium text-critical'
                  : days <= 60
                    ? 'text-xs font-medium text-caution'
                    : 'text-xs text-muted'
              }
            >
              {relativeDays(row.expires_on)}
            </p>
            <p className="text-2xs text-faint">{formatDate(row.expires_on)}</p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '112px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<CredentialRow>
      title="Credentials"
      singular="Credential"
      description="Licensure, certification and clearance tracking. An expired credential means the holder's services cannot be billed."
      endpoint="credentials"
      module="credentials"
      searchPlaceholder="Search credential or employee…"
      defaultSort="expires_on:asc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['active', 'expiring', 'expired', 'pending', 'revoked']),
        },
        {
          key: 'type',
          label: 'Type',
          options: enumOptions([
            'license','certification','dea','caqh','npi','cpr','cpi','background_check','tb_screening','immunization','malpractice','driver_license',
          ]),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching credentials" value={number(page?.total)} icon={BadgeCheck} />
            <StatTile
              label="Expired on page"
              value={number(rows.filter((row) => (row.days_until_expiry ?? 999) < 0).length)}
              icon={BadgeAlert}
              tone="critical"
            />
            <StatTile
              label="Expiring in 60 days"
              value={number(
                rows.filter(
                  (row) => (row.days_until_expiry ?? 999) >= 0 && (row.days_until_expiry ?? 999) <= 60,
                ).length,
              )}
              tone="caution"
            />
            <StatTile
              label="Current"
              value={number(rows.filter((row) => (row.days_until_expiry ?? 0) > 60).length)}
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'employee_id', label: 'Employee', type: 'select', lookup: 'employees', required: true },
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          required: true,
          options: enumOptions([
            'license','certification','dea','caqh','npi','cpr','cpi','background_check','tb_screening','immunization','malpractice','driver_license',
          ]),
        },
        { name: 'name', label: 'Name', type: 'text', required: true, wide: true },
        { name: 'identifier', label: 'Identifier', type: 'text' },
        { name: 'issuing_body', label: 'Issuing body', type: 'text' },
        { name: 'state', label: 'State', type: 'text' },
        { name: 'issued_on', label: 'Issued on', type: 'date' },
        { name: 'expires_on', label: 'Expires on', type: 'date' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'expiring', 'expired', 'pending', 'revoked']),
        },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface TimesheetRow {
  id: number;
  employee_name: string | null;
  employee_title: string | null;
  period_start: string;
  period_end: string;
  total_hours: number;
  billable_hours: number;
  approver_name: string | null;
  status: string;
}

export function TimesheetsPage() {
  const columns: Column<TimesheetRow>[] = [
    {
      key: 'employee_name',
      header: 'Employee',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.employee_name}</p>
          <p className="truncate text-2xs text-faint">{row.employee_title}</p>
        </div>
      ),
    },
    {
      key: 'period_start',
      header: 'Period',
      sortKey: 'period_start',
      width: '170px',
      render: (row) => (
        <span className="text-xs text-muted">
          {formatDate(row.period_start)} – {formatDate(row.period_end)}
        </span>
      ),
    },
    {
      key: 'total_hours',
      header: 'Hours',
      align: 'right',
      sortKey: 'total_hours',
      width: '84px',
      render: (row) => <span className="tabular text-xs text-ink">{row.total_hours.toFixed(1)}</span>,
    },
    {
      key: 'billable_hours',
      header: 'Direct service',
      align: 'right',
      width: '132px',
      render: (row) => {
        const ratio = row.total_hours > 0 ? (row.billable_hours / row.total_hours) * 100 : 0;
        return (
          <div>
            <p className="tabular text-xs text-ink">{row.billable_hours.toFixed(1)}</p>
            <p
              className={
                ratio < 55 ? 'tabular text-2xs text-caution' : 'tabular text-2xs text-faint'
              }
            >
              {ratio.toFixed(0)}%
            </p>
          </div>
        );
      },
    },
    {
      key: 'approver_name',
      header: 'Approved by',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.approver_name ?? '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '112px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<TimesheetRow>
      title="Timesheets"
      singular="Timesheet"
      description="Hours by pay period, with the direct-service ratio that drives productivity and billing."
      endpoint="timesheets"
      module="timesheets"
      searchPlaceholder="Search employee…"
      defaultSort="period_start:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['open', 'submitted', 'approved', 'rejected', 'paid']),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        const total = rows.reduce((sum, row) => sum + row.total_hours, 0);
        const billable = rows.reduce((sum, row) => sum + row.billable_hours, 0);
        return (
          <StatRow>
            <StatTile label="Matching timesheets" value={number(page?.total)} icon={Clock} />
            <StatTile label="Hours on page" value={total.toFixed(0)} tone="info" />
            <StatTile
              label="Direct-service ratio"
              value={`${total > 0 ? ((billable / total) * 100).toFixed(0) : 0}%`}
              tone={total > 0 && billable / total > 0.55 ? 'positive' : 'caution'}
            />
            <StatTile
              label="Awaiting approval"
              value={number(rows.filter((row) => row.status === 'submitted').length)}
              tone="caution"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'employee_id', label: 'Employee', type: 'select', lookup: 'employees', required: true },
        { name: 'period_start', label: 'Period start', type: 'date', required: true },
        { name: 'period_end', label: 'Period end', type: 'date', required: true },
        { name: 'total_hours', label: 'Total hours', type: 'number' },
        { name: 'billable_hours', label: 'Direct-service hours', type: 'number' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['open', 'submitted', 'approved', 'rejected', 'paid']),
        },
        { name: 'approved_by', label: 'Approved by', type: 'select', lookup: 'employees' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
      ]}
    />
  );
}
