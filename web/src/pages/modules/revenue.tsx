/** Revenue-cycle modules: claims, payments, authorizations, payers, service codes. */
import { AlertOctagon, Banknote, FileWarning, Receipt } from 'lucide-react';
import { ResourcePage, StatRow, StatTile } from '../../components/ResourcePage';
import { enumOptions } from '../../components/FilterBar';
import { Badge, StatusBadge } from '../../components/ui';
import { useLookups } from '../../lib/hooks';
import { formatDate, humanize, money, moneyCompact, number, relativeDays } from '../../lib/format';
import type { Column } from '../../components/DataTable';

const CLAIM_STATUSES = [
  'draft','ready','submitted','accepted','rejected','paid','partially_paid','denied','appealed','written_off',
] as const;

const payerFilter = (payers: { id: number; name: string }[] | undefined) => ({
  key: 'payer_id',
  label: 'Payers',
  allLabel: 'All payers',
  options: (payers ?? []).map((payer) => ({ value: String(payer.id), label: payer.name })),
});

// -----------------------------------------------------------------------------

interface ClaimRow {
  id: number;
  claim_no: string;
  client_name: string | null;
  client_mrn: string | null;
  payer_name: string | null;
  payer_type: string | null;
  service_from: string;
  service_to: string;
  billed_cents: number;
  paid_cents: number;
  balance_cents: number;
  age_days: number | null;
  status: string;
  denial_code: string | null;
  denial_reason: string | null;
  submitted_on: string | null;
}

