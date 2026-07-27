/** Care-delivery modules: clients, scheduling, clinical, referrals, care teams. */
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, UserPlus, Users } from 'lucide-react';
import { ResourcePage, StatRow, StatTile } from '../../components/ResourcePage';
import { enumOptions } from '../../components/FilterBar';
import { Badge, StatusBadge } from '../../components/ui';
import { useLookups } from '../../lib/hooks';
import {
  formatDate,
  formatDateTime,
  formatTime,
  humanize,
  number,
  relativeDays,
} from '../../lib/format';
import type { Column } from '../../components/DataTable';

const lookupFilter = (
  key: string,
  label: string,
  items: { id: number; name: string }[] | undefined,
) => ({
  key,
  label,
  allLabel: `All ${label.toLowerCase()}`,
  options: (items ?? []).map((item) => ({ value: String(item.id), label: item.name })),
});

// -----------------------------------------------------------------------------
// Clients
// -----------------------------------------------------------------------------

interface ClientRow {
  id: number;
  mrn: string;
  first_name: string;
  last_name: string;
  age: number;
  phone: string | null;
  city: string | null;
  county: string | null;
  status: string;
  risk_level: string;
  care_team_name: string | null;
  primary_clinician_name: string | null;
  case_manager_name: string | null;
  primary_payer_name: string | null;
  last_seen_on: string | null;
  service_report_count: number;
  consent_on_file: number;
  intake_date: string | null;
}

