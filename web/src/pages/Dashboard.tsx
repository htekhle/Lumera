import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ClipboardList,
  Info,
  Receipt,
  ShieldAlert,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import {
  compact,
  duration,
  formatDateShort,
  humanize,
  money,
  moneyCompact,
  number,
  percent,
} from '../lib/format';
import { StatTile } from '../components/StatTile';
import {
  Badge,
  Card,
  CardHeader,
  ErrorState,
  Meter,
  SegmentedControl,
  Skeleton,
  cx,
} from '../components/ui';

interface Dashboard {
  windowDays: number;
  clients: Record<string, number>;
  ibLog: Record<string, number>;
  revenue: Record<string, number>;
  scheduling: Record<string, number>;
  workforce: Record<string, number>;
  compliance: Record<string, number>;
  energy: Record<string, number>;
  serviceTrend: { date: string; reports: number; minutes: number; charge_cents: number }[];
  revenueTrend: { month: string; billed_cents: number; paid_cents: number }[];
  payerMix: { name: string; type: string; clients: number; billed_cents: number; paid_cents: number }[];
  teamLoad: {
    id: number;
    name: string;
    location_name: string;
    ib_manager_name: string;
    panel_target: number;
    panel_size: number;
    reports: number;
  }[];
  locationLoad: { id: number; name: string; active_clients: number; staff: number; appointments: number }[];
  attention: {
    severity: 'critical' | 'warning' | 'info';
    module: string;
    title: string;
    detail: string;
    count: number;
    link: string;
  }[];
}

/** Chart palette — brand first, then hues that stay distinct in both schemes. */
const SERIES = [
  'rgb(var(--brand-500))',
  'rgb(var(--accent))',
  'rgb(var(--info))',
  'rgb(var(--caution))',
  'rgb(var(--positive))',
  'rgb(var(--critical))',
  'rgb(var(--faint))',
];

const AXIS = { fontSize: 11, fill: 'rgb(var(--faint))' };

/** Recharts' default tooltip ignores our tokens, so we supply our own. */
function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
  formatter?: (value: number, name?: string) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-surface-raised px-3 py-2 shadow-lg ring-1 ring-hairline">
      {label && <p className="mb-1 text-2xs font-medium text-faint">{label}</p>}
      {payload.map((entry, index) => (
        <p key={index} className="flex items-center gap-1.5 text-xs text-ink">
          <span className="h-2 w-2 rounded-sm" style={{ background: entry.color }} />
          <span className="text-muted">{entry.name}</span>
          <span className="tabular ml-auto font-medium">
            {formatter ? formatter(entry.value ?? 0, entry.name) : number(entry.value)}
          </span>
        </p>
      ))}
    </div>
  );
}

