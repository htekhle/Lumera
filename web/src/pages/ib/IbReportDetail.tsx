import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileSignature,
  MapPin,
  Pencil,
  Receipt,
  Timer,
  Undo2,
  User,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import {
  duration,
  formatDate,
  formatDateTime,
  formatTime,
  humanize,
  money,
} from '../../lib/format';
import { toneFor } from '../../lib/status';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DetailItem,
  ErrorState,
  Field,
  InfoNote,
  Modal,
  Skeleton,
  StatusBadge,
  Textarea,
  cx,
  useToast,
} from '../../components/ui';
import { IbReportForm } from './IbReportForm';
import { REPORT_STATUSES, type IbReportAction, type IbReportDetail as Detail } from './types';

/** Visual progress through the review workflow. `returned` sits off the path. */
const WORKFLOW_PATH = ['draft', 'submitted', 'under_review', 'approved'] as const;

export function IbReportDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const report = useFetch<Detail>(`/ib-reports/${id}`);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<IbReportAction | null>(null);
  const [note, setNote] = useState('');
  const [signature, setSignature] = useState('');
  const [working, setWorking] = useState(false);

  const data = report.data;

  const runTransition = async () => {
    if (!pending) return;
    setWorking(true);
    try {
      await api.post(`/ib-reports/${id}/transition`, {
        action: pending.action,
        notes: note || undefined,
        signature_name: signature || undefined,
      });
      notify(`${pending.label}: ${data?.report_no}`);
      setPending(null);
      setNote('');
      setSignature('');
      report.refresh();
    } catch (cause) {
      notify(cause instanceof ApiError ? cause.message : 'Action failed', 'critical');
    } finally {
      setWorking(false);
    }
  };

  if (report.error) {
    return <ErrorState message={report.error} onRetry={report.refresh} />;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const pathIndex = WORKFLOW_PATH.indexOf(data.status as (typeof WORKFLOW_PATH)[number]);
  const isTerminal = data.status === 'void';

  const actionIcon = (action: string) => {
    if (action === 'approve') return <CheckCircle2 className="h-3.5 w-3.5" />;
    if (action === 'return') return <Undo2 className="h-3.5 w-3.5" />;
    if (action === 'void') return <Ban className="h-3.5 w-3.5" />;
    if (action === 'submit') return <FileSignature className="h-3.5 w-3.5" />;
    return <ChevronRight className="h-3.5 w-3.5" />;
  };

  return (
    <>
      {/* Breadcrumb + title */}
      <div className="mb-5">
        <Link
          to="/ib-reports"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Service Report Log
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold tracking-tight text-ink">
                {data.report_no}
              </h1>
              <StatusBadge status={data.status} />
              {data.billable === 1 && <StatusBadge status={data.billing_status} />}
              {data.risk_flag !== 'none' && (
                <Badge tone={toneFor(data.risk_flag)}>{humanize(data.risk_flag)} risk</Badge>
              )}
            </div>
            <p className="mt-1.5 text-sm text-muted">
              {humanize(data.service_category)} · {formatDate(data.log_date)}
              {data.client_name && ` · ${data.client_name}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['draft', 'returned'].includes(data.status) && (
              <Button icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {data.availableActions.map((action) => (
              <Button
                key={action.action}
                variant={
                  action.action === 'approve'
                    ? 'primary'
                    : action.action === 'void'
                      ? 'danger'
                      : 'secondary'
                }
                icon={actionIcon(action.action)}
                onClick={() => {
                  setPending(action);
                  setNote('');
                  setSignature(data.signature_name ?? '');
                }}
              >
                {action.label.replace(/ for review| for correction| as draft/, '')}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Workflow progress */}
      {!isTerminal && (
        <Card className="mb-5" padded={false}>
          <div className="flex items-center gap-1 overflow-x-auto px-5 py-4">
            {WORKFLOW_PATH.map((step, index) => {
              const done = pathIndex >= index && pathIndex !== -1;
              const current = data.status === step;
              return (
                <div key={step} className="flex flex-1 items-center gap-1">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={cx(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold transition-colors',
                        current
                          ? 'bg-brand-500 text-white ring-4 ring-brand-500/20 dark:text-[rgb(var(--canvas))]'
                          : done
                            ? 'bg-brand-500/15 text-brand-600'
                            : 'bg-surface-sunken text-faint',
                      )}
                    >
                      {done && !current ? '✓' : index + 1}
                    </span>
                    <span
                      className={cx(
                        'truncate text-xs',
                        current ? 'font-medium text-ink' : done ? 'text-muted' : 'text-faint',
                      )}
                    >
                      {humanize(step)}
                    </span>
                  </div>
                  {index < WORKFLOW_PATH.length - 1 && (
                    <span
                      className={cx(
                        'h-px min-w-[16px] flex-1',
                        done && pathIndex > index ? 'bg-brand-500/40' : 'bg-hairline',
                      )}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {data.status === 'returned' && data.review_notes && (
            <div className="border-t border-hairline px-5 py-3.5">
              <InfoNote tone="caution">
                <span className="font-medium">Returned for correction:</span> {data.review_notes}
              </InfoNote>
            </div>
          )}
        </Card>
      )}

      {isTerminal && (
        <div className="mb-5">
          <InfoNote tone="neutral">
            <span className="font-medium">This report was voided</span>
            {data.voided_at && ` on ${formatDateTime(data.voided_at)}`}
            {data.void_reason && ` — ${data.void_reason}`}. It remains in the log so the record
            stays continuous, but carries no billing value.
          </InfoNote>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Service" />
            <dl className="mt-4 grid gap-5 sm:grid-cols-3">
              <DetailItem label="Category">{humanize(data.service_category)}</DetailItem>
              <DetailItem label="Modality">{humanize(data.modality)}</DetailItem>
              <DetailItem label="Service code">
                {data.service_code ? (
                  <span className="font-mono text-xs">{data.service_code}</span>
                ) : null}
              </DetailItem>
              <DetailItem label="Time">
                {data.start_time && data.end_time
                  ? `${formatTime(data.start_time)} – ${formatTime(data.end_time)}`
                  : null}
              </DetailItem>
              <DetailItem label="Duration">
                <span className="tabular">{duration(data.duration_minutes)}</span>
                {data.units > 0 && (
                  <span className="ml-1.5 text-xs text-faint">({data.units} units)</span>
                )}
              </DetailItem>
              <DetailItem label="Travel">
                {data.travel_miles > 0 ? `${data.travel_miles} miles` : null}
              </DetailItem>
            </dl>

            <div className="mt-5 border-t border-hairline pt-4">
              <p className="text-2xs font-medium uppercase tracking-wide text-faint">Summary</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink">{data.activity_summary}</p>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Clinical narrative"
              description="What an auditor reads to justify the units claimed."
            />
            <div className="mt-4 space-y-4">
              {(
                [
                  ['Presenting situation', data.presenting_situation],
                  ['Interventions delivered', data.interventions],
                  ['Client response', data.client_response],
                  ['Next steps', data.next_steps],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <p className="text-2xs font-medium uppercase tracking-wide text-faint">{label}</p>
                  {value ? (
                    <p className="mt-1 text-sm leading-relaxed text-ink">{value}</p>
                  ) : (
                    <p className="mt-1 text-sm italic text-faint">Not recorded</p>
                  )}
                </div>
              ))}

              {(data.participants || data.collateral_contacts) && (
                <dl className="grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
                  <DetailItem label="Participants">
                    {safeList(data.participants)}
                  </DetailItem>
                  <DetailItem label="Collateral contacts">
                    {data.collateral_contacts}
                  </DetailItem>
                </dl>
              )}
            </div>
          </Card>

          {data.goals.length > 0 && (
            <Card>
              <CardHeader title="Linked treatment goals" />
              <ul className="mt-4 space-y-3">
                {data.goals.map((goal) => (
                  <li key={goal.id} className="rounded-lg bg-surface-sunken p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm text-ink">{goal.goal}</p>
                      <StatusBadge status={goal.status} />
                    </div>
                    {goal.objective && <p className="mt-1 text-xs text-muted">{goal.objective}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Immutable history */}
          <Card>
            <CardHeader
              title="History"
              description="Every state change on this report, in order."
            />
            <ol className="mt-4 space-y-0">
              {data.events.map((event, index) => (
                <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
                  {index < data.events.length - 1 && (
                    <span className="absolute left-[7px] top-5 h-full w-px bg-hairline" />
                  )}
                  <span
                    className={cx(
                      'relative z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full ring-4 ring-surface',
                      event.to_status === 'approved'
                        ? 'bg-positive'
                        : event.to_status === 'returned'
                          ? 'bg-caution'
                          : event.to_status === 'void'
                            ? 'bg-faint'
                            : 'bg-brand-500',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      <span className="font-medium">{humanize(event.event)}</span>
                      {event.from_status && event.to_status !== event.from_status && (
                        <span className="text-muted">
                          {' '}
                          · {humanize(event.from_status)} → {humanize(event.to_status)}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-faint">
                      {event.actor_name ?? 'System'} · {formatDateTime(event.created_at)}
                    </p>
                    {event.notes && (
                      <p className="mt-1.5 rounded-md bg-surface-sunken px-2.5 py-1.5 text-xs text-muted">
                        {event.notes}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* Side column */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Attribution" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="IB Manager">
                <span className="flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-faint" />
                  {data.ib_manager_name}
                </span>
              </DetailItem>
              {data.performed_by_name && (
                <DetailItem label="Delivered by">{data.performed_by_name}</DetailItem>
              )}
              <DetailItem label="Care team">{data.care_team_name}</DetailItem>
              <DetailItem label="Location">
                {data.location_name && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-faint" />
                    {data.location_name}
                  </span>
                )}
              </DetailItem>
            </dl>
          </Card>

          {data.client_id && (
            <Card>
              <CardHeader
                title="Client"
                action={
                  <Link
                    to={`/clients/${data.client_id}`}
                    className="text-xs font-medium text-brand-600 hover:underline"
                  >
                    Open
                  </Link>
                }
              />
              <div className="mt-4">
                <p className="text-sm font-medium text-ink">{data.client_name}</p>
                <p className="mt-0.5 font-mono text-xs text-faint">{data.client_mrn}</p>
                {data.client_risk_level && (
                  <div className="mt-2.5">
                    <StatusBadge status={data.client_risk_level} />
                  </div>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Billing" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Billable">{data.billable ? 'Yes' : 'No'}</DetailItem>
              <DetailItem label="Status">
                <StatusBadge status={data.billing_status} />
              </DetailItem>
              <DetailItem label="Units">
                <span className="tabular">{data.units}</span>
              </DetailItem>
              <DetailItem label="Value">
                <span className="tabular font-medium">{money(data.charge_cents, true)}</span>
              </DetailItem>
              {data.claim_no && (
                <DetailItem label="Claim">
                  <span className="flex items-center gap-1.5 font-mono text-xs">
                    <Receipt className="h-3.5 w-3.5 text-faint" />
                    {data.claim_no}
                  </span>
                </DetailItem>
              )}
            </dl>
          </Card>

          {data.follow_up_required === 1 && (
            <Card className="ring-caution/30">
              <CardHeader title="Follow-up required" />
              <p className="mt-3 flex items-center gap-1.5 text-sm text-ink">
                <CalendarClock className="h-4 w-4 text-caution" />
                Due {formatDate(data.follow_up_due_on)}
              </p>
            </Card>
          )}

          <Card>
            <CardHeader title="Attestation" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Signed by">{data.signature_name}</DetailItem>
              <DetailItem label="Signed at">
                {data.signature_at ? formatDateTime(data.signature_at) : null}
              </DetailItem>
              <DetailItem label="Submitted">
                {data.submitted_at ? formatDateTime(data.submitted_at) : null}
              </DetailItem>
              <DetailItem label="Approved">
                {data.approved_at ? formatDateTime(data.approved_at) : null}
              </DetailItem>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Record" />
            <dl className="mt-4 space-y-4">
              <DetailItem label="Created">{formatDateTime(data.created_at)}</DetailItem>
              <DetailItem label="Last updated">{formatDateTime(data.updated_at)}</DetailItem>
            </dl>
          </Card>
        </div>
      </div>

      {editing && (
        <IbReportForm
          report={data}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            notify('Service report updated');
            report.refresh();
          }}
        />
      )}

      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        size="sm"
        title={pending?.label ?? ''}
        description={descriptionFor(pending?.action)}
        footer={
          <>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={pending?.action === 'void' ? 'danger' : 'primary'}
              loading={working}
              disabled={
                (pending?.requiresNote && !note.trim()) ||
                (pending?.action === 'submit' && !signature.trim())
              }
              onClick={() => void runTransition()}
            >
              Confirm
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {pending?.action === 'submit' && (
            <>
              <InfoNote tone="brand">
                Submitting attests that this record is accurate and complete, and that the service
                was delivered as described. Once approved, it can no longer be edited.
              </InfoNote>
              <Field label="Type your name to attest" required>
                <input
                  value={signature}
                  onChange={(event) => setSignature(event.target.value)}
                  placeholder="Your full name"
                  className="h-9 w-full rounded-md bg-surface px-3 text-sm text-ink ring-1 ring-inset ring-hairline focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </Field>
            </>
          )}

          {pending?.action === 'approve' && (
            <InfoNote tone="positive">
              Approving locks this report as the record of truth. If it is billable, it moves to the
              billing queue immediately.
            </InfoNote>
          )}

          <Field
            label={pending?.requiresNote ? 'Reason' : 'Note (optional)'}
            required={pending?.requiresNote}
            hint="Recorded permanently in this report's history."
          >
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={
                pending?.action === 'return'
                  ? 'Explain exactly what needs correcting…'
                  : pending?.action === 'void'
                    ? 'Why is this report being voided?'
                    : 'Add context for the audit trail…'
              }
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}

function descriptionFor(action: string | undefined): string | undefined {
  switch (action) {
    case 'submit':
      return 'Send this report to the IB Manager for review.';
    case 'approve':
      return 'Approve this report as an accurate record of the service delivered.';
    case 'return':
      return 'Send this report back to its author for correction.';
    case 'void':
      return 'Void this report. It stays in the log but carries no billing value.';
    case 'start_review':
      return 'Take ownership of reviewing this report.';
    case 'reopen':
      return 'Move this report back to draft so it can be edited.';
    default:
      return undefined;
  }
}

/** `participants` is stored as a JSON array but may be free text on older rows. */
function safeList(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.join(', ') : value;
  } catch {
    return value;
  }
}
