/** A single client's 360° record: care team, coverage, clinical picture and service history. */
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  Phone,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { query, type Page } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { duration, formatDate, formatDateTime, humanize, money, relativeDays } from '../lib/format';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  DetailItem,
  ErrorState,
  Meter,
  Skeleton,
  StatusBadge,
} from '../components/ui';
import { StatTile } from '../components/StatTile';

interface Client {
  id: number;
  mrn: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  date_of_birth: string;
  age: number;
  pronouns: string | null;
  phone: string | null;
  email: string | null;
  address1: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  county: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  guardian_name: string | null;
  preferred_language: string | null;
  location_name: string | null;
  care_team_name: string | null;
  primary_clinician_name: string | null;
  case_manager_name: string | null;
  prescriber_name: string | null;
  primary_payer_name: string | null;
  referral_source: string | null;
  risk_level: string;
  status: string;
  consent_on_file: number;
  roi_on_file: number;
  intake_date: string | null;
  discharge_date: string | null;
  last_seen_on: string | null;
  service_report_count: number;
  notes: string | null;
}

export function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const client = useFetch<Client>(`/clients/${id}`);
  const diagnoses = useFetch<Page<{ id: number; icd10_code: string; description: string; rank: string; status: string }>>(
    `/diagnoses${query({ client_id: id, pageSize: 20 })}`,
  );
  const plans = useFetch<Page<{ id: number; version: number; effective_from: string; review_due_on: string | null; goal_count: number; status: string }>>(
    `/treatment-plans${query({ client_id: id, pageSize: 5 })}`,
  );
  const reports = useFetch<Page<{ id: number; report_no: string; log_date: string; service_category: string; duration_minutes: number; status: string; charge_cents: number; ib_manager_name: string | null }>>(
    `/ib-reports${query({ client_id: id, pageSize: 8, sort: 'log_date:desc' })}`,
  );
  const appointments = useFetch<Page<{ id: number; starts_at: string; clinician_name: string | null; service_description: string | null; status: string; modality: string }>>(
    `/appointments${query({ client_id: id, pageSize: 6, sort: 'starts_at:desc' })}`,
  );
  const coverage = useFetch<Page<{ id: number; payer_name: string; rank: string; member_id: string; copay_cents: number; status: string; effective_from: string | null }>>(
    `/client-insurance${query({ client_id: id, pageSize: 5 })}`,
  );

  if (client.error) return <ErrorState message={client.error} onRetry={client.refresh} />;

  const data = client.data;
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const fullName = `${data.first_name} ${data.last_name}`;

  return (
    <>
      <Link
        to="/clients"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Clients
      </Link>

      <div className="mt-3 mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={fullName} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{fullName}</h1>
              <StatusBadge status={data.status} />
              <Badge tone={data.risk_level === 'low' ? 'positive' : data.risk_level === 'moderate' ? 'caution' : 'critical'}>
                {humanize(data.risk_level)} risk
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted">
              <span className="font-mono">{data.mrn}</span> · {data.age} years ·{' '}
              {formatDate(data.date_of_birth)}
              {data.pronouns && ` · ${data.pronouns}`}
            </p>
          </div>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Service reports"
          value={data.service_report_count}
          hint="Logged by the pod"
          icon={ClipboardList}
          to={`/ib-reports?client_id=${data.id}`}
        />
        <StatTile
          label="Last seen"
          value={data.last_seen_on ? relativeDays(data.last_seen_on) : 'Never'}
          hint={data.last_seen_on ? formatDate(data.last_seen_on) : 'No encounter on record'}
          icon={Stethoscope}
          tone="info"
        />
        <StatTile
          label="In service since"
          value={data.intake_date ? formatDate(data.intake_date) : '—'}
          hint={data.intake_date ? relativeDays(data.intake_date) : undefined}
          icon={CalendarDays}
        />
        <StatTile
          label="Consent & ROI"
          value={`${data.consent_on_file ? '✓' : '✗'} / ${data.roi_on_file ? '✓' : '✗'}`}
          hint="Consent for treatment / release of information"
          icon={ShieldCheck}
          tone={data.consent_on_file && data.roi_on_file ? 'positive' : 'caution'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Clinical picture" />
            <div className="mt-4">
              <p className="text-2xs font-medium uppercase tracking-wide text-faint">Diagnoses</p>
              <ul className="mt-2 space-y-2">
                {(diagnoses.data?.data ?? []).map((diagnosis) => (
                  <li key={diagnosis.id} className="flex items-center gap-2.5">
                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-2xs text-muted">
                      {diagnosis.icd10_code}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">
                      {diagnosis.description}
                    </span>
                    <Badge tone={diagnosis.rank === 'primary' ? 'brand' : 'neutral'} dot={false}>
                      {humanize(diagnosis.rank)}
                    </Badge>
                  </li>
                ))}
                {(diagnoses.data?.data.length ?? 0) === 0 && !diagnoses.loading && (
                  <li className="text-sm italic text-faint">No diagnoses recorded.</li>
                )}
              </ul>
            </div>

            <div className="mt-5 border-t border-hairline pt-4">
              <p className="text-2xs font-medium uppercase tracking-wide text-faint">
                Treatment plans
              </p>
              <ul className="mt-2 space-y-2">
                {(plans.data?.data ?? []).map((plan) => (
                  <li
                    key={plan.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-ink">
                        Version {plan.version} · {plan.goal_count} goals
                      </p>
                      <p className="text-2xs text-faint">
                        Effective {formatDate(plan.effective_from)}
                        {plan.review_due_on && ` · review ${relativeDays(plan.review_due_on)}`}
                      </p>
                    </div>
                    <StatusBadge status={plan.status} />
                  </li>
                ))}
                {(plans.data?.data.length ?? 0) === 0 && !plans.loading && (
                  <li className="text-sm italic text-faint">No treatment plan on file.</li>
                )}
              </ul>
            </div>
          </Card>

          <Card padded={false}>
            <div className="border-b border-hairline px-5 py-4">
              <CardHeader
                title="Recent service reports"
                description="What the integrated pod has delivered"
                action={
                  <Link
                    to={`/ib-reports?client_id=${data.id}`}
                    className="text-xs font-medium text-brand-600 hover:underline"
                  >
                    View all
                  </Link>
                }
              />
            </div>
            <ul className="divide-y divide-hairline">
              {(reports.data?.data ?? []).map((report) => (
                <li key={report.id}>
                  <Link
                    to={`/ib-reports/${report.id}`}
                    className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-sunken"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">
                        {humanize(report.service_category)}
                      </p>
                      <p className="truncate font-mono text-2xs text-faint">
                        {report.report_no} · {formatDate(report.log_date)}
                        {report.ib_manager_name && ` · ${report.ib_manager_name}`}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-xs text-muted">
                      {duration(report.duration_minutes)}
                    </span>
                    <span className="tabular hidden w-20 shrink-0 text-right text-xs text-muted sm:block">
                      {money(report.charge_cents)}
                    </span>
                    <StatusBadge status={report.status} />
                  </Link>
                </li>
              ))}
              {(reports.data?.data.length ?? 0) === 0 && !reports.loading && (
                <li className="px-5 py-8 text-center text-sm text-faint">
                  No service reports logged for this client yet.
                </li>
              )}
            </ul>
          </Card>

          <Card padded={false}>
            <div className="border-b border-hairline px-5 py-4">
              <CardHeader title="Recent appointments" />
            </div>
            <ul className="divide-y divide-hairline">
              {(appointments.data?.data ?? []).map((appointment) => (
                <li key={appointment.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">
                      {appointment.service_description ?? 'Appointment'}
                    </p>
                    <p className="truncate text-2xs text-faint">
                      {formatDateTime(appointment.starts_at)} · {appointment.clinician_name} ·{' '}
                      {humanize(appointment.modality)}
                    </p>
                  </div>
                  <StatusBadge status={appointment.status} />
                </li>
              ))}
              {(appointments.data?.data.length ?? 0) === 0 && !appointments.loading && (
                <li className="px-5 py-8 text-center text-sm text-faint">No appointments on record.</li>
              )}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Care team" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Pod">{data.care_team_name}</DetailItem>
              <DetailItem label="Primary clinician">{data.primary_clinician_name}</DetailItem>
              <DetailItem label="Prescriber">{data.prescriber_name}</DetailItem>
              <DetailItem label="Case manager">{data.case_manager_name}</DetailItem>
              <DetailItem label="Home site">{data.location_name}</DetailItem>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Contact" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Phone">
                {data.phone && (
                  <span className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-faint" />
                    {data.phone}
                  </span>
                )}
              </DetailItem>
              <DetailItem label="Email">{data.email}</DetailItem>
              <DetailItem label="Address">
                {data.address1 && (
                  <>
                    {data.address1}
                    <br />
                    {[data.city, data.state, data.zip].filter(Boolean).join(', ')}
                    {data.county && <span className="block text-xs text-faint">{data.county} County</span>}
                  </>
                )}
              </DetailItem>
              <DetailItem label="Language">{data.preferred_language}</DetailItem>
              {data.guardian_name && <DetailItem label="Guardian">{data.guardian_name}</DetailItem>}
            </dl>
          </Card>

          <Card>
            <CardHeader title="Emergency contact" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Name">{data.emergency_contact_name}</DetailItem>
              <DetailItem label="Phone">{data.emergency_contact_phone}</DetailItem>
              <DetailItem label="Relationship">{data.emergency_contact_relation}</DetailItem>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Coverage" />
            <ul className="mt-4 space-y-3">
              {(coverage.data?.data ?? []).map((policy) => (
                <li key={policy.id} className="rounded-lg bg-surface-sunken p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-sm text-ink">{policy.payer_name}</p>
                    <StatusBadge status={policy.status} />
                  </div>
                  <p className="mt-1 font-mono text-2xs text-faint">
                    {humanize(policy.rank)} · {policy.member_id}
                  </p>
                  {policy.copay_cents > 0 && (
                    <p className="mt-0.5 text-2xs text-muted">
                      Copay {money(policy.copay_cents, true)}
                    </p>
                  )}
                </li>
              ))}
              {(coverage.data?.data.length ?? 0) === 0 && !coverage.loading && (
                <li className="text-sm italic text-faint">No coverage on file.</li>
              )}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Record" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Referral source">{data.referral_source}</DetailItem>
              <DetailItem label="Intake">{data.intake_date ? formatDate(data.intake_date) : null}</DetailItem>
              <DetailItem label="Discharge">
                {data.discharge_date ? formatDate(data.discharge_date) : null}
              </DetailItem>
            </dl>
            {data.notes && (
              <div className="mt-4 border-t border-hairline pt-4">
                <p className="text-2xs font-medium uppercase tracking-wide text-faint">Notes</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink">{data.notes}</p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