export function Dashboard() {
  const { session, can } = useAuth();
  const [days, setDays] = useState<'30' | '90' | '180'>('30');
  const { data, loading, error, refresh } = useFetch<Dashboard>(`/analytics/dashboard?days=${days}`);

  if (error) return <ErrorState message={error} onRetry={refresh} />;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = session?.user.displayName.split(' ')[0] ?? '';

  const collectionRate =
    data && data.revenue.billed_cents > 0
      ? (data.revenue.paid_cents / data.revenue.billed_cents) * 100
      : 0;
  // Only appointments that have already happened can be kept or missed.
  const showRate =
    data && data.scheduling.resolved > 0
      ? (data.scheduling.completed / data.scheduling.resolved) * 100
      : 0;

  const severityStyles = {
    critical: 'bg-critical/10 text-critical ring-critical/20',
    warning: 'bg-caution/10 text-caution ring-caution/20',
    info: 'bg-info/10 text-info ring-info/20',
  } as const;

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Here is how Lumera Health &amp; Energy is running across the last {days} days.
          </p>
        </div>
        <SegmentedControl
          value={days}
          onChange={setDays}
          options={[
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: '180', label: '6 months' },
          ]}
        />
      </div>

      {/* Headline KPIs */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile
          label="Active clients"
          value={number(data?.clients.active)}
          hint={`${number(data?.clients.new_intakes)} new intakes`}
          icon={Users}
          to="/clients?status=active"
          loading={loading}
        />
        <StatTile
          label="Service reports"
          value={number(data?.ibLog.reports)}
          hint={duration(data?.ibLog.minutes)}
          icon={ClipboardList}
          tone="info"
          to="/ib-reports"
          loading={loading}
        />
        <StatTile
          label="Awaiting review"
          value={number(data?.ibLog.awaiting_review)}
          hint="Cannot bill until approved"
          icon={Activity}
          tone={data?.ibLog.awaiting_review ? 'caution' : 'positive'}
          to="/ib-reports?status=submitted,under_review"
          loading={loading}
        />
        <StatTile
          label="Collection rate"
          value={percent(collectionRate, 1)}
          hint={`${moneyCompact(data?.revenue.outstanding_cents)} outstanding`}
          icon={Receipt}
          tone={collectionRate > 70 ? 'positive' : 'caution'}
          to="/revenue/claims"
          loading={loading}
        />
        <StatTile
          label="Kept appointments"
          value={percent(showRate, 1)}
          hint={`${number(data?.scheduling.no_shows)} no-shows`}
          icon={CalendarDays}
          tone={showRate > 75 ? 'positive' : 'caution'}
          to="/scheduling"
          loading={loading}
        />
        <StatTile
          label="Credentials expiring"
          value={number(data?.compliance.credentials_expiring)}
          hint={`${number(data?.compliance.credentials_expired)} already expired`}
          icon={BadgeCheck}
          tone={data?.compliance.credentials_expired ? 'critical' : 'caution'}
          to="/workforce/credentials"
          loading={loading}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {/* Service volume */}
          <Card>
            <CardHeader
              title="Service delivery"
              description="Reports logged and direct-service time, by day"
              action={
                <Link
                  to="/ib-reports"
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                >
                  Open log <ArrowRight className="h-3 w-3" />
                </Link>
              }
            />
            <div className="mt-5 h-[240px]">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data?.serviceTrend ?? []} margin={{ left: -18, right: 4, top: 4 }}>
                    <defs>
                      <linearGradient id="fill-reports" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--brand-500))" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="rgb(var(--brand-500))" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgb(var(--hairline))" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={AXIS}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={40}
                      tickFormatter={formatDateShort}
                    />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} />
                    <Tooltip
                      content={<ChartTooltip />}
                      labelFormatter={(value) => formatDateShort(String(value))}
                    />
                    <Area
                      type="monotone"
                      dataKey="reports"
                      name="Reports"
                      stroke="rgb(var(--brand-500))"
                      strokeWidth={2}
                      fill="url(#fill-reports)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          {/* Revenue */}
          {can('rcm') && (
            <Card>
              <CardHeader
                title="Billed vs collected"
                description="Rolling twelve months"
                action={
                  <Link
                    to="/reports"
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    AR ageing <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <div className="mt-5 h-[220px]">
                {loading ? (
                  <Skeleton className="h-full w-full" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.revenueTrend ?? []} margin={{ left: -12, right: 4, top: 4 }}>
                      <CartesianGrid stroke="rgb(var(--hairline))" vertical={false} />
                      <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} />
                      <YAxis
                        tick={AXIS}
                        tickLine={false}
                        axisLine={false}
                        width={52}
                        tickFormatter={(value) => moneyCompact(Number(value))}
                      />
                      <Tooltip
                        content={<ChartTooltip formatter={(value) => money(value)} />}
                        cursor={{ fill: 'rgb(var(--surface-sunken))' }}
                      />
                      <Legend
                        iconType="circle"
                        iconSize={7}
                        wrapperStyle={{ fontSize: 11, color: 'rgb(var(--muted))' }}
                      />
                      <Bar dataKey="billed_cents" name="Billed" fill={SERIES[0]} radius={[3, 3, 0, 0]} />
                      <Bar dataKey="paid_cents" name="Collected" fill={SERIES[4]} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          )}

          {/* Pod load */}
          <Card>
            <CardHeader
              title="Integrated pod load"
              description="Panel size against target, and reports logged this period"
            />
            <div className="mt-4 space-y-4">
              {loading
                ? Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)
                : (data?.teamLoad ?? []).map((team) => {
                    const utilisation =
                      team.panel_target > 0 ? (team.panel_size / team.panel_target) * 100 : 0;
                    return (
                      <div key={team.id}>
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{team.name}</p>
                            <p className="truncate text-xs text-faint">
                              {team.ib_manager_name} · {team.location_name}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="tabular text-sm text-ink">
                              {team.panel_size}
                              <span className="text-faint"> / {team.panel_target}</span>
                            </p>
                            <p className="tabular text-2xs text-faint">{team.reports} reports</p>
                          </div>
                        </div>
                        <Meter
                          value={Math.min(utilisation, 100)}
                          tone={utilisation > 95 ? 'critical' : utilisation > 80 ? 'caution' : 'brand'}
                          className="mt-2"
                        />
                      </div>
                    );
                  })}
            </div>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            {can('rcm') && (
              <Card>
                <CardHeader title="Payer mix" description="By amount billed" />
                <div className="mt-4 h-[210px]">
                  {loading ? (
                    <Skeleton className="h-full w-full" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={(data?.payerMix ?? []).slice(0, 6)}
                          dataKey="billed_cents"
                          nameKey="name"
                          innerRadius={48}
                          outerRadius={78}
                          paddingAngle={2}
                          strokeWidth={0}
                        >
                          {(data?.payerMix ?? []).slice(0, 6).map((_, index) => (
                            <Cell key={index} fill={SERIES[index % SERIES.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip formatter={(value) => money(value)} />} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <ul className="mt-3 space-y-1.5">
                  {(data?.payerMix ?? []).slice(0, 5).map((payer, index) => (
                    <li key={payer.name} className="flex items-center gap-2 text-xs">
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ background: SERIES[index % SERIES.length] }}
                      />
                      <span className="min-w-0 flex-1 truncate text-muted">{payer.name}</span>
                      <span className="tabular shrink-0 text-ink">
                        {moneyCompact(payer.billed_cents)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card>
              <CardHeader title="Sites" description="Caseload and staffing by location" />
              <div className="mt-4 space-y-3">
                {loading
                  ? Array.from({ length: 4 }, (_, index) => (
                      <Skeleton key={index} className="h-9 w-full" />
                    ))
                  : (data?.locationLoad ?? []).map((location) => (
                      <div
                        key={location.id}
                        className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-3 py-2.5"
                      >
                        <p className="min-w-0 truncate text-sm text-ink">{location.name}</p>
                        <div className="flex shrink-0 items-center gap-4 text-xs">
                          <span className="tabular text-muted">
                            {location.active_clients}{' '}
                            <span className="text-faint">clients</span>
                          </span>
                          <span className="tabular text-muted">
                            {location.staff} <span className="text-faint">staff</span>
                          </span>
                        </div>
                      </div>
                    ))}
              </div>
            </Card>
          </div>
        </div>

        {/* Right rail: what needs attention */}
        <div className="space-y-5">
          <Card padded={false}>
            <div className="border-b border-hairline px-5 py-4">
              <CardHeader
                title="Needs attention"
                description="Ranked by urgency across every module"
              />
            </div>
            <ul className="divide-y divide-hairline">
              {loading &&
                Array.from({ length: 6 }, (_, index) => (
                  <li key={index} className="px-5 py-3.5">
                    <Skeleton className="h-10 w-full" />
                  </li>
                ))}
              {(data?.attention ?? []).map((item) => (
                <li key={item.title}>
                  <Link
                    to={item.link}
                    className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-surface-sunken"
                  >
                    <span
                      className={cx(
                        'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ring-1',
                        severityStyles[item.severity],
                      )}
                    >
                      {item.severity === 'critical' ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : item.severity === 'warning' ? (
                        <ShieldAlert className="h-3 w-3" />
                      ) : (
                        <Info className="h-3 w-3" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{item.title}</span>
                        <Badge tone={item.severity === 'critical' ? 'critical' : item.severity === 'warning' ? 'caution' : 'info'} dot={false}>
                          {item.count}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                        {item.detail}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
              {!loading && (data?.attention.length ?? 0) === 0 && (
                <li className="px-5 py-10 text-center">
                  <p className="text-sm font-medium text-ink">Everything is clear</p>
                  <p className="mt-1 text-xs text-muted">
                    No expiring credentials, open incidents or overdue reviews.
                  </p>
                </li>
              )}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Workforce" />
            <dl className="mt-4 grid grid-cols-2 gap-4">
              {[
                ['Headcount', number(data?.workforce.headcount)],
                ['Total FTE', (data?.workforce.fte ?? 0).toFixed(1)],
                ['Onboarding', number(data?.workforce.onboarding)],
                ['On leave', number(data?.workforce.on_leave)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-2xs uppercase tracking-wide text-faint">{label}</dt>
                  <dd className="tabular mt-1 text-lg font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {can('energy') && (
            <Card>
              <CardHeader
                title="Energy"
                description="Trailing twelve months"
                action={
                  <Link
                    to="/operations/energy"
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    Detail <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <dl className="mt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-xs text-muted">
                    <Zap className="h-3.5 w-3.5 text-caution" />
                    Consumed
                  </dt>
                  <dd className="tabular text-sm font-medium text-ink">
                    {compact(data?.energy.consumed)} kWh
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-xs text-muted">
                    <TrendingUp className="h-3.5 w-3.5 text-positive" />
                    Generated on site
                  </dt>
                  <dd className="tabular text-sm font-medium text-positive">
                    {compact(data?.energy.generated)} kWh
                  </dd>
                </div>
                <div className="flex items-center justify-between border-t border-hairline pt-3">
                  <dt className="text-xs text-muted">Net utility spend</dt>
                  <dd className="tabular text-sm font-medium text-ink">
                    {moneyCompact(data?.energy.cost_cents)}
                  </dd>
                </div>
              </dl>
              {(data?.energy.consumed ?? 0) > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-2xs text-faint">
                    <span>Self-generated share</span>
                    <span className="tabular">
                      {percent(
                        ((data?.energy.generated ?? 0) / (data?.energy.consumed || 1)) * 100,
                        1,
                      )}
                    </span>
                  </div>
                  <Meter
                    value={((data?.energy.generated ?? 0) / (data?.energy.consumed || 1)) * 100}
                    tone="positive"
                  />
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
