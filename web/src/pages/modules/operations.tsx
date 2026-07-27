/** Operations and finance modules: assets, inventory, locations, budgets, payables, expenses, POs, vendors. */
import { AlertTriangle, Boxes, Cpu, Package, Receipt, Wallet, Wrench } from 'lucide-react';
import { ResourcePage, StatRow, StatTile } from '../../components/ResourcePage';
import { enumOptions } from '../../components/FilterBar';
import { Badge, Meter, StatusBadge } from '../../components/ui';
import { useLookups } from '../../lib/hooks';
import { formatDate, humanize, money, moneyCompact, number, relativeDays } from '../../lib/format';
import type { Column } from '../../components/DataTable';

const ASSET_CATEGORIES = [
  'it_hardware','clinical_equipment','furniture','vehicle','facility','hvac','solar_pv','battery_storage','generator','ev_charger','network','other',
] as const;

const siteFilter = (locations: { id: number; name: string }[] | undefined) => ({
  key: 'location_id',
  label: 'Sites',
  allLabel: 'All sites',
  options: (locations ?? []).map((location) => ({ value: String(location.id), label: location.name })),
});

// -----------------------------------------------------------------------------

interface AssetRow {
  id: number;
  asset_tag: string;
  name: string;
  category: string;
  location_name: string | null;
  assigned_to_name: string | null;
  manufacturer: string | null;
  model: string | null;
  cost_cents: number;
  capacity_kw: number | null;
  next_service_on: string | null;
  days_until_service: number | null;
  status: string;
}

