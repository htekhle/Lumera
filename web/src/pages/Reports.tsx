/** Reports: AR ageing and workforce productivity — the two the leadership team asks for. */
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFetch } from '../lib/hooks';
import { duration, money, moneyCompact, number, percent } from '../lib/format';
import {
  Card,
  CardHeader,
  ErrorState,
  Meter,
  PageHeader,
  SegmentedControl,
  Skeleton,
  cx,
} from '../components/ui';
import { StatTile } from '../components/StatTile';

interface ArAging {
  buckets: { bucket: string; claims: number; balance_cents: number }[];
  byPayer: {
    payer_name: string;
    payer_type: string;
    claims: number;
    balance_cents: number;
    avg_age_days: number;
  }[];
  denials: { reason: string; claims: number; billed_cents: number }[];
}

interface Productivity {
  windowDays: number;
  rows: {
    id: number;
    name: string;
    job_title: string;
    discipline: string;
    billable_target_hours: number | null;
    fte: number;
    location_name: string | null;
    ib_minutes: number;
    encounter_minutes: number;
    charge_cents: number;
    no_shows: number;
  }[];
}

const AXIS = { fontSize: 11, fill: 'rgb(var(--faint))' };

/** Ageing buckets go green → red as the balance gets older. */
const BUCKET_COLOURS: Record<string, string> = {
  '0-30': 'rgb(var(--positive))',
  '31-60': 'rgb(var(--brand-500))',
  '61-90': 'rgb(var(--caution))',
  '91-120': 'rgb(var(--critical))',
  '120+': 'rgb(var(--critical))',
};