export function ClaimsPage() {
  const lookups = useLookups();

  const columns: Column<ClaimRow>[] = [
    {
      key: 'claim_no',
      header: 'Claim',
      sortKey: 'service_from',
      width: '158px',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink">{row.claim_no}</p>
          <p className="mt-0.5 text-2xs text-faint">
            {formatDate(row.service_from)} – {formatDate(row.service_to)}
          </p>
        </div>
      ),
    },
    {
      key: 'client_name',
      header: 'Client',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.client_name}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.client_mrn}</p>
        </div>
      ),
    },
    {
      key: 'payer_name',
      header: 'Payer',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.payer_name}</p>
          <p className="truncate text-2xs text-faint">{humanize(row.payer_type)}</p>
        </div>
      ),
    },
    {
      key: 'billed_cents',
      header: 'Billed',
      align: 'right',
      sortKey: 'billed_cents',
      width: '96px',
      render: (row) => <span className="tabular text-xs text-ink">{money(row.billed_cents)}</span>,
    },
    {
      key: 'paid_cents',
      header: 'Paid',
      align: 'right',
      sortKey: 'paid_cents',
      width: '96px',
      render: (row) => (
        <span className="tabular text-xs text-positive">{money(row.paid_cents)}</span>
      ),
    },
    {
      key: 'balance_cents',
      header: 'Balance',
      align: 'right',
      width: '108px',
      render: (row) => (
        <div>
          <p className="tabular text-xs text-ink">{money(row.balance_cents)}</p>
          {row.age_days !== null && row.balance_cents > 0 && (
            <p
              className={
                row.age_days > 90 ? 'tabular text-2xs text-critical' : 'tabular text-2xs text-faint'
              }
            >
              {row.age_days}d old
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '150px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.denial_code && (
            <span className="font-mono text-[10px] text-critical" title={row.denial_reason ?? ''}>
              {row.denial_code}
            </span>
          )}
        </div>
      ),
    },
  ];

  return (
    <ResourcePage<ClaimRow>
      title="Claims"
      singular="Claim"
      description="Every claim submitted, its ageing, and why the denied ones came back."
      endpoint="claims"
      module="rcm"
      searchPlaceholder="Search claim, client, denial reason…"
      defaultSort="service_from:desc"
      dateFilter
      columns={columns}
      filters={[
        { key: 'status', label: 'Status', options: enumOptions(CLAIM_STATUSES) },
        payerFilter(lookups?.payers),
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        const billed = rows.reduce((total, row) => total + row.billed_cents, 0);
        const paid = rows.reduce((total, row) => total + row.paid_cents, 0);
        return (
          <StatRow>
            <StatTile label="Matching claims" value={number(page?.total)} icon={Receipt} />
            <StatTile label="Billed on page" value={moneyCompact(billed)} icon={Banknote} tone="info" />
            <StatTile label="Collected on page" value={moneyCompact(paid)} tone="positive" />
            <StatTile
              label="Denied on page"
              value={number(rows.filter((row) => row.status === 'denied').length)}
              icon={AlertOctagon}
              tone="critical"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', required: true, section: 'Claim' },
        { name: 'payer_id', label: 'Payer', type: 'select', lookup: 'payers', required: true, section: 'Claim' },
        { name: 'service_from', label: 'Service from', type: 'date', required: true, section: 'Claim' },
        { name: 'service_to', label: 'Service to', type: 'date', required: true, section: 'Claim' },
        { name: 'billed_cents', label: 'Billed', type: 'money', section: 'Amounts' },
        { name: 'allowed_cents', label: 'Allowed', type: 'money', section: 'Amounts' },
        { name: 'paid_cents', label: 'Paid', type: 'money', section: 'Amounts' },
        { name: 'adjustment_cents', label: 'Adjustment', type: 'money', section: 'Amounts' },
        { name: 'status', label: 'Status', type: 'select', options: enumOptions(CLAIM_STATUSES), section: 'Disposition' },
        { name: 'submitted_on', label: 'Submitted', type: 'date', section: 'Disposition' },
        { name: 'paid_on', label: 'Paid on', type: 'date', section: 'Disposition' },
        { name: 'denial_code', label: 'Denial code', type: 'text', section: 'Disposition' },
        { name: 'denial_reason', label: 'Denial reason', type: 'textarea', wide: true, section: 'Disposition' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Disposition' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface PaymentRow {
  id: number;
  received_on: string;
  claim_no: string | null;
  client_name: string | null;
  payer_name: string | null;
  type: string;
  method: string | null;
  amount_cents: number;
  reference: string | null;
}

export function PaymentsPage() {
  const lookups = useLookups();

  const columns: Column<PaymentRow>[] = [
    {
      key: 'received_on',
      header: 'Received',
      sortKey: 'received_on',
      width: '128px',
      render: (row) => <span className="text-sm text-ink">{formatDate(row.received_on)}</span>,
    },
    {
      key: 'claim_no',
      header: 'Claim',
      width: '150px',
      render: (row) => (
        <span className="font-mono text-xs text-muted">{row.claim_no ?? '—'}</span>
      ),
    },
    {
      key: 'client_name',
      header: 'Client',
      render: (row) => <span className="text-sm text-ink">{row.client_name ?? '—'}</span>,
    },
    {
      key: 'payer_name',
      header: 'Payer',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.payer_name ?? '—'}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      width: '124px',
      render: (row) => (
        <div>
          <StatusBadge status={row.type === 'insurance' ? 'paid' : row.type} dot={false} />
          {row.method && <p className="mt-0.5 text-2xs uppercase text-faint">{row.method}</p>}
        </div>
      ),
    },
    {
      key: 'amount_cents',
      header: 'Amount',
      align: 'right',
      sortKey: 'amount_cents',
      width: '110px',
      render: (row) => (
        <span className="tabular text-sm font-medium text-positive">{money(row.amount_cents, true)}</span>
      ),
    },
  ];

  return (
    <ResourcePage<PaymentRow>
      title="Payments"
      singular="Payment"
      description="Remittances and patient payments posted against claims."
      endpoint="payments"
      module="rcm"
      searchPlaceholder="Search reference or claim…"
      defaultSort="received_on:desc"
      dateFilter
      columns={columns}
      filters={[
        { key: 'type', label: 'Type', options: enumOptions(['insurance', 'patient', 'adjustment', 'refund', 'grant']) },
        { key: 'method', label: 'Method', options: enumOptions(['eft', 'check', 'card', 'cash', 'era', 'writeoff']) },
        payerFilter(lookups?.payers),
      ]}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', section: 'Payment' },
        { name: 'payer_id', label: 'Payer', type: 'select', lookup: 'payers', section: 'Payment' },
        { name: 'received_on', label: 'Received on', type: 'date', required: true, section: 'Payment' },
        { name: 'amount_cents', label: 'Amount', type: 'money', required: true, section: 'Payment' },
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          options: enumOptions(['insurance', 'patient', 'adjustment', 'refund', 'grant']),
          section: 'Payment',
        },
        {
          name: 'method',
          label: 'Method',
          type: 'select',
          options: enumOptions(['eft', 'check', 'card', 'cash', 'era', 'writeoff']),
          section: 'Payment',
        },
        { name: 'reference', label: 'Reference', type: 'text', section: 'Payment' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Payment' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface AuthorizationRow {
  id: number;
  auth_number: string;
  client_name: string | null;
  client_mrn: string | null;
  payer_name: string | null;
  service_code: string | null;
  units_authorized: number;
  units_used: number;
  units_remaining: number;
  start_date: string;
  end_date: string;
  days_remaining: number | null;
  status: string;
}

export function AuthorizationsPage() {
  const lookups = useLookups();

  const columns: Column<AuthorizationRow>[] = [
    {
      key: 'auth_number',
      header: 'Authorization',
      width: '150px',
      render: (row) => (
        <div>
          <p className="font-mono text-xs text-ink">{row.auth_number}</p>
          <p className="mt-0.5 font-mono text-2xs text-faint">{row.service_code ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'client_name',
      header: 'Client',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.client_name}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.client_mrn}</p>
        </div>
      ),
    },
    {
      key: 'payer_name',
      header: 'Payer',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.payer_name}</span>,
    },
    {
      key: 'units',
      header: 'Units',
      align: 'right',
      sortKey: 'units_used',
      width: '130px',
      render: (row) => {
        const low = row.units_remaining <= 10;
        return (
          <div>
            <p className="tabular text-xs text-ink">
              {row.units_used} / {row.units_authorized}
            </p>
            <p className={low ? 'tabular text-2xs text-critical' : 'tabular text-2xs text-faint'}>
              {row.units_remaining} left
            </p>
          </div>
        );
      },
    },
    {
      key: 'end_date',
      header: 'Expires',
      sortKey: 'end_date',
      width: '128px',
      render: (row) => {
        const soon = (row.days_remaining ?? 999) <= 30;
        return (
          <span className={soon ? 'text-xs font-medium text-caution' : 'text-xs text-muted'}>
            {relativeDays(row.end_date)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '112px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<AuthorizationRow>
      title="Authorizations"
      singular="Authorization"
      description="Units authorised, used and remaining. An exhausted or expired authorization stops the service being billable."
      endpoint="authorizations"
      module="rcm"
      searchPlaceholder="Search auth number or client…"
      defaultSort="end_date:asc"
      columns={columns}
      filters={[
        { key: 'status', label: 'Status', options: enumOptions(['active', 'exhausted', 'expired', 'pending', 'denied']) },
        payerFilter(lookups?.payers),
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching authorizations" value={number(page?.total)} />
            <StatTile
              label="Nearly exhausted"
              value={number(rows.filter((row) => row.units_remaining <= 10).length)}
              tone="critical"
              icon={FileWarning}
            />
            <StatTile
              label="Expiring in 30 days"
              value={number(rows.filter((row) => (row.days_remaining ?? 999) <= 30).length)}
              tone="caution"
            />
            <StatTile
              label="Active"
              value={number(rows.filter((row) => row.status === 'active').length)}
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', required: true },
        { name: 'payer_id', label: 'Payer', type: 'select', lookup: 'payers', required: true },
        { name: 'auth_number', label: 'Authorization number', type: 'text', required: true },
        { name: 'service_code_id', label: 'Service code', type: 'select', lookup: 'serviceCodes' },
        { name: 'units_authorized', label: 'Units authorised', type: 'number', required: true },
        { name: 'units_used', label: 'Units used', type: 'number' },
        { name: 'start_date', label: 'Start date', type: 'date', required: true },
        { name: 'end_date', label: 'End date', type: 'date', required: true },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'exhausted', 'expired', 'pending', 'denied']),
        },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface PayerRow {
  id: number;
  name: string;
  type: string;
  plan_name: string | null;
  payer_code: string | null;
  avg_days_to_pay: number | null;
  timely_filing_days: number;
  requires_auth: number;
  covered_clients: number;
  outstanding_cents: number;
  contract_end: string | null;
  status: string;
}

export function PayersPage() {
  const columns: Column<PayerRow>[] = [
    {
      key: 'name',
      header: 'Payer',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate text-2xs text-faint">
            {humanize(row.type)}
            {row.plan_name && ` · ${row.plan_name}`}
          </p>
        </div>
      ),
    },
    {
      key: 'covered_clients',
      header: 'Clients',
      align: 'right',
      width: '88px',
      render: (row) => <span className="tabular text-xs text-ink">{number(row.covered_clients)}</span>,
    },
    {
      key: 'outstanding_cents',
      header: 'Outstanding',
      align: 'right',
      width: '120px',
      render: (row) => (
        <span className="tabular text-xs text-ink">{moneyCompact(row.outstanding_cents)}</span>
      ),
    },
    {
      key: 'avg_days_to_pay',
      header: 'Avg days to pay',
      align: 'right',
      sortKey: 'avg_days_to_pay',
      secondary: true,
      width: '128px',
      render: (row) => (
        <span
          className={
            (row.avg_days_to_pay ?? 0) > 32 ? 'tabular text-xs text-caution' : 'tabular text-xs text-muted'
          }
        >
          {row.avg_days_to_pay ?? '—'}
        </span>
      ),
    },
    {
      key: 'requires_auth',
      header: 'Auth',
      secondary: true,
      width: '92px',
      render: (row) =>
        row.requires_auth ? (
          <Badge tone="caution" dot={false}>
            Required
          </Badge>
        ) : (
          <span className="text-xs text-faint">—</span>
        ),
    },
    {
      key: 'contract_end',
      header: 'Contract ends',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">
          {row.contract_end ? relativeDays(row.contract_end) : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '104px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<PayerRow>
      title="Payers"
      singular="Payer"
      description="Contracted payers, how quickly each one pays, and what they owe."
      endpoint="payers"
      module="rcm"
      searchPlaceholder="Search payer or plan…"
      defaultSort="name:asc"
      columns={columns}
      filters={[
        {
          key: 'type',
          label: 'Type',
          options: enumOptions(['medicaid', 'medicare', 'commercial', 'eap', 'grant', 'self_pay']),
        },
        { key: 'status', label: 'Status', options: enumOptions(['active', 'pending', 'terminated']) },
      ]}
      fields={[
        { name: 'name', label: 'Name', type: 'text', required: true },
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          required: true,
          options: enumOptions(['medicaid', 'medicare', 'commercial', 'eap', 'grant', 'self_pay']),
        },
        { name: 'plan_name', label: 'Plan name', type: 'text' },
        { name: 'payer_code', label: 'Payer code', type: 'text' },
        { name: 'phone', label: 'Phone', type: 'text' },
        { name: 'portal_url', label: 'Portal URL', type: 'text' },
        { name: 'timely_filing_days', label: 'Timely filing (days)', type: 'number' },
        { name: 'avg_days_to_pay', label: 'Avg days to pay', type: 'number' },
        { name: 'contract_start', label: 'Contract start', type: 'date' },
        { name: 'contract_end', label: 'Contract end', type: 'date' },
        { name: 'requires_auth', label: 'Authorization', type: 'checkbox', hint: 'Requires prior authorization' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'pending', 'terminated']),
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface ServiceCodeRow {
  id: number;
  code: string;
  modifier: string | null;
  description: string;
  category: string;
  service_line: string;
  unit_minutes: number;
  default_rate_cents: number;
  requires_auth: number;
  telehealth_eligible: number;
  active: number;
}

export function ServiceCodesPage() {
  const columns: Column<ServiceCodeRow>[] = [
    {
      key: 'code',
      header: 'Code',
      sortKey: 'code',
      width: '110px',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-ink">
          {row.code}
          {row.modifier && <span className="text-faint">-{row.modifier}</span>}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.description}</p>
          <p className="truncate text-2xs text-faint">{humanize(row.category)}</p>
        </div>
      ),
    },
    {
      key: 'unit_minutes',
      header: 'Unit',
      align: 'right',
      secondary: true,
      width: '84px',
      render: (row) => <span className="tabular text-xs text-muted">{row.unit_minutes}m</span>,
    },
    {
      key: 'default_rate_cents',
      header: 'Rate',
      align: 'right',
      sortKey: 'default_rate_cents',
      width: '96px',
      render: (row) =>
        row.default_rate_cents > 0 ? (
          <span className="tabular text-xs text-ink">{money(row.default_rate_cents, true)}</span>
        ) : (
          <span className="text-xs text-faint">Non-billable</span>
        ),
    },
    {
      key: 'flags',
      header: 'Flags',
      secondary: true,
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.requires_auth === 1 && (
            <Badge tone="caution" dot={false}>
              Auth
            </Badge>
          )}
          {row.telehealth_eligible === 1 && (
            <Badge tone="info" dot={false}>
              Telehealth
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'active',
      header: 'Status',
      width: '96px',
      render: (row) => <StatusBadge status={row.active ? 'active' : 'inactive'} />,
    },
  ];

  return (
    <ResourcePage<ServiceCodeRow>
      title="Service Codes"
      singular="Service code"
      description="The CPT and HCPCS codes Lumera bills, their unit lengths and standard rates."
      endpoint="service-codes"
      module="rcm"
      searchPlaceholder="Search code or description…"
      defaultSort="code:asc"
      pageSize={50}
      columns={columns}
      filters={[
        {
          key: 'category',
          label: 'Category',
          options: enumOptions([
            'evaluation','psychotherapy','medication_management','case_management','group','crisis','peer_support','testing','screening','travel','non_billable',
          ]),
        },
      ]}
      fields={[
        { name: 'code', label: 'Code', type: 'text', required: true },
        { name: 'modifier', label: 'Modifier', type: 'text' },
        { name: 'description', label: 'Description', type: 'text', required: true, wide: true },
        { name: 'service_line', label: 'Service line', type: 'text', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          required: true,
          options: enumOptions([
            'evaluation','psychotherapy','medication_management','case_management','group','crisis','peer_support','testing','screening','travel','non_billable',
          ]),
        },
        { name: 'unit_minutes', label: 'Unit length (min)', type: 'number' },
        { name: 'default_rate_cents', label: 'Standard rate', type: 'money' },
        { name: 'requires_auth', label: 'Auth', type: 'checkbox', hint: 'Requires prior authorization' },
        { name: 'telehealth_eligible', label: 'Telehealth', type: 'checkbox', hint: 'Eligible for telehealth' },
        { name: 'active', label: 'Active', type: 'checkbox', hint: 'Available for billing' },
      ]}
    />
  );
}
