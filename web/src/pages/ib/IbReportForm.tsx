import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLookups } from '../../lib/hooks';
import { duration, humanize, money } from '../../lib/format';
import {
  Button,
  Checkbox,
  Field,
  InfoNote,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../components/ui';
import { ClientPicker } from '../../components/ClientPicker';
import {
  MODALITIES,
  NON_CLIENT_CATEGORIES,
  RISK_FLAGS,
  SERVICE_CATEGORIES,
  type IbReport,
} from './types';

type FormState = Record<string, string | boolean | number | null>;

/** Difference in whole minutes between two `HH:MM` times, or null. */
function minutesBetween(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [startHour, startMinute] = start.split(':').map(Number);
  const [endHour, endMinute] = end.split(':').map(Number);
  if ([startHour, startMinute, endHour, endMinute].some(Number.isNaN)) return null;
  const minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  return minutes > 0 ? minutes : null;
}

/**
 * Create / edit form for a service report.
 *
 * The form mirrors how the work is actually recorded: who and when, what was
 * delivered, the narrative, then risk and follow-up. Duration derives from the
 * start and end times so the two can never disagree on submission.
 */
export function IbReportForm({
  report,
  onClose,
  onSaved,
}: {
  report?: IbReport;
  onClose: () => void;
  onSaved: (report: IbReport) => void;
}) {
  const lookups = useLookups();
  const { session } = useAuth();
  const editing = Boolean(report);

  const [form, setForm] = useState<FormState>(() => ({
    log_date: report?.log_date ?? new Date().toISOString().slice(0, 10),
    ib_manager_id: report?.ib_manager_id ?? '',
    performed_by_id: report?.performed_by_id ?? '',
    care_team_id: report?.care_team_id ?? '',
    location_id: report?.location_id ?? '',
    client_id: report?.client_id ?? '',
    service_category: report?.service_category ?? 'case_management',
    service_code_id: report?.service_code_id ?? '',
    activity_summary: report?.activity_summary ?? '',
    modality: report?.modality ?? 'in_person',
    start_time: report?.start_time ?? '',
    end_time: report?.end_time ?? '',
    duration_minutes: report?.duration_minutes ?? 0,
    travel_miles: report?.travel_miles ?? 0,
    participants: report?.participants ?? '',
    collateral_contacts: report?.collateral_contacts ?? '',
    presenting_situation: report?.presenting_situation ?? '',
    interventions: report?.interventions ?? '',
    client_response: report?.client_response ?? '',
    next_steps: report?.next_steps ?? '',
    outcome_rating: report?.outcome_rating ?? '',
    risk_flag: report?.risk_flag ?? 'none',
    follow_up_required: report ? report.follow_up_required === 1 : false,
    follow_up_due_on: report?.follow_up_due_on ?? '',
    billable: report ? report.billable === 1 : true,
    signature_name: report?.signature_name ?? session?.user.displayName ?? '',
  }));

  const [clientName, setClientName] = useState(report?.client_name ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: string, value: string | boolean | number | null) =>
    setForm((current) => ({ ...current, [key]: value }));

  // Default the IB Manager to the signed-in user when they are one.
  useEffect(() => {
    if (form.ib_manager_id || !lookups || !session?.employee) return;
    const isManager = lookups.ibManagers.some((manager) => manager.id === session.employee!.id);
    if (isManager) set('ib_manager_id', session.employee.id);
  }, [lookups, session, form.ib_manager_id]);

  // Keep duration in step with the clock times.
  useEffect(() => {
    const derived = minutesBetween(String(form.start_time ?? ''), String(form.end_time ?? ''));
    if (derived !== null && derived !== form.duration_minutes) set('duration_minutes', derived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.start_time, form.end_time]);

  const isNonClient = NON_CLIENT_CATEGORIES.has(String(form.service_category));

  // Non-client activity can never be billed to a payer.
  useEffect(() => {
    if (isNonClient && form.billable) set('billable', false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNonClient]);

  const selectedCode = useMemo(
    () => lookups?.serviceCodes.find((code) => code.id === Number(form.service_code_id)),
    [lookups, form.service_code_id],
  );

  /** Live preview of what this report will be worth once approved. */
  const projection = useMemo(() => {
    if (!selectedCode || !form.billable) return null;
    const minutes = Number(form.duration_minutes) || 0;
    const units = Math.floor(minutes / (selectedCode.unit_minutes || 15));
    return { units, cents: units * selectedCode.default_rate_cents };
  }, [selectedCode, form.duration_minutes, form.billable]);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);

    // Empty strings must become nulls, not zeroes, for nullable foreign keys.
    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(form)) {
      if (value === '' || value === null) {
        payload[key] = null;
        continue;
      }
      payload[key] = value;
    }
    payload.duration_minutes = Number(form.duration_minutes) || 0;
    payload.travel_miles = Number(form.travel_miles) || 0;
    if (isNonClient) payload.client_id = null;

    try {
      const saved = editing
        ? await api.patch<IbReport>(`/ib-reports/${report!.id}`, payload)
        : await api.post<IbReport>('/ib-reports', payload);
      onSaved(saved);
    } catch (cause) {
      if (cause instanceof ApiError) {
        setErrors(cause.details ?? {});
        setFormError(cause.details ? 'Please correct the highlighted fields.' : cause.message);
      } else {
        setFormError('Could not save this report. Please try again.');
      }
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={editing ? `Edit ${report!.report_no}` : 'Log a service'}
      description="Record the service exactly as delivered. Submitting attests that this account is accurate and complete."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={() => void submit()}>
            {editing ? 'Save changes' : 'Create draft'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {formError && (
          <p role="alert" className="rounded-lg bg-critical/10 px-3 py-2 text-xs text-critical">
            {formError}
          </p>
        )}

        {/* Who, when, where */}
        <section>
          <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
            Service details
          </h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Date of service" required error={errors.log_date}>
              <Input
                type="date"
                value={String(form.log_date ?? '')}
                onChange={(event) => set('log_date', event.target.value)}
                invalid={Boolean(errors.log_date)}
              />
            </Field>

            <Field label="Responsible IB Manager" required error={errors.ib_manager_id}>
              <Select
                value={String(form.ib_manager_id ?? '')}
                onChange={(event) => set('ib_manager_id', event.target.value)}
                invalid={Boolean(errors.ib_manager_id)}
              >
                <option value="">Select…</option>
                {(lookups?.ibManagers ?? []).map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Delivered by" hint="Leave blank if the IB Manager delivered it">
              <Select
                value={String(form.performed_by_id ?? '')}
                onChange={(event) => set('performed_by_id', event.target.value)}
              >
                <option value="">Same as IB Manager</option>
                {(lookups?.employees ?? []).map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} — {employee.job_title}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Care team">
              <Select
                value={String(form.care_team_id ?? '')}
                onChange={(event) => set('care_team_id', event.target.value)}
              >
                <option value="">None</option>
                {(lookups?.careTeams ?? []).map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Location">
              <Select
                value={String(form.location_id ?? '')}
                onChange={(event) => set('location_id', event.target.value)}
              >
                <option value="">None</option>
                {(lookups?.locations ?? []).map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Modality" required>
              <Select
                value={String(form.modality ?? '')}
                onChange={(event) => set('modality', event.target.value)}
              >
                {MODALITIES.map((modality) => (
                  <option key={modality} value={modality}>
                    {humanize(modality)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>

        {/* What was delivered */}
        <section>
          <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
            Service and client
          </h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Service category" required error={errors.service_category}>
              <Select
                value={String(form.service_category ?? '')}
                onChange={(event) => set('service_category', event.target.value)}
              >
                {SERVICE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {humanize(category)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Client"
              required={!isNonClient}
              error={errors.client_id}
              hint={isNonClient ? 'Not applicable for internal activity' : undefined}
            >
              {isNonClient ? (
                <Input value="Non-client activity" disabled />
              ) : (
                <ClientPicker
                  value={Number(form.client_id) || null}
                  displayName={clientName}
                  onChange={(client) => {
                    set('client_id', client?.id ?? '');
                    setClientName(client?.name ?? '');
                  }}
                />
              )}
            </Field>

            <Field label="Service code" error={errors.service_code_id}>
              <Select
                value={String(form.service_code_id ?? '')}
                onChange={(event) => set('service_code_id', event.target.value)}
              >
                <option value="">None</option>
                {(lookups?.serviceCodes ?? []).map((code) => (
                  <option key={code.id} value={code.id}>
                    {code.code} — {code.description}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Billable"
              hint={isNonClient ? 'Internal activity is never billable' : undefined}
            >
              <div className="flex h-9 items-center">
                <Checkbox
                  checked={Boolean(form.billable)}
                  disabled={isNonClient}
                  onChange={(event) => set('billable', event.target.checked)}
                  label="Bill this service to the client's payer"
                />
              </div>
            </Field>
          </div>

          <Field
            label="Service summary"
            required
            className="mt-4"
            error={errors.activity_summary}
            hint="One or two sentences describing what this contact was."
          >
            <Textarea
              value={String(form.activity_summary ?? '')}
              onChange={(event) => set('activity_summary', event.target.value)}
              invalid={Boolean(errors.activity_summary)}
              placeholder="e.g. Monthly case management contact to review service plan progress and coordinate upcoming appointments."
              className="min-h-[64px]"
            />
          </Field>
        </section>

        {/* Time */}
        <section>
          <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
            Time and travel
          </h4>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Start time">
              <Input
                type="time"
                value={String(form.start_time ?? '')}
                onChange={(event) => set('start_time', event.target.value)}
              />
            </Field>
            <Field label="End time">
              <Input
                type="time"
                value={String(form.end_time ?? '')}
                onChange={(event) => set('end_time', event.target.value)}
              />
            </Field>
            <Field
              label="Duration (min)"
              required
              error={errors.duration_minutes}
              hint={form.start_time && form.end_time ? 'Derived from times' : undefined}
            >
              <Input
                type="number"
                min={0}
                max={1440}
                value={String(form.duration_minutes ?? 0)}
                onChange={(event) => set('duration_minutes', Number(event.target.value))}
                invalid={Boolean(errors.duration_minutes)}
              />
            </Field>
            <Field label="Travel miles">
              <Input
                type="number"
                min={0}
                step="0.1"
                value={String(form.travel_miles ?? 0)}
                onChange={(event) => set('travel_miles', Number(event.target.value))}
              />
            </Field>
          </div>

          {projection && (
            <div className="mt-3">
              <InfoNote tone="brand">
                At {duration(Number(form.duration_minutes))} against {selectedCode!.code} (
                {selectedCode!.unit_minutes}-minute units) this report is worth{' '}
                <strong>{projection.units} unit(s)</strong> —{' '}
                <strong>{money(projection.cents)}</strong> at the standard rate. The contracted payer
                rate is applied on save.
              </InfoNote>
            </div>
          )}
        </section>

        {/* Narrative */}
        <section>
          <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
            Clinical narrative
          </h4>
          <div className="space-y-4">
            <Field label="Presenting situation">
              <Textarea
                value={String(form.presenting_situation ?? '')}
                onChange={(event) => set('presenting_situation', event.target.value)}
                placeholder="What prompted this contact, and how did the client present?"
              />
            </Field>
            <Field
              label="Interventions delivered"
              hint="Be specific — this is what an auditor reads to justify the units billed."
            >
              <Textarea
                value={String(form.interventions ?? '')}
                onChange={(event) => set('interventions', event.target.value)}
                placeholder="What did you actually do during this contact?"
              />
            </Field>
            {!isNonClient && (
              <Field label="Client response">
                <Textarea
                  value={String(form.client_response ?? '')}
                  onChange={(event) => set('client_response', event.target.value)}
                  placeholder="How did the client engage and respond?"
                />
              </Field>
            )}
            <Field label="Next steps">
              <Textarea
                value={String(form.next_steps ?? '')}
                onChange={(event) => set('next_steps', event.target.value)}
                placeholder="What happens next, by when, and who owns it?"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Participants" hint="Everyone present, beyond you and the client">
                <Input
                  value={String(form.participants ?? '')}
                  onChange={(event) => set('participants', event.target.value)}
                  placeholder="e.g. Parent/guardian, school counsellor"
                />
              </Field>
              <Field label="Collateral contacts">
                <Input
                  value={String(form.collateral_contacts ?? '')}
                  onChange={(event) => set('collateral_contacts', event.target.value)}
                  placeholder="e.g. Primary care provider"
                />
              </Field>
            </div>
          </div>
        </section>

        {/* Risk and attestation */}
        <section>
          <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
            Risk, follow-up and attestation
          </h4>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Risk flag" required>
              <Select
                value={String(form.risk_flag ?? 'none')}
                onChange={(event) => set('risk_flag', event.target.value)}
              >
                {RISK_FLAGS.map((flag) => (
                  <option key={flag} value={flag}>
                    {humanize(flag)}
                  </option>
                ))}
              </Select>
            </Field>

            {!isNonClient && (
              <Field label="Outcome rating" hint="1 = no progress, 5 = goal met">
                <Select
                  value={String(form.outcome_rating ?? '')}
                  onChange={(event) => set('outcome_rating', event.target.value)}
                >
                  <option value="">Not rated</option>
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <option key={rating} value={rating}>
                      {rating}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <Field label="Follow-up due">
              <Input
                type="date"
                disabled={!form.follow_up_required}
                value={String(form.follow_up_due_on ?? '')}
                onChange={(event) => set('follow_up_due_on', event.target.value)}
              />
            </Field>
          </div>

          <div className="mt-4 space-y-3">
            <Checkbox
              checked={Boolean(form.follow_up_required)}
              onChange={(event) => {
                set('follow_up_required', event.target.checked);
                if (!event.target.checked) set('follow_up_due_on', '');
              }}
              label="A follow-up is required"
            />

            <Field
              label="Attestation signature"
              hint="Typing your name attests that this record is accurate and complete."
            >
              <Input
                value={String(form.signature_name ?? '')}
                onChange={(event) => set('signature_name', event.target.value)}
                placeholder="Type your full name"
              />
            </Field>
          </div>

          {Number(form.risk_flag === 'high' || form.risk_flag === 'imminent') === 1 && (
            <div className="mt-3">
              <InfoNote tone="critical">
                A high or imminent risk flag routes this report for priority review and appears on
                the Command Center. Confirm a safety plan is in place and the prescriber has been
                notified.
              </InfoNote>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