export function ReportsPage() {
  const [tab, setTab] = useState<'ar' | 'productivity'>('ar');
  const [days, setDays] = useState<'30' | '90' | '180'>('30');

  const ar = useFetch<ArAging>(tab === 'ar' ? '/analytics/ar-aging' : null);
  const productivity = useFetch<Productivity>(
    tab === 'productivity' ? `/analytics/productivity?days=${days}` : null,
  );

  const totalBalance = (ar.data?.buckets ?? []).reduce((sum, row) => sum + row.balance_cents, 0);
  const over90 = (ar.data?.buckets ?? [])
    .filter((row) => ['91-120', '120+'].includes(row.bucket))
    .reduce((sum, row) => sum + row.balance_cents, 0);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Revenue-cycle health and workforce productivity, computed live from the operational record."
        actions={
          <SegmentedControl
            value={tab}
            onChange={setTab}
            options={[
              { value: 'ar', label: 'AR ageing' },
              { value: 'productivity', label: 'Productivity' },
            ]}
          />
        }
      />

      {tab === 'ar' &&
        (ar.error ? (
          <ErrorState message={ar.error} onRetry={ar.refresh} />
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                label="Total AR"
                value={moneyCompact(totalBalance)}
                hint={`${number((ar.data?.buckets ?? []).reduce((sum, row) => sum + row.claims, 0))} open claims`}
                loading={ar.loading}
              />
              <StatTile
                label="Over 90 days"
                value={moneyCompact(over90)}
                hint={percent(totalBalance > 0 ? (over90 / totalBalance) * 100 : 0, 1) + ' of AR'}
                tone={totalBalance > 0 && over90 / totalBalance > 0.2 ? 'critical' : 'caution'}
                loading={ar.loading}
              />
              <StatTile
                label="Payers with balance"
                value={number(ar.data?.byPayer.length)}
                loading={ar.loading}
              />
              <StatTile
                label="Denied claims"
                value={number((ar.data?.denials ?? []).reduce((sum, row) => sum + row.claims, 0))}
                tone="critical"
                loading={ar.loading}
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader title="Ageing buckets" description="Outstanding balance by claim age" />
                <div className="mt-5 h-[240px]">
                  {ar.loading ? (
                    <Skeleton className="h-full w-full" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ar.data?.buckets ?? []} margin={{ left: -4, right: 4, top: 4 }}>
                        <CartesianGrid stroke="rgb(var(--hairline))" vertical={false} />
                        <XAxis dataKey="bucket" tick={AXIS} tickLine={false} axisLine={false} />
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
                                <p className="mb-1 text-2xs font-medium text-faint">{label} days</p>
                                <p className="tabular text-xs font-medium text-ink">
                                  {money(Number(payload[0].value))}
                                </p>
                                <p className="tabular text-2xs text-muted">
                                  {payload[0].payload.claims} claims
                                </p>
                              </div>
                            ) : null
                          }
                        />
                        <Bar dataKey="balance_cents" radius={[4, 4, 0, 0]}>
                          {(ar.data?.buckets ?? []).map((bucket) => (
                            <Cell key={bucket.bucket} fill={BUCKET_COLOURS[bucket.bucket]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>

              <Card>
                <CardHeader title="Top denial reasons" description="By number of claims" />
                <ul className="mt-5 space-y-3">
                  {ar.loading &&
                    Array.from({ length: 5 }, (_, index) => (
                      <Skeleton key={index} className="h-8 w-full" />
                    ))}
                  {(ar.data?.denials ?? []).map((denial) => {
                    const max = Math.max(...(ar.data?.denials ?? []).map((row) => row.claims), 1);
                    return (
                      <li key={denial.reason}>
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="min-w-0 truncate text-xs text-ink">{denial.reason}</p>
                          <p className="tabular shrink-0 text-xs text-muted">
                            {denial.claims} · {moneyCompact(denial.billed_cents)}
                          </p>
                        </div>
                        <Meter value={denial.claims} max={max} tone="critical" className="mt-1.5" />
                      </li>
                    );
                  })}
                  {!ar.loading && (ar.data?.denials.length ?? 0) === 0 && (
                    <li className="py-8 text-center text-xs text-muted">No denials on record.</li>
                  )}
                </ul>
              </Card>
            </div>

            <Card className="mt-5">
              <CardHeader title="Balance by payer" description="Who owes the most, and for how long" />
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-hairline">
                      {['Payer', 'Claims', 'Balance', 'Avg age'].map((header, index) => (
                        <th
                          key={header}
                          className={cx(
                            'pb-2.5 text-2xs font-semibold uppercase tracking-wide text-muted',
                            index === 0 ? 'text-left' : 'text-right',
                          )}
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(ar.data?.byPayer ?? []).map((payer) => (
                      <tr key={payer.payer_name} className="border-b border-hairline last:border-0">
                        <td className="py-3">
                          <p className="text-sm text-ink">{payer.payer_name}</p>
                          <p className="text-2xs capitalize text-faint">{payer.payer_type}</p>
                        </td>
                        <td className="tabular py-3 text-right text-xs text-muted">{payer.claims}</td>
                        <td className="tabular py-3 text-right text-xs font-medium text-ink">
                          {money(payer.balance_cents)}
                        </td>
                        <td
                          className={cx(
                            'tabular py-3 text-right text-xs',
                            payer.avg_age_days > 60 ? 'text-critical' : 'text-muted',
                          )}
                        >
                          {Math.round(payer.avg_age_days)}d
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        ))}

      {tab === 'productivity' &&
        (productivity.error ? (
          <ErrorState message={productivity.error} onRetry={productivity.refresh} />
        ) : (
          <>
            <div className="mb-4 flex justify-end">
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

            <Card padded={false}>
              <div className="border-b border-hairline px-5 py-4">
                <CardHeader
                  title="Direct-service productivity"
                  description="Service report and encounter minutes per clinician, against their weekly target"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-sunken/60">
                      {[
                        'Clinician',
                        'Site',
                        'Service log',
                        'Encounters',
                        'Total',
                        'vs target',
                        'Value',
                        'No-shows',
                      ].map((header, index) => (
                        <th
                          key={header}
                          className={cx(
                            'px-4 py-2.5 text-2xs font-semibold uppercase tracking-wide text-muted',
                            index === 0 || index === 1 ? 'text-left' : 'text-right',
                          )}
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {productivity.loading &&
                      Array.from({ length: 10 }, (_, index) => (
                        <tr key={index} className="border-b border-hairline">
                          <td colSpan={8} className="px-4 py-3">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        </tr>
                      ))}
                    {(productivity.data?.rows ?? []).map((row) => {
                      const total = row.ib_minutes + row.encounter_minutes;
                      // Weekly target scaled to the reporting window.
                      const targetMinutes =
                        (row.billable_target_hours ?? 0) * 60 * (Number(days) / 7);
                      const attainment = targetMinutes > 0 ? (total / targetMinutes) * 100 : null;
                      return (
                        <tr key={row.id} className="border-b border-hairline last:border-0">
                          <td className="px-4 py-3">
                            <p className="text-sm text-ink">{row.name}</p>
                            <p className="text-2xs text-faint">{row.job_title}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted">{row.location_name ?? '—'}</td>
                          <td className="tabular px-4 py-3 text-right text-xs text-muted">
                            {duration(row.ib_minutes)}
                          </td>
                          <td className="tabular px-4 py-3 text-right text-xs text-muted">
                            {duration(row.encounter_minutes)}
                          </td>
                          <td className="tabular px-4 py-3 text-right text-xs font-medium text-ink">
                            {duration(total)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {attainment === null ? (
                              <span className="text-xs text-faint">—</span>
                            ) : (
                              <div className="ml-auto w-20">
                                <p
                                  className={cx(
                                    'tabular text-xs',
                                    attainment >= 85
                                      ? 'text-positive'
                                      : attainment >= 60
                                        ? 'text-caution'
                                        : 'text-critical',
                                  )}
                                >
                                  {percent(attainment)}
                                </p>
                                <Meter
                                  value={Math.min(attainment, 100)}
                                  tone={
                                    attainment >= 85
                                      ? 'positive'
                                      : attainment >= 60
                                        ? 'caution'
                                        : 'critical'
                                  }
                                  className="mt-1"
                                />
                              </div>
                            )}
                          </td>
                          <td className="tabular px-4 py-3 text-right text-xs text-ink">
                            {moneyCompact(row.charge_cents)}
                          </td>
                          <td
                            className={cx(
                              'tabular px-4 py-3 text-right text-xs',
                              row.no_shows > 5 ? 'text-critical' : 'text-muted',
                            )}
                          >
                            {row.no_shows}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        ))}
    </>
  );
}