export function ClientsPage() {
  const lookups = useLookups();
  const navigate = useNavigate();

  const columns: Column<ClientRow>[] = [
    {
      key: 'name',
      header: 'Client',
      sortKey: 'last_name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">
            {row.first_name} {row.last_name}
          </p>
          <p className="truncate font-mono text-2xs text-faint">
            {row.mrn} · {row.age} yrs
          </p>
        </div>
      ),
    },
    {
      key: 'care_team_name',
      header: 'Pod & team',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.care_team_name ?? '—'}</p>
          <p className="truncate text-2xs text-faint">{row.primary_clinician_name ?? 'Unassigned'}</p>
        </div>
      ),
    },
    {
      key: 'primary_payer_name',
      header: 'Payer',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.primary_payer_name ?? '—'}</span>,
    },
    {
      key: 'county',
      header: 'County',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.county ?? '—'}</span>,
    },
    {
      key: 'last_seen_on',
      header: 'Last seen',
      render: (row) => (
        <span className="text-xs text-muted">
          {row.last_seen_on ? relativeDays(row.last_seen_on) : '—'}
        </span>
      ),
    },
    {
      key: 'risk_level',
      header: 'Risk',
      sortKey: 'risk_level',
      width: '96px',
      render: (row) => <StatusBadge status={row.risk_level} />,
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '112px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.consent_on_file === 0 && row.status === 'active' && (
            <Badge tone="critical" dot={false} className="text-[10px]">
              No consent
            </Badge>
          )}
        </div>
      ),
    },
  ];

  return (
    <ResourcePage<ClientRow>
      title="Clients"
      singular="Client"
      description="Everyone Lumera serves, with their integrated care team, payer and current risk level."
      endpoint="clients"
      module="clients"
      searchPlaceholder="Search name, MRN, phone…"
      defaultSort="last_name:asc"
      columns={columns}
      onRowClick={(row) => navigate(`/clients/${row.id}`)}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['prospect', 'waitlist', 'active', 'on_hold', 'discharged', 'inactive']),
        },
        { key: 'risk_level', label: 'Risk', options: enumOptions(['low', 'moderate', 'high', 'critical']) },
        lookupFilter('care_team_id', 'Pods', lookups?.careTeams),
        lookupFilter('primary_location_id', 'Sites', lookups?.locations),
      ]}
      stats={(page) => (
        <StatRow>
          <StatTile label="Matching clients" value={number(page?.total)} icon={Users} />
          <StatTile
            label="High risk on page"
            value={number(page?.data.filter((row) => ['high', 'critical'].includes(row.risk_level)).length)}
            icon={AlertTriangle}
            tone="critical"
          />
          <StatTile
            label="Missing consent"
            value={number(page?.data.filter((row) => row.consent_on_file === 0).length)}
            tone="caution"
          />
          <StatTile
            label="Never seen"
            value={number(page?.data.filter((row) => !row.last_seen_on).length)}
            tone="neutral"
          />
        </StatRow>
      )}
      fields={[
        { name: 'first_name', label: 'First name', type: 'text', required: true, section: 'Identity' },
        { name: 'last_name', label: 'Last name', type: 'text', required: true, section: 'Identity' },
        { name: 'preferred_name', label: 'Preferred name', type: 'text', section: 'Identity' },
        { name: 'date_of_birth', label: 'Date of birth', type: 'date', required: true, section: 'Identity' },
        {
          name: 'sex_at_birth',
          label: 'Sex at birth',
          type: 'select',
          options: enumOptions(['female', 'male', 'intersex', 'undisclosed']),
          section: 'Identity',
        },
        { name: 'pronouns', label: 'Pronouns', type: 'text', section: 'Identity' },
        { name: 'phone', label: 'Phone', type: 'text', section: 'Contact' },
        { name: 'email', label: 'Email', type: 'text', section: 'Contact' },
        { name: 'address1', label: 'Address', type: 'text', wide: true, section: 'Contact' },
        { name: 'city', label: 'City', type: 'text', section: 'Contact' },
        { name: 'zip', label: 'ZIP', type: 'text', section: 'Contact' },
        { name: 'county', label: 'County', type: 'text', section: 'Contact' },
        { name: 'emergency_contact_name', label: 'Emergency contact', type: 'text', section: 'Contact' },
        { name: 'emergency_contact_phone', label: 'Emergency phone', type: 'text', section: 'Contact' },
        { name: 'primary_location_id', label: 'Primary site', type: 'select', lookup: 'locations', section: 'Care' },
        { name: 'care_team_id', label: 'Care team', type: 'select', lookup: 'careTeams', section: 'Care' },
        { name: 'primary_clinician_id', label: 'Primary clinician', type: 'select', lookup: 'employees', section: 'Care' },
        { name: 'case_manager_id', label: 'Case manager', type: 'select', lookup: 'employees', section: 'Care' },
        { name: 'prescriber_id', label: 'Prescriber', type: 'select', lookup: 'employees', section: 'Care' },
        {
          name: 'risk_level',
          label: 'Risk level',
          type: 'select',
          options: enumOptions(['low', 'moderate', 'high', 'critical']),
          section: 'Care',
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['prospect', 'waitlist', 'active', 'on_hold', 'discharged', 'inactive']),
          section: 'Care',
        },
        { name: 'intake_date', label: 'Intake date', type: 'date', section: 'Care' },
        { name: 'referral_source', label: 'Referral source', type: 'text', section: 'Care' },
        { name: 'consent_on_file', label: 'Consent', type: 'checkbox', hint: 'Consent for treatment on file', section: 'Compliance' },
        { name: 'roi_on_file', label: 'ROI', type: 'checkbox', hint: 'Release of information on file', section: 'Compliance' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Compliance' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Scheduling
// -----------------------------------------------------------------------------

interface AppointmentRow {
  id: number;
  starts_at: string;
  ends_at: string;
  client_name: string | null;
  client_mrn: string | null;
  clinician_name: string | null;
  location_name: string | null;
  service_code: string | null;
  service_description: string | null;
  modality: string;
  room: string | null;
  status: string;
}

export function SchedulingPage() {
  const lookups = useLookups();

  const columns: Column<AppointmentRow>[] = [
    {
      key: 'starts_at',
      header: 'When',
      sortKey: 'starts_at',
      width: '160px',
      render: (row) => (
        <div>
          <p className="text-sm text-ink">{formatDateTime(row.starts_at)}</p>
          <p className="text-2xs text-faint">{relativeDays(row.starts_at)}</p>
        </div>
      ),
    },
    {
      key: 'client_name',
      header: 'Client',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{row.client_name ?? '—'}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.client_mrn}</p>
        </div>
      ),
    },
    {
      key: 'clinician_name',
      header: 'Provider',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.clinician_name}</span>,
    },
    {
      key: 'service_code',
      header: 'Service',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-2xs text-ink">{row.service_code ?? '—'}</p>
          <p className="truncate text-2xs text-faint">{humanize(row.modality)}</p>
        </div>
      ),
    },
    {
      key: 'location_name',
      header: 'Where',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">
          {row.location_name}
          {row.room && <span className="text-faint"> · {row.room}</span>}
        </span>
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
    <ResourcePage<AppointmentRow>
      title="Scheduling"
      singular="Appointment"
      description="Every appointment across the clinics and virtual care, with attendance outcomes."
      endpoint="appointments"
      module="scheduling"
      searchPlaceholder="Search client or provider…"
      defaultSort="starts_at:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions([
            'scheduled','confirmed','checked_in','in_session','completed','no_show','cancelled','rescheduled',
          ]),
        },
        { key: 'modality', label: 'Modality', options: enumOptions(['in_person', 'telehealth', 'phone', 'community', 'home']) },
        lookupFilter('employee_id', 'Providers', lookups?.employees),
        lookupFilter('location_id', 'Sites', lookups?.locations),
      ]}
      stats={(page) => (
        <StatRow>
          <StatTile label="Matching appointments" value={number(page?.total)} icon={CalendarCheck} />
          <StatTile
            label="Completed on page"
            value={number(page?.data.filter((row) => row.status === 'completed').length)}
            tone="positive"
          />
          <StatTile
            label="No-shows on page"
            value={number(page?.data.filter((row) => row.status === 'no_show').length)}
            tone="critical"
          />
          <StatTile
            label="Telehealth on page"
            value={number(page?.data.filter((row) => row.modality === 'telehealth').length)}
            tone="info"
          />
        </StatRow>
      )}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', section: 'Appointment' },
        { name: 'employee_id', label: 'Provider', type: 'select', lookup: 'employees', required: true, section: 'Appointment' },
        { name: 'starts_at', label: 'Starts', type: 'datetime', required: true, section: 'Appointment' },
        { name: 'ends_at', label: 'Ends', type: 'datetime', required: true, section: 'Appointment' },
        { name: 'location_id', label: 'Location', type: 'select', lookup: 'locations', section: 'Appointment' },
        { name: 'service_code_id', label: 'Service code', type: 'select', lookup: 'serviceCodes', section: 'Appointment' },
        {
          name: 'modality',
          label: 'Modality',
          type: 'select',
          options: enumOptions(['in_person', 'telehealth', 'phone', 'community', 'home']),
          section: 'Appointment',
        },
        { name: 'room', label: 'Room', type: 'text', section: 'Appointment' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions([
            'scheduled','confirmed','checked_in','in_session','completed','no_show','cancelled','rescheduled',
          ]),
          section: 'Appointment',
        },
        { name: 'cancel_reason', label: 'Cancellation reason', type: 'text', section: 'Appointment' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Appointment' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Clinical notes
// -----------------------------------------------------------------------------

interface EncounterRow {
  id: number;
  encounter_date: string;
  client_name: string | null;
  client_mrn: string | null;
  clinician_name: string | null;
  service_code: string | null;
  duration_minutes: number;
  modality: string;
  note_status: string;
  risk_flag: string;
  signed_at: string | null;
}

export function EncountersPage() {
  const lookups = useLookups();

  const columns: Column<EncounterRow>[] = [
    {
      key: 'encounter_date',
      header: 'Date',
      sortKey: 'encounter_date',
      width: '128px',
      render: (row) => <span className="text-sm text-ink">{formatDate(row.encounter_date)}</span>,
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
      key: 'clinician_name',
      header: 'Clinician',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.clinician_name}</span>,
    },
    {
      key: 'service_code',
      header: 'Code',
      secondary: true,
      width: '90px',
      render: (row) => <span className="font-mono text-2xs text-muted">{row.service_code ?? '—'}</span>,
    },
    {
      key: 'duration_minutes',
      header: 'Minutes',
      align: 'right',
      sortKey: 'duration_minutes',
      width: '88px',
      render: (row) => <span className="tabular text-xs text-ink">{row.duration_minutes}</span>,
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
      key: 'note_status',
      header: 'Note',
      sortKey: 'note_status',
      width: '140px',
      render: (row) => <StatusBadge status={row.note_status} />,
    },
  ];

  return (
    <ResourcePage<EncounterRow>
      title="Clinical Notes"
      singular="Encounter"
      description="Documentation for every clinical encounter, and where each note sits in the signature chain."
      endpoint="encounters"
      module="clinical"
      searchPlaceholder="Search client or assessment…"
      defaultSort="encounter_date:desc"
      dateFilter
      columns={columns}
      filters={[
        {
          key: 'note_status',
          label: 'Note status',
          options: enumOptions([
            'draft','pending_signature','signed','cosign_required','cosigned','locked','voided',
          ]),
        },
        { key: 'risk_flag', label: 'Risk', options: enumOptions(['none', 'low', 'moderate', 'high', 'imminent']) },
        lookupFilter('employee_id', 'Clinicians', lookups?.employees),
        lookupFilter('location_id', 'Sites', lookups?.locations),
      ]}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', required: true, section: 'Encounter' },
        { name: 'employee_id', label: 'Clinician', type: 'select', lookup: 'employees', required: true, section: 'Encounter' },
        { name: 'encounter_date', label: 'Date', type: 'date', required: true, section: 'Encounter' },
        { name: 'service_code_id', label: 'Service code', type: 'select', lookup: 'serviceCodes', section: 'Encounter' },
        { name: 'start_time', label: 'Start', type: 'time', section: 'Encounter' },
        { name: 'end_time', label: 'End', type: 'time', section: 'Encounter' },
        { name: 'duration_minutes', label: 'Duration (min)', type: 'number', section: 'Encounter' },
        {
          name: 'modality',
          label: 'Modality',
          type: 'select',
          options: enumOptions(['in_person', 'telehealth', 'phone', 'community', 'home']),
          section: 'Encounter',
        },
        {
          name: 'note_template',
          label: 'Template',
          type: 'select',
          options: enumOptions(['soap', 'dap', 'birp', 'psych_eval', 'tcm', 'group', 'crisis']),
          section: 'Note',
        },
        {
          name: 'risk_flag',
          label: 'Risk flag',
          type: 'select',
          options: enumOptions(['none', 'low', 'moderate', 'high', 'imminent']),
          section: 'Note',
        },
        { name: 'subjective', label: 'Subjective', type: 'textarea', wide: true, section: 'Note' },
        { name: 'objective', label: 'Objective', type: 'textarea', wide: true, section: 'Note' },
        { name: 'assessment', label: 'Assessment', type: 'textarea', wide: true, section: 'Note' },
        { name: 'plan', label: 'Plan', type: 'textarea', wide: true, section: 'Note' },
        { name: 'mental_status', label: 'Mental status', type: 'textarea', wide: true, section: 'Note' },
        {
          name: 'note_status',
          label: 'Note status',
          type: 'select',
          options: enumOptions([
            'draft','pending_signature','signed','cosign_required','cosigned','locked','voided',
          ]),
          section: 'Note',
        },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Treatment plans
// -----------------------------------------------------------------------------

interface PlanRow {
  id: number;
  client_name: string | null;
  client_mrn: string | null;
  author_name: string | null;
  version: number;
  effective_from: string;
  review_due_on: string | null;
  days_until_review: number | null;
  goal_count: number;
  status: string;
}

export function TreatmentPlansPage() {
  const columns: Column<PlanRow>[] = [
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
      key: 'version',
      header: 'Version',
      width: '80px',
      render: (row) => <span className="tabular text-xs text-muted">v{row.version}</span>,
    },
    {
      key: 'goal_count',
      header: 'Goals',
      align: 'right',
      width: '72px',
      render: (row) => <span className="tabular text-xs text-ink">{row.goal_count}</span>,
    },
    {
      key: 'author_name',
      header: 'Author',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.author_name ?? '—'}</span>,
    },
    {
      key: 'effective_from',
      header: 'Effective',
      secondary: true,
      sortKey: 'effective_from',
      render: (row) => <span className="text-xs text-muted">{formatDate(row.effective_from)}</span>,
    },
    {
      key: 'review_due_on',
      header: 'Review due',
      sortKey: 'review_due_on',
      render: (row) => {
        const overdue = (row.days_until_review ?? 999) < 0;
        const soon = (row.days_until_review ?? 999) <= 14;
        return (
          <span
            className={
              overdue ? 'text-xs font-medium text-critical' : soon ? 'text-xs text-caution' : 'text-xs text-muted'
            }
          >
            {row.review_due_on ? relativeDays(row.review_due_on) : '—'}
          </span>
        );
      },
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
    <ResourcePage<PlanRow>
      title="Treatment Plans"
      singular="Treatment plan"
      description="Active plans and their review dates. A plan past its review date cannot support billing."
      endpoint="treatment-plans"
      module="clinical"
      searchPlaceholder="Search client or summary…"
      defaultSort="review_due_on:asc"
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['draft', 'active', 'under_review', 'expired', 'superseded']),
        },
      ]}
      fields={[
        { name: 'client_id', label: 'Client', type: 'client', required: true, section: 'Plan' },
        { name: 'version', label: 'Version', type: 'number', section: 'Plan' },
        { name: 'effective_from', label: 'Effective from', type: 'date', required: true, section: 'Plan' },
        { name: 'review_due_on', label: 'Review due', type: 'date', section: 'Plan' },
        { name: 'authored_by', label: 'Author', type: 'select', lookup: 'employees', section: 'Plan' },
        { name: 'approved_by', label: 'Approved by', type: 'select', lookup: 'employees', section: 'Plan' },
        { name: 'client_signed_on', label: 'Client signed', type: 'date', section: 'Plan' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['draft', 'active', 'under_review', 'expired', 'superseded']),
          section: 'Plan',
        },
        { name: 'summary', label: 'Summary', type: 'textarea', wide: true, section: 'Plan' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Referrals
// -----------------------------------------------------------------------------

interface ReferralRow {
  id: number;
  referral_no: string;
  received_at: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  county: string | null;
  source_type: string;
  source_name: string | null;
  service_requested: string | null;
  urgency: string;
  assigned_to_name: string | null;
  status: string;
}

export function ReferralsPage() {
  const lookups = useLookups();

  const columns: Column<ReferralRow>[] = [
    {
      key: 'referral_no',
      header: 'Referral',
      width: '150px',
      render: (row) => (
        <div>
          <p className="font-mono text-xs text-ink">{row.referral_no}</p>
          <p className="mt-0.5 text-2xs text-faint">{relativeDays(row.received_at)}</p>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Person',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">
            {row.first_name} {row.last_name}
          </p>
          <p className="truncate text-2xs text-faint">
            {row.phone ?? 'No phone'} · {row.county ?? '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'source_type',
      header: 'Source',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{humanize(row.source_type)}</p>
          <p className="truncate text-2xs text-faint">{row.source_name ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'service_requested',
      header: 'Requested',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.service_requested ?? '—'}</span>,
    },
    {
      key: 'assigned_to_name',
      header: 'Owner',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">{row.assigned_to_name ?? 'Unassigned'}</span>
      ),
    },
    {
      key: 'urgency',
      header: 'Urgency',
      sortKey: 'urgency',
      width: '96px',
      render: (row) =>
        row.urgency === 'routine' ? (
          <span className="text-xs text-faint">Routine</span>
        ) : (
          <StatusBadge status={row.urgency} />
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      width: '116px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<ReferralRow>
      title="Referrals & Intake"
      singular="Referral"
      description="The access pipeline from first contact to admission. Referrals not contacted within 48 hours are the ones to watch."
      endpoint="referrals"
      module="referrals"
      searchPlaceholder="Search name, source, phone…"
      defaultSort="received_at:desc"
      columns={columns}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: enumOptions(['new', 'contacted', 'scheduled', 'admitted', 'declined', 'lost', 'duplicate']),
        },
        { key: 'urgency', label: 'Urgency', options: enumOptions(['routine', 'urgent', 'emergent']) },
        {
          key: 'source_type',
          label: 'Source',
          options: enumOptions([
            'self','family','primary_care','hospital','school','court','dcbs','employer_eap','crisis_line','community_agency','other',
          ]),
        },
        lookupFilter('assigned_to', 'Owners', lookups?.employees),
      ]}
      stats={(page) => (
        <StatRow>
          <StatTile label="Matching referrals" value={number(page?.total)} icon={UserPlus} />
          <StatTile
            label="Awaiting contact"
            value={number(page?.data.filter((row) => row.status === 'new').length)}
            tone="caution"
          />
          <StatTile
            label="Urgent or emergent"
            value={number(page?.data.filter((row) => row.urgency !== 'routine').length)}
            tone="critical"
          />
          <StatTile
            label="Admitted on page"
            value={number(page?.data.filter((row) => row.status === 'admitted').length)}
            tone="positive"
          />
        </StatRow>
      )}
      fields={[
        { name: 'first_name', label: 'First name', type: 'text', required: true, section: 'Person' },
        { name: 'last_name', label: 'Last name', type: 'text', required: true, section: 'Person' },
        { name: 'date_of_birth', label: 'Date of birth', type: 'date', section: 'Person' },
        { name: 'phone', label: 'Phone', type: 'text', section: 'Person' },
        { name: 'county', label: 'County', type: 'text', section: 'Person' },
        {
          name: 'source_type',
          label: 'Source type',
          type: 'select',
          required: true,
          options: enumOptions([
            'self','family','primary_care','hospital','school','court','dcbs','employer_eap','crisis_line','community_agency','other',
          ]),
          section: 'Referral',
        },
        { name: 'source_name', label: 'Source name', type: 'text', section: 'Referral' },
        { name: 'service_requested', label: 'Service requested', type: 'text', section: 'Referral' },
        {
          name: 'urgency',
          label: 'Urgency',
          type: 'select',
          options: enumOptions(['routine', 'urgent', 'emergent']),
          section: 'Referral',
        },
        { name: 'assigned_to', label: 'Assigned to', type: 'select', lookup: 'employees', section: 'Referral' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['new', 'contacted', 'scheduled', 'admitted', 'declined', 'lost', 'duplicate']),
          section: 'Referral',
        },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true, section: 'Referral' },
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// Care teams
// -----------------------------------------------------------------------------

interface CareTeamRow {
  id: number;
  code: string;
  name: string;
  location_name: string | null;
  ib_manager_name: string | null;
  prescriber_name: string | null;
  panel_size: number;
  panel_target: number;
  member_count: number;
  status: string;
}

export function CareTeamsPage() {
  const columns: Column<CareTeamRow>[] = [
    {
      key: 'name',
      header: 'Pod',
      sortKey: 'name',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.name}</p>
          <p className="truncate font-mono text-2xs text-faint">{row.code}</p>
        </div>
      ),
    },
    {
      key: 'ib_manager_name',
      header: 'IB Manager',
      render: (row) => <span className="text-xs text-ink">{row.ib_manager_name ?? '—'}</span>,
    },
    {
      key: 'prescriber_name',
      header: 'Prescriber',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.prescriber_name ?? '—'}</span>,
    },
    {
      key: 'location_name',
      header: 'Site',
      secondary: true,
      render: (row) => <span className="text-xs text-muted">{row.location_name ?? '—'}</span>,
    },
    {
      key: 'member_count',
      header: 'Members',
      align: 'right',
      width: '88px',
      render: (row) => <span className="tabular text-xs text-ink">{row.member_count}</span>,
    },
    {
      key: 'panel_size',
      header: 'Panel',
      align: 'right',
      width: '112px',
      render: (row) => {
        const ratio = row.panel_target > 0 ? row.panel_size / row.panel_target : 0;
        return (
          <span
            className={
              ratio > 0.95
                ? 'tabular text-xs font-medium text-critical'
                : ratio > 0.8
                  ? 'tabular text-xs text-caution'
                  : 'tabular text-xs text-ink'
            }
          >
            {row.panel_size} / {row.panel_target}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '104px',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <ResourcePage<CareTeamRow>
      title="Care Teams"
      singular="Care team"
      description="The integrated pods — prescriber, therapists and case managers under one IB Manager — and how loaded each one is."
      endpoint="care-teams"
      module="clients"
      searchPlaceholder="Search pod name or code…"
      defaultSort="name:asc"
      columns={columns}
      filters={[{ key: 'status', label: 'Status', options: enumOptions(['active', 'forming', 'retired']) }]}
      fields={[
        { name: 'code', label: 'Code', type: 'text', required: true },
        { name: 'name', label: 'Name', type: 'text', required: true },
        { name: 'location_id', label: 'Site', type: 'select', lookup: 'locations' },
        { name: 'ib_manager_id', label: 'IB Manager', type: 'select', lookup: 'employees' },
        { name: 'prescriber_id', label: 'Prescriber', type: 'select', lookup: 'employees' },
        { name: 'panel_target', label: 'Panel target', type: 'number' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: enumOptions(['active', 'forming', 'retired']),
        },
      ]}
    />
  );
}
