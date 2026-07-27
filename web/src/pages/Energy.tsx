/**
 * Lumera Energy — the generation, consumption and carbon picture across the
 * clinic estate, plus the meters that feed it.
 */
import { Leaf, Sun, TrendingDown, Zap } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFetch } from '../lib/hooks';
import { compact, money, moneyCompact, number, percent } from '../lib/format';
import { StatTile } from '../components/StatTile';
import {
  Card,
  CardHeader,
  ErrorState,
  Meter,
  PageHeader,
  Skeleton,
} from '../components/ui';

interface EnergyAnalytics {
  bySite: {
    id: number;
    name: string;
    consumed: number;
    generated: number;
    cost_cents: number;
    co2e_kg: number;
    capacity_kw: number;
  }[];
  monthly: {
    month: string;
    consumed: number;
    generated: number;
    cost_cents: number;
    co2e_kg: number;
  }[];
}

const AXIS = { fontSize: 11, fill: 'rgb(var(--faint))' };

function ChartTooltip({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
  unit?: string;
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
            {number(Math.round(entry.value ?? 0))}
            {unit}
          </span>
        </p>
      ))}
    </div>
  );
}

export function EnergyPage() {
  const { data, loading, error, refresh } = useFetch<EnergyAnalytics>('/analytics/energy');

  if (error) return <ErrorState message={error} onRetry={refresh} />;

  const totals = (data?.bySite ?? []).reduce(
    (acc, site) => ({
      consumed: acc.consumed + site.consumed,
      generated: acc.generated + site.generated,
      cost: acc.cost + site.cost_cents,
      co2e: acc.co2e + site.co2e_kg,
      capacity: acc.capacity + site.capacity_kw,
    }),
    { consumed: 0, generated: 0, cost: 0, co2e: 0, capacity: 0 },
  );

  const selfSupplyPct = totals.consumed > 0 ? (totals.generated / totals.consumed) * 100 : 0;

  return (
    <>
      <PageHeader
        title="Energy"
        description="Consumption, on-site generation, utility spend and carbon across every Lumera site, over the trailing twelve months."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile
          label="Consumed"
          value={`${compact(totals.consumed)} kWh`}
          hint="Grid and gas, trailing 12 months"
          icon={Zap}
          tone="caution"
          loading={loading}
        />
        <StatTile
          label="Generated on site"
          value={`${compact(totals.generated)} kWh`}
          hint={`${totals.capacity.toFixed(1)} kW installed`}
          icon={Sun}
          tone="positive"
          loading={loading}
        />
        <StatTile
          label="Self-supply"
          value={percent(selfSupplyPct, 1)}
          hint="Share of consumption met on site"
          icon={TrendingDown}
          tone={selfSupplyPct > 25 ? 'positive' : 'info'}
          loading={loading}
        />
        <StatTile
          label="Net utility spend"
          value={moneyCompact(totals.cost)}
          hint="Net of generation credits"
          tone="info"
          loading={loading}
        />
        <StatTile
          label="Net carbon"
          value={`${compact(Math.round(totals.co2e))} kg`}
          hint="CO₂e, net of avoided emissions"
          icon={Leaf}
          tone="positive"
          loading={loading}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Consumption vs generation"
            description="Monthly, trailing two years"
          />
          <div className="mt-5 h-[260px]">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.monthly ?? []} margin={{ left: -8, right: 4, top: 4 }}>
                  <defs>
                    <linearGradient id="fill-consumed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--caution))" stopOpacity={0.26} />
                      <stop offset="100%" stopColor="rgb(var(--caution))" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="fill-generated" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--positive))" stopOpacity={0.30} />
                      <stop offset="100%" stopColor="rgb(var(--positive))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgb(var(--hairline))" vertical={false} />
                  <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} minTickGap={28} />
                  <YAxis
                    tick={AXIS}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tickFormatter={(value) => compact(Number(value))}
                  />
                  <Tooltip content={<ChartTooltip unit=" kWh" />} />
                  <Legend
                    iconType="circle"
                    iconSize={7}
                    wrapperStyle={{ fontSize: 11, color: 'rgb(var(--muted))' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="consumed"
                    name="Consumed"
                    stroke="rgb(var(--caution))"
                    strokeWidth={2}
                    fill="url(#fill-consumed)"
                  />
                  <Area
                    type="monotone"
                    dataKey="generated"
                    name="Generated"
                    stroke="rgb(var(--positive))"
                    strokeWidth={2}
                    fill="url(#fill-generated)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Utility spend" description="Monthly net cost" />
          <div className="mt-5 h-[260px]">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.monthly ?? []} margin={{ left: -6, right: 4, top: 4 }}>
                  <CartesianGrid stroke="rgb(var(--hairline))" vertical={false} />
                  <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} minTickGap={28} />
                  <YAxis
                    tick={AXIS}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tickFormatter={(value) => moneyCompact(Number(value))}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--surface-sunken))' }}
                    content={({ active, payload, label }) =>
                      active && payload?.length ? (
                        <div className="rounded-lg bg-surface-raised px-3 py-2 shadow-lg ring-1 ring-hairline">
                          <p className="mb-1 text-2xs font-medium text-faint">{label}</p>
                          <p className="tabular text-xs font-medium text-ink">
                            {money(Number(payload[0].value))}
                          </p>
                        </div>
                      ) : null
                    }
                  />
                  <Bar
                    dataKey="cost_cents"
                    name="Net cost"
                    fill="rgb(var(--brand-500))"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader
          title="By site"
          description="Where the energy goes, and how much of it Lumera makes itself"
        />
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-hairline">
                {['Site', 'Consumed', 'Generated', 'Self-supply', 'Installed', 'Net cost', 'CO₂e'].map(
                  (header, index) => (
                    <th
                      key={header}
                      className={`pb-2.5 text-2xs font-semibold uppercase tracking-wide text-muted ${
                        index === 0 ? 'text-left' : 'text-right'
                      }`}
                    >
                      {header}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 4 }, (_, index) => (
                  <tr key={index} className="border-b border-hairline last:border-0">
                    <td colSpan={7} className="py-3">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  </tr>
                ))}
              {(data?.bySite ?? []).map((site) => {
                const share = site.consumed > 0 ? (site.generated / site.consumed) * 100 : 0;
                return (
                  <tr key={site.id} className="border-b border-hairline last:border-0">
                    <td className="py-3 text-sm text-ink">{site.name}</td>
                    <td className="tabular py-3 text-right text-xs text-muted">
                      {compact(site.consumed)}
                    </td>
                    <td className="tabular py-3 text-right text-xs text-positive">
                      {site.generated > 0 ? compact(site.generated) : '—'}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      {share > 0 ? (
                        <div className="ml-auto w-24">
                          <p className="tabular text-xs text-ink">{percent(share, 1)}</p>
                          <Meter value={Math.min(share, 100)} tone="positive" className="mt-1" />
                        </div>
                      ) : (
                        <span className="text-xs text-faint">—</span>
                      )}
                    </td>
                    <td className="tabular py-3 text-right text-xs text-muted">
                      {site.capacity_kw > 0 ? `${site.capacity_kw.toFixed(1)} kW` : '—'}
                    </td>
                    <td className="tabular py-3 text-right text-xs text-ink">
                      {moneyCompact(site.cost_cents)}
                    </td>
                    <td className="tabular py-3 text-right text-xs text-muted">
                      {compact(Math.round(site.co2e_kg))} kg
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
