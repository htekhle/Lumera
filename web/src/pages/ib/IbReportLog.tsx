/**
 * IB Manager Service Report Log — the log view.
 *
 * This is the operational spine of the integrated-care model: every service a
 * pod delivers is logged, reviewed and released to billing from here.
 */
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCheck,
  ClipboardList,
  Clock,
  Download,
  Plus,
  Timer,
  Undo2,
  Users,
  Wallet,
} from 'lucide-react';
import { downloadCsv, query, type Page } from '../../lib/api';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useDebounced, useFetch, useLookups } from '../../lib/hooks';
import {
  duration,
  formatDate,
  humanize,
  money,
  moneyCompact,
  number,
} from '../../lib/format';
import { DataTable, type Column } from '../../components/DataTable';
import { FilterBar, enumOptions } from '../../components/FilterBar';
import { StatTile } from '../../components/StatTile';
import {
  Badge,
  Button,
  Field,
  Modal,
  PageHeader,
  StatusBadge,
  Textarea,
  useToast,
} from '../../components/ui';
import { IbReportForm } from './IbReportForm';
import type { IbReport, IbSummary } from './types';
import { SERVICE_CATEGORIES, REPORT_STATUSES, BILLING_STATUSES, MODALITIES } from './types';

export function IbReportLog() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { notify } = useToast();
  const lookups = useLookups();

  const [search, setSearch] = useState(params.get('q') ?? '');
  const debouncedSearch = useDebounced(search);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('log_date:desc');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [bulk, setBulk] = useState<{ action: string; label: string } | null>(null);
  const [bulkNote, setBulkNote] = useState('');
  const [working, setWorking] = useState(false);

  /** Filter state lives in the URL so a filtered log is a shareable link. */
  const filterValues = useMemo(() => {
    const values: Record<string, string> = {};
    for (const key of [
      'status',
      'billing_status',
      'service_category',
      'modality',
      'risk_flag',
      'ib_manager_id',
      'care_team_id',
      'location_id',
      'follow_up',
    ]) {
      values[key] = params.get(key) ?? 'all';
    }
    return values;
  }, [params]);

  const dateRange = {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setPage(1);
    setSelected(new Set());
  };

  const queryString = query({
    ...Object.fromEntries(Object.entries(filterValues).filter(([, value]) => value !== 'all')),
    from: dateRange.from,
    to: dateRange.to,
    q: debouncedSearch,
    sort,
    page,
    pageSize: 25,
  });

  const reports = useFetch<Page<IbReport>>(`/ib-reports${queryString}`);
  const summaryQuery = query({
    ...Object.fromEntries(Object.entries(filterValues).filter(([, value]) => value !== 'all')),
    from: dateRange.from,
    to: dateRange.to,
    q: debouncedSearch,
  });
  const summary = useFetch<IbSummary>(`/ib-reports/summary${summaryQuery}`);

  const totals = summary.data?.totals;

  const runBulk = async () => {
    if (!bulk) return;
    setWorking(true);
    try {
      const result = await api.post<{ applied: number; skipped: { id: number; reason: string }[] }>(
        '/ib-reports/bulk-transition',
        { ids: [...selected], action: bulk.action, notes: bulkNote || undefined },
      );
      notify(
        result.skipped.length > 0
          ? `${result.applied} report(s) updated · ${result.skipped.length} skipped`
          : `${result.applied} report(s) ${bulk.label.toLowerCase()}`,
        result.applied > 0 ? 'positive' : 'critical',
      );
      setSelected(new Set());
      setBulk(null);
      setBulkNote('');
      reports.refresh();
      summary.refresh();
    } catch (cause) {
      notify(cause instanceof ApiError ? cause.message : 'Bulk action failed', 'critical');
    } finally {
      setWorking(false);
    }
  };

  const columns: Column<IbReport>[] = [
    {
      key: 'report_no',
      header: 'Report',
      sortKey: 'report_no',
      width: '150px',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-mono text-xs font-medium text-ink">{row.report_no}</p>
          <p className="mt-0.5 text-2xs text-faint">{formatDate(row.log_date)}</p>
        </div>
      ),
    },
    {
      key: 'client',
      header: 'Client',
      render: (row) =>
        row.client_name ? (
          <div className="min-w-0">
            <p className="truncate text-sm text-ink">{row.client_name}</p>
            <p className="truncate font-mono text-2xs text-faint">{row.client_mrn}</p>
          </div>
        ) : (
          <span className="text-xs italic text-faint">Non-client activity</span>
        ),
    },
    {
      key: 'service_category',
      header: 'Service',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{humanize(row.service_category)}</p>
          <p className="truncate text-2xs text-faint">
            {row.service_code ?? '—'} · {humanize(row.modality)}
          </p>
        </div>
      ),
    },
    {
      key: 'ib_manager_name',
      header: 'IB Manager',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.ib_manager_name}</p>
          {row.performed_by_name && row.performed_by_name !== row.ib_manager_name && (
            <p className="truncate text-2xs text-faint">by {row.performed_by_name}</p>
          )}
        </div>
      ),
    },
    {
      key: 'duration_minutes',
      header: 'Time',
      align: 'right',
      sortKey: 'duration_minutes',
      width: '84px',
      render: (row) => (
        <span className="tabular text-xs text-ink">{duration(row.duration_minutes)}</span>
      ),
    },
    {
      key: 'risk_flag',
      header: 'Risk',
      width: '92px',
      render: (row) =>
        row.risk_flag === 'none' ? (
          <span className="text-xs text-faint">—</span>
        ) : (
          <StatusBadge status={row.risk_flag} />
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '128px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.follow_up_required === 1 && (
            <Badge tone="caution" dot={false} className="text-[10px]">
              Follow-up
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'charge_cents',
      header: 'Value',
      align: 'right',
      sortKey: 'charge_cents',
      width: '104px',
      render: (row) => (
        <div>
          <p className="tabular text-xs text-ink">
            {row.billable ? money(row.charge_cents) : <span className="text-faint">—</span>}
          </p>
          <p className="text-2xs text-faint">{humanize(row.billing_status)}</p>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="IB Manager Service Report Log"
        description="Every service delivered by an integrated behavioural pod — logged, reviewed, and released to billing. Nothing is deleted; corrections are made by voiding and re-logging."
        actions={
          <>
            {can('ib_reports', 'export') && (
              <Button
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() =>
                  downloadCsv(
                    `/ib-reports/export.csv${summaryQuery}`,
                    `ib-service-report-log-${new Date().toISOString().slice(0, 10)}.csv`,
                  ).catch(() => notify('Export failed', 'critical'))
                }
              >
                Export
              </Button>
            )}
            {can('ib_reports', 'write') && (
              <Button
                variant="primary"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setCreating(true)}
              >
                Log a service
              </Button>
            )}
          </>
        }
      />

      {/* Headline figures, filtered in step with the table below */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile
          label="Reports"
          value={number(totals?.reports)}
          hint={`${number(totals?.clients_served)} clients`}
          icon={ClipboardList}
          loading={summary.loading}
        />
        <StatTile
          label="Service time"
          value={duration(totals?.minutes)}
          hint={`${number(totals?.units)} billable units`}
          icon={Timer}
          tone="info"
          loading={summary.loading}
        />
        <StatTile
          label="Awaiting review"
          value={number(totals?.awaiting_review)}
          hint={`${number(totals?.drafts)} still in draft`}
          icon={Clock}
          tone={totals?.awaiting_review ? 'caution' : 'positive'}
          loading={summary.loading}
        />
        <StatTile
          label="Returned"
          value={number(totals?.returned)}
          hint="Sent back for correction"
          icon={Undo2}
          tone={totals?.returned ? 'caution' : 'neutral'}
          loading={summary.loading}
        />
        <StatTile
          label="High risk"
          value={number(totals?.high_risk)}
          hint={`${number(totals?.follow_ups)} follow-ups open`}
          icon={AlertTriangle}
          tone={totals?.high_risk ? 'critical' : 'positive'}
          loading={summary.loading}
        />
        <StatTile
          label="Service value"
          value={moneyCompact(totals?.charge_cents)}
          hint={`${number(totals?.unbilled)} unbilled`}
          icon={Wallet}
          tone="positive"
          loading={summary.loading}
        />
      </div>

      <FilterBar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Search reports, clients, MRN…"
        values={filterValues}
        onChange={setFilter}
        dateRange={dateRange}
        onDateRangeChange={(range) => {
          const next = new URLSearchParams(params);
          range.from ? next.set('from', range.from) : next.delete('from');
          range.to ? next.set('to', range.to) : next.delete('to');
          setParams(next, { replace: true });
          setPage(1);
        }}
        filters={[
          { key: 'status', label: 'Status', options: enumOptions(REPORT_STATUSES) },
          { key: 'service_category', label: 'Service', options: enumOptions(SERVICE_CATEGORIES) },
          { key: 'billing_status', label: 'Billing', options: enumOptions(BILLING_STATUSES) },
          { key: 'modality', label: 'Modality', options: enumOptions(MODALITIES) },
          {
            key: 'risk_flag',
            label: 'Risk',
            options: enumOptions(['none', 'low', 'moderate', 'high', 'imminent']),
          },
          {
            key: 'ib_manager_id',
            label: 'IB Manager',
            allLabel: 'All IB Managers',
            options: (lookups?.ibManagers ?? []).map((manager) => ({
              value: String(manager.id),
              label: manager.name,
            })),
          },
          {
            key: 'care_team_id',
            label: 'Pod',
            allLabel: 'All pods',
            options: (lookups?.careTeams ?? []).map((team) => ({
              value: String(team.id),
              label: team.name,
            })),
          },
        ]}
      />

      <DataTable
        columns={columns}
        page={reports.data}
        loading={reports.loading}
        error={reports.error}
        onRetry={reports.refresh}
        sort={sort}
        onSortChange={setSort}
        onPageChange={setPage}
        onRowClick={(row) => navigate(`/ib-reports/${row.id}`)}
        rowKey={(row) => row.id}
        selected={can('ib_reports', 'approve') ? selected : undefined}
        onSelectedChange={can('ib_reports', 'approve') ? setSelected : undefined}
        selectionKey={(row) => row.id}
        emptyTitle="No service reports match these filters"
        emptyDescription="Adjust the filters above, or log the first service for this period."
        bulkActions={
          <>
            <Button
              size="sm"
              variant="primary"
              icon={<CheckCheck className="h-3.5 w-3.5" />}
              onClick={() => setBulk({ action: 'approve', label: 'Approved' })}
            >
              Approve
            </Button>
            <Button
              size="sm"
              icon={<Undo2 className="h-3.5 w-3.5" />}
              onClick={() => setBulk({ action: 'return', label: 'Returned' })}
            >
              Return
            </Button>
          </>
        }
      />

      {creating && (
        <IbReportForm
          onClose={() => setCreating(false)}
          onSaved={(report) => {
            setCreating(false);
            notify(`Service report ${report.report_no} created`);
            navigate(`/ib-reports/${report.id}`);
          }}
        />
      )}

      <Modal
        open={bulk !== null}
        onClose={() => {
          setBulk(null);
          setBulkNote('');
        }}
        title={`${bulk?.action === 'approve' ? 'Approve' : 'Return'} ${selected.size} report${selected.size === 1 ? '' : 's'}`}
        description={
          bulk?.action === 'approve'
            ? 'Approved billable reports are released to the billing queue. Reports that cannot legally be approved are skipped and reported back.'
            : 'Returned reports go back to their author for correction. A reason is required.'
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setBulk(null)}>Cancel</Button>
            <Button
              variant={bulk?.action === 'approve' ? 'primary' : 'secondary'}
              loading={working}
              disabled={bulk?.action === 'return' && !bulkNote.trim()}
              onClick={() => void runBulk()}
            >
              {bulk?.action === 'approve' ? 'Approve reports' : 'Return reports'}
            </Button>
          </>
        }
      >
        <Field
          label={bulk?.action === 'return' ? 'Reason for return' : 'Note (optional)'}
          required={bulk?.action === 'return'}
          hint="Recorded against every report in this batch and visible in its history."
        >
          <Textarea
            value={bulkNote}
            onChange={(event) => setBulkNote(event.target.value)}
            placeholder={
              bulk?.action === 'return'
                ? 'Explain what needs correcting before these can be resubmitted…'
                : 'Add context for the audit trail…'
            }
          />
        </Field>
      </Modal>
    </>
  );
}