export function AssetsPage() {
  const lookups = useLookups();

  const columns: Column<AssetRow>[] = [
    {
      key: 'asset_tag',
      header: 'Asset',
      sortKey: 'asset_tag',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate font-mono text-2xs text-faint">
            {row.asset_tag} · {humanize(row.category)}
          </p>
        </div>
      ),
    },
    {
      key: 'location_name',
      header: 'Site',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.location_name ?? '—'}</p>
          <p className="truncate text-2xs text-faint">{row.assigned_to_name ?? 'Unassigned'}</p>
        </div>
      ),
    },
    {
      key: 'manufacturer',
      header: 'Make & model',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">
          {[row.manufacturer, row.model].filter(Boolean).join(' ') || '—'}
        </span>
      ),
    },
    {
      key: 'capacity_kw',
      header: 'Capacity',
      align: 'right',
      secondary: true,
      width: '96px',
      render: (row) =>
        row.capacity_kw ? (
          <span className="tabular text-xs text-ink">{row.capacity_kw} kW</span>
        ) : (
          <span className="text-xs text-faint">—</span>
        ),
    },
    {
      key: 'cost_cents',
      header: 'Cost',
      align: 'right',
      sortKey: 'cost_cents',
      width: '96px',
      render: (row) => <span className="tabular text-xs text-muted">{moneyCompact(row.cost_cents)}</span>,
    },
    {
      key: 'next_service_on',
      header: 'Next service',
      sortKey: 'next_service_on',
      width: '132px',
      render: (row) => {
        if (!row.next_service_on) return <span className="text-xs text-faint">—</span>;
        const days = row.days_until_service ?? 999;
        return (
          <span
            className={
              days < 0
                ? 'text-xs font-medium text-critical'
                : days <= 30
                  ? 'text-xs text-caution'
                  : 'text-xs text-muted'
            }
          >
            {relativeDays(row.next_service_on)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '116px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<AssetRow>
      title="Assets"
      singular="Asset"
      description="Clinical equipment, IT, vehicles, facility plant and the energy estate — with preventive maintenance due dates."
      endpoint="assets"
      module="assets"
      searchPlaceholder="Search asset, tag, serial…"
      defaultSort="asset_tag:asc"
      columns={columns}
      filters={[
        { key: 'category', label: 'Category', options: enumOptions(ASSET_CATEGORIES) },
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['in_service', 'in_repair', 'standby', 'retired', 'lost', 'disposed']),
        },
        siteFilter(lookups?.locations),
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching assets" value={number(page?.total)} icon={Cpu} />
            <StatTile
              label="Value on page"
              value={moneyCompact(rows.reduce((total, row) => total + row.cost_cents, 0))}
              tone="info"
            />
            <StatTile
              label="Service overdue"
              value={number(rows.filter((row) => (row.days_until_service ?? 999) < 0).length)}
              icon={Wrench}
              tone="critical"
            />
            <StatTile
              label="Generation capacity"
              value={`${rows.reduce((total, row) => total + (row.capacity_kw ?? 0), 0).toFixed(1)} kW`}
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'name', label: 'Name', type: 'text', required: true, wide: true, section: 'Asset' },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          required: true,
          options: enumOptions(ASSET_CATEGORIES),
          section: 'Asset',
        },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations', section: 'Asset' },
        { name: 'assigned_to', label: 'Assigned to', type: 'select', lookup: 'employees', section: 'Asset' },
        { name: 'manufacturer', label: 'Manufacturer', type: 'text', section: 'Asset' },
        { name: 'model', label: 'Model', type: 'text', section: 'Asset' },
        { name: 'serial_number', label: 'Serial number', type: 'text', section: 'Asset' },
        { name: 'capacity_kw', label: 'Capacity (kW)', type: 'number', hint: 'Solar, storage or generator rating', section: 'Asset' },
        { name: 'vendor_id', label: 'Vendor', type: 'select', lookup: 'vendors', section: 'Lifecycle' },
        { name: 'purchase_on', label: 'Purchased', type: 'date', section: 'Lifecycle' },
        { name: 'cost_cents', label: 'Cost', type: 'money', section: 'Lifecycle' },
        { name: 'useful_life_months', label: 'Useful life (months)', type: 'number', section: 'Lifecycle' },
        { name: 'warranty_expires_on', label: 'Warranty ends', type: 'date', section: 'Lifecycle' },
        { name: 'service_interval_days', label: 'Service interval (days)', type: 'number', section: 'Maintenance' },
        { name: 'last_service_on', label: 'Last serviced', type: 'date', section: 'Maintenance' },
        { name: 'next_service_on', label: 'Next service due', type: 'date', section: 'Maintenance' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['in_service', 'in_repair', 'standby', 'retired', 'lost', 'disposed']),
          section: 'Maintenance',
        },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Maintenance' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface InventoryRow {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  location_name: string | null;
  vendor_name: string | null;
  on_hand: number;
  reorder_point: number;
  unit_cost_cents: number;
  is_controlled: number;
  needs_reorder: number;
  status: string;
}

export function InventoryPage() {
  const lookups = useLookups();

  const columns: Column<InventoryRow>[] = [
    {
      key: 'name',
      header: 'Item',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.name}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.sku}</p>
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
      key: 'vendor_name',
      header: 'Vendor',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.vendor_name ?? '—'}</span>,
    },
    {
      key: 'on_hand',
      header: 'On hand',
      align: 'right',
      sortKey: 'on_hand',
      width: '150px',
      render: (row) => (
        <div>
          <p
            className={
              row.needs_reorder ? 'tabular text-xs font-medium text-critical' : 'tabular text-xs text-ink'
            }
          >
            {row.on_hand}
            <span className="text-faint"> / {row.reorder_point}</span>
          </p>
          <Meter
            value={row.on_hand}
            max={Math.max(row.reorder_point * 2, row.on_hand, 1)}
            tone={row.needs_reorder ? 'critical' : 'positive'}
            className="mt-1"
          />
        </div>
      ),
    },
    {
      key: 'unit_cost_cents',
      header: 'Unit cost',
      align: 'right',
      secondary: true,
      width: '96px',
      render: (row) => <span className="tabular text-xs text-muted">{money(row.unit_cost_cents, true)}</span>,
    },
    {
      key: 'flags',
      header: '',
      width: '110px',
      render: (row) =>
        row.is_controlled ? (
          <Badge tone="critical" dot={false}>
            Controlled
          </Badge>
        ) : null,
    },
  ];

  return (
    <ResourcePage<InventoryRow>
      title="Inventory"
      singular="Item"
      description="Clinical and operational supplies, with reorder points. Controlled items are flagged."
      endpoint="inventory"
      module="inventory"
      searchPlaceholder="Search item or SKU…"
      defaultSort="name:asc"
      columns={columns}
      filters={[siteFilter(lookups?.locations)]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching items" value={number(page?.total)} icon={Boxes} />
            <StatTile
              label="Below reorder point"
              value={number(rows.filter((row) => row.needs_reorder).length)}
              icon={AlertTriangle}
              tone="critical"
            />
            <StatTile
              label="Controlled items"
              value={number(rows.filter((row) => row.is_controlled).length)}
              tone="caution"
            />
            <StatTile
              label="Stock value on page"
              value={moneyCompact(
                rows.reduce((total, row) => total + row.on_hand * row.unit_cost_cents, 0),
              )}
              icon={Package}
              tone="info"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'sku', label: 'SKU', type: 'text', required: true },
        { name: 'name', label: 'Name', type: 'text', required: true },
        { name: 'category', label: 'Category', type: 'text' },
        { name: 'unit', label: 'Unit', type: 'text' },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations' },
        { name: 'vendor_id', label: 'Vendor', type: 'select', lookup: 'vendors' },
        { name: 'on_hand', label: 'On hand', type: 'number' },
        { name: 'reorder_point', label: 'Reorder point', type: 'number' },
        { name: 'reorder_qty', label: 'Reorder quantity', type: 'number' },
        { name: 'unit_cost_cents', label: 'Unit cost', type: 'money' },
        { name: 'is_controlled', label: 'Controlled', type: 'checkbox', hint: 'Controlled substance or restricted item' },
        { name: 'status', label: 'Status', type: 'select', options: enumOptions(['active', 'discontinued']) },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface LocationRow {
  id: number;
  code: string;
  name: string;
  type: string;
  city: string | null;
  county: string | null;
  phone: string | null;
  square_feet: number | null;
  place_of_service_code: string | null;
  status: string;
}

export function LocationsPage() {
  const columns: Column<LocationRow>[] = [
    {
      key: 'name',
      header: 'Location',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate font-mono text-2xs text-faint">
            {row.code} · {humanize(row.type)}
          </p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'Where',
      render: (row) => (
        <span className="text-xs text-muted">
          {[row.city, row.county && `${row.county} County`].filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.phone ?? '—'}</span>,
    },
    {
      key: 'place_of_service_code',
      header: 'POS',
      secondary: true,
      width: '72px',
      render: (row) => (
        <span className="font-mono text-2xs text-muted">{row.place_of_service_code ?? '—'}</span>
      ),
    },
    {
      key: 'square_feet',
      header: 'Sq ft',
      align: 'right',
      secondary: true,
      width: '90px',
      render: (row) => (
        <span className="tabular text-xs text-muted">
          {row.square_feet ? number(row.square_feet) : '—'}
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
    <ResourcePage<LocationRow>
      title="Locations"
      singular="Location"
      description="Clinics, the business support center, virtual care and energy sites."
      endpoint="locations"
      module="admin"
      searchPlaceholder="Search location…"
      defaultSort="name:asc"
      columns={columns}
      filters={[
        {
          key: 'type',
          label: 'Type',
          options: enumOptions(['clinic', 'admin', 'telehealth', 'community', 'energy_site', 'warehouse']),
        },
        { key: 'status', label: 'Status', options: enumOptions(['active', 'planned', 'closed']) },
      ]}
      fields={[
        { name: 'code', label: 'Code', type: 'text', required: true },
        { name: 'name', label: 'Name', type: 'text', required: true },
        {
          name: 'type',
          label: 'Type',
          type: 'select',
          required: true,
          options: enumOptions(['clinic', 'admin', 'telehealth', 'community', 'energy_site', 'warehouse']),
        },
        { name: 'place_of_service_code', label: 'CMS place of service', type: 'text' },
        { name: 'address1', label: 'Address', type: 'text', wide: true },
        { name: 'city', label: 'City', type: 'text' },
        { name: 'state', label: 'State', type: 'text' },
        { name: 'zip', label: 'ZIP', type: 'text' },
        { name: 'county', label: 'County', type: 'text' },
        { name: 'phone', label: 'Phone', type: 'text' },
        { name: 'npi', label: 'NPI', type: 'text' },
        { name: 'square_feet', label: 'Square feet', type: 'number' },
        { name: 'opened_on', label: 'Opened', type: 'date' },
        { name: 'status', label: 'Status', type: 'select', options: enumOptions(['active', 'planned', 'closed']) },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Finance
// -----------------------------------------------------------------------------

interface PayableRow {
  id: number;
  invoice_no: string;
  vendor_name: string | null;
  issue_date: string;
  due_date: string;
  amount_cents: number;
  paid_cents: number;
  balance_cents: number;
  days_overdue: number | null;
  status: string;
}

export function PayablesPage() {
  const columns: Column<PayableRow>[] = [
    {
      key: 'invoice_no',
      header: 'Invoice',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.vendor_name}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.invoice_no}</p>
        </div>
      ),
    },
    {
      key: 'issue_date',
      header: 'Issued',
      sortKey: 'issue_date',
      secondary: true,
      width: '120px',
      render: (row) => <span className="text-xs text-muted">{formatDate(row.issue_date)}</span>,
    },
    {
      key: 'due_date',
      header: 'Due',
      sortKey: 'due_date',
      width: '132px',
      render: (row) => {
        const overdue = (row.days_overdue ?? -1) > 0 && row.status !== 'paid';
        return (
          <span className={overdue ? 'text-xs font-medium text-critical' : 'text-xs text-muted'}>
            {relativeDays(row.due_date)}
          </span>
        );
      },
    },
    {
      key: 'amount_cents',
      header: 'Amount',
      align: 'right',
      sortKey: 'amount_cents',
      width: '104px',
      render: (row) => <span className="tabular text-xs text-ink">{money(row.amount_cents)}</span>,
    },
    {
      key: 'balance_cents',
      header: 'Balance',
      align: 'right',
      width: '104px',
      render: (row) => (
        <span
          className={
            row.balance_cents > 0 ? 'tabular text-xs font-medium text-ink' : 'tabular text-xs text-faint'
          }
        >
          {money(row.balance_cents)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '128px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<PayableRow>
      title="Payables"
      singular="Invoice"
      description="Vendor invoices, what is due when, and what is already overdue."
      endpoint="ap-invoices"
      module="finance"
      searchPlaceholder="Search invoice or vendor…"
      defaultSort="due_date:asc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['pending', 'approved', 'scheduled', 'paid', 'partially_paid', 'disputed', 'void']),
        },
      ]}
      stats={(page) => {
        const rows = page?.data ?? [];
        return (
          <StatRow>
            <StatTile label="Matching invoices" value={number(page?.total)} icon={Receipt} />
            <StatTile
              label="Outstanding on page"
              value={moneyCompact(rows.reduce((total, row) => total + row.balance_cents, 0))}
              icon={Wallet}
              tone="info"
            />
            <StatTile
              label="Overdue"
              value={number(
                rows.filter((row) => (row.days_overdue ?? -1) > 0 && row.status !== 'paid').length,
              )}
              tone="critical"
            />
            <StatTile
              label="Paid on page"
              value={number(rows.filter((row) => row.status === 'paid').length)}
              tone="positive"
            />
          </StatRow>
        );
      }}
      fields={[
        { name: 'vendor_id', label: 'Vendor', type: 'select', lookup: 'vendors', required: true },
        { name: 'invoice_no', label: 'Invoice number', type: 'text', required: true },
        { name: 'issue_date', label: 'Issue date', type: 'date', required: true },
        { name: 'due_date', label: 'Due date', type: 'date', required: true },
        { name: 'amount_cents', label: 'Amount', type: 'money', required: true },
        { name: 'paid_cents', label: 'Paid', type: 'money' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['pending', 'approved', 'scheduled', 'paid', 'partially_paid', 'disputed', 'void']),
        },
        { name: 'paid_on', label: 'Paid on', type: 'date' },
        { name: 'account_id', label: 'GL account', type: 'select', lookup: 'glAccounts' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface ExpenseRow {
  id: number;
  employee_name: string | null;
  incurred_on: string;
  category: string;
  description: string | null;
  amount_cents: number;
  miles: number | null;
  status: string;
}

export function ExpensesPage() {
  const columns: Column<ExpenseRow>[] = [
    {
      key: 'incurred_on',
      header: 'Date',
      sortKey: 'incurred_on',
      width: '120px',
      render: (row) => <span className="text-sm text-ink">{formatDate(row.incurred_on)}</span>,
    },
    {
      key: 'employee_name',
      header: 'Employee',
      render: (row) => <span className="text-sm text-ink">{row.employee_name}</span>,
    },
    {
      key: 'description',
      header: 'Description',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.description ?? '—'}</p>
          <p className="truncate text-2xs text-faint">
            {humanize(row.category)}
            {row.miles ? ` · ${row.miles} miles` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'amount_cents',
      header: 'Amount',
      align: 'right',
      sortKey: 'amount_cents',
      width: '104px',
      render: (row) => <span className="tabular text-sm text-ink">{money(row.amount_cents, true)}</span>,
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
    <ResourcePage<ExpenseRow>
      title="Expenses"
      singular="Expense"
      description="Staff reimbursements, including community-visit mileage."
      endpoint="expenses"
      module="finance"
      searchPlaceholder="Search description or employee…"
      defaultSort="incurred_on:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['draft', 'submitted', 'approved', 'rejected', 'reimbursed']),
        },
        {
          key: 'category',
          label: 'Category',
          options: enumOptions(['mileage', 'meals', 'lodging', 'training', 'supplies', 'licensure', 'other']),
        },
      ]}
      fields={[
        { name: 'employee_id', label: 'Employee', type: 'select', lookup: 'employees', required: true },
        { name: 'incurred_on', label: 'Date', type: 'date', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          required: true,
          options: enumOptions(['mileage', 'meals', 'lodging', 'training', 'supplies', 'licensure', 'other']),
        },
        { name: 'amount_cents', label: 'Amount', type: 'money', required: true },
        { name: 'miles', label: 'Miles', type: 'number' },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['draft', 'submitted', 'approved', 'rejected', 'reimbursed']),
        },
        { name: 'reimbursed_on', label: 'Reimbursed on', type: 'date' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface PurchaseOrderRow {
  id: number;
  po_no: string;
  vendor_name: string | null;
  location_name: string | null;
  requested_by_name: string | null;
  order_date: string;
  expected_on: string | null;
  total_cents: number;
  line_count: number;
  status: string;
}

export function PurchaseOrdersPage() {
  const columns: Column<PurchaseOrderRow>[] = [
    {
      key: 'po_no',
      header: 'PO',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-medium text-ink">{row.po_no}</p>
          <p className="truncate text-2xs text-faint">{formatDate(row.order_date)}</p>
        </div>
      ),
    },
    {
      key: 'vendor_name',
      header: 'Vendor',
      render: (row) => <span className="text-sm text-ink">{row.vendor_name}</span>,
    },
    {
      key: 'location_name',
      header: 'Site',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.location_name ?? '—'}</span>,
    },
    {
      key: 'requested_by_name',
      header: 'Requested by',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.requested_by_name ?? '—'}</span>,
    },
    {
      key: 'line_count',
      header: 'Lines',
      align: 'right',
      secondary: true,
      width: '72px',
      render: (row) => <span className="tabular text-xs text-muted">{row.line_count}</span>,
    },
    {
      key: 'total_cents',
      header: 'Total',
      align: 'right',
      sortKey: 'total_cents',
      width: '104px',
      render: (row) => <span className="tabular text-xs text-ink">{money(row.total_cents)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '148px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<PurchaseOrderRow>
      title="Purchase Orders"
      singular="Purchase order"
      description="Procurement from request through approval to receipt."
      endpoint="purchase-orders"
      module="procurement"
      searchPlaceholder="Search PO or vendor…"
      defaultSort="order_date:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions([
            'draft','pending_approval','approved','ordered','partially_received','received','cancelled','closed',
          ]),
        },
      ]}
      fields={[
        { name: 'vendor_id', label: 'Vendor', type: 'select', lookup: 'vendors', required: true },
        { name: 'order_date', label: 'Order date', type: 'date', required: true },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations' },
        { name: 'program_id', label: 'Program', type: 'select', lookup: 'programs' },
        { name: 'requested_by', label: 'Requested by', type: 'select', lookup: 'employees' },
        { name: 'approved_by', label: 'Approved by', type: 'select', lookup: 'employees' },
        { name: 'expected_on', label: 'Expected', type: 'date' },
        { name: 'received_on', label: 'Received', type: 'date' },
        { name: 'subtotal_cents', label: 'Subtotal', type: 'money' },
        { name: 'tax_cents', label: 'Tax', type: 'money' },
        { name: 'total_cents', label: 'Total', type: 'money' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions([
            'draft','pending_approval','approved','ordered','partially_received','received','cancelled','closed',
          ]),
        },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface VendorRow {
  id: number;
  name: string;
  category: string | null;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  payment_terms: string | null;
  w9_on_file: number;
  insurance_expires_on: string | null;
  rating: number | null;
  po_count: number;
  payable_cents: number;
  status: string;
}

export function VendorsPage() {
  const columns: Column<VendorRow>[] = [
    {
      key: 'name',
      header: 'Vendor',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate text-2xs text-faint">{humanize(row.category)}</p>
        </div>
      ),
    },
    {
      key: 'contact_name',
      header: 'Contact',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.contact_name ?? '—'}</p>
          <p className="truncate text-2xs text-faint">{row.phone ?? row.email ?? ''}</p>
        </div>
      ),
    },
    {
      key: 'po_count',
      header: 'POs',
      align: 'right',
      secondary: true,
      width: '72px',
      render: (row) => <span className="tabular text-xs text-muted">{row.po_count}</span>,
    },
    {
      key: 'payable_cents',
      header: 'Payable',
      align: 'right',
      width: '104px',
      render: (row) => (
        <span className="tabular text-xs text-ink">{moneyCompact(row.payable_cents)}</span>
      ),
    },
    {
      key: 'compliance',
      header: 'Compliance',
      secondary: true,
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.w9_on_file === 0 && (
            <Badge tone="caution" dot={false}>
              No W-9
            </Badge>
          )}
          {row.insurance_expires_on &&
            new Date(row.insurance_expires_on) < new Date() && (
              <Badge tone="critical" dot={false}>
                Insurance lapsed
              </Badge>
            )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '128px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<VendorRow>
      title="Vendors"
      singular="Vendor"
      description="Suppliers and service providers, their outstanding payables, and whether their paperwork is current."
      endpoint="vendors"
      module="vendors"
      searchPlaceholder="Search vendor or contact…"
      defaultSort="name:asc"
      columns={columns}
      filters={[
        {
          key: 'category',
          label: 'Category',
          options: enumOptions([
            'clinical_supplies','office','it','facilities','utilities','energy','professional_services','staffing','insurance','marketing','other',
          ]),
        },
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['active', 'pending_review', 'suspended', 'inactive']),
        },
      ]}
      fields={[
        { name: 'name', label: 'Name', type: 'text', required: true, wide: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          options: enumOptions([
            'clinical_supplies','office','it','facilities','utilities','energy','professional_services','staffing','insurance','marketing','other',
          ]),
        },
        { name: 'contact_name', label: 'Contact', type: 'text' },
        { name: 'email', label: 'Email', type: 'text' },
        { name: 'phone', label: 'Phone', type: 'text' },
        { name: 'address', label: 'Address', type: 'text', wide: true },
        { name: 'tax_id', label: 'Tax ID', type: 'text' },
        { name: 'payment_terms', label: 'Payment terms', type: 'text' },
        { name: 'insurance_expires_on', label: 'Insurance expires', type: 'date' },
        { name: 'rating', label: 'Rating (1–5)', type: 'number' },
        { name: 'w9_on_file', label: 'W-9', type: 'checkbox', hint: 'W-9 on file' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'pending_review', 'suspended', 'inactive']),
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------

interface BudgetRow {
  id: number;
  fiscal_year: number;
  period_month: number;
  program_name: string | null;
  account_code: string | null;
  account_name: string | null;
  budget_cents: number;
  actual_cents: number;
  variance_cents: number;
}

const MONTH_NAMES = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function BudgetsPage() {
  const lookups = useLookups();

  const columns: Column<BudgetRow>[] = [
    {
      key: 'period',
      header: 'Period',
      sortKey: 'period_month',
      width: '110px',
      render: (row) => (
        <span className="text-sm text-ink">
          {MONTH_NAMES[row.period_month]} {row.fiscal_year}
        </span>
      ),
    },
    {
      key: 'program_name',
      header: 'Program',
      render: (row) => <span className="text-sm text-ink">{row.program_name ?? '—'}</span>,
    },
    {
      key: 'account_name',
      header: 'Account',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.account_name ?? '—'}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.account_code}</p>
        </div>
      ),
    },
    {
      key: 'budget_cents',
      header: 'Budget',
      align: 'right',
      sortKey: 'budget_cents',
      width: '110px',
      render: (row) => <span className="tabular text-xs text-muted">{moneyCompact(row.budget_cents)}</span>,
    },
    {
      key: 'actual_cents',
      header: 'Actual',
      align: 'right',
      width: '110px',
      render: (row) => <span className="tabular text-xs text-ink">{moneyCompact(row.actual_cents)}</span>,
    },
    {
      key: 'variance_cents',
      header: 'Variance',
      align: 'right',
      width: '120px',
      render: (row) => {
        if (row.actual_cents === 0) return <span className="text-xs text-faint">—</span>;
        const over = row.variance_cents > 0;
        return (
          <span
            className={
              over ? 'tabular text-xs font-medium text-critical' : 'tabular text-xs text-positive'
            }
          >
            {over ? '+' : ''}
            {moneyCompact(row.variance_cents)}
          </span>
        );
      },
    },
  ];

  return (
    <ResourcePage<BudgetRow>
      title="Budgets"
      singular="Budget line"
      description="Budget against actual by program and account. Positive variance means over budget."
      endpoint="budgets"
      module="finance"
      searchPlaceholder="Search program or account…"
      defaultSort="period_month:asc"
      pageSize={50}
      columns={columns}
      filters={[
        {
          key: 'program_id',
          label: 'Programs',
          allLabel: 'All programs',
          options: (lookups?.programs ?? []).map((program) => ({
            value: String(program.id),
            label: program.name,
          })),
        },
        {
          key: 'period_month',
          label: 'Month',
          allLabel: 'All months',
          options: MONTH_NAMES.slice(1).map((name, index) => ({
            value: String(index + 1),
            label: name,
          })),
        },
      ]}
      fields={[
        { name: 'fiscal_year', label: 'Fiscal year', type: 'number', required: true },
        { name: 'period_month', label: 'Month (1–12)', type: 'number', required: true },
        { name: 'program_id', label: 'Program', type: 'select', lookup: 'programs' },
        { name: 'account_id', label: 'GL account', type: 'select', lookup: 'glAccounts' },
        { name: 'budget_cents', label: 'Budget', type: 'money' },
        { name: 'actual_cents', label: 'Actual', type: 'money' },
      ]}
    />
  );
}
