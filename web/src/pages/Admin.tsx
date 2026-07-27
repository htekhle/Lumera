/** Administration: user accounts and the role matrix, settings, and the audit trail. */
import { useMemo, useState } from 'react';
import { Download, KeyRound, Plus, ShieldCheck, UserCog } from 'lucide-react';
import { api, ApiError, downloadCsv, query, type Page } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDebounced, useFetch, useLookups } from '../lib/hooks';
import { formatDateTime, humanize, relativeDays } from '../lib/format';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, enumOptions } from '../components/FilterBar';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Field,
  InfoNote,
  Input,
  Modal,
  PageHeader,
  SegmentedControl,
  Select,
  StatusBadge,
  cx,
  useToast,
} from '../components/ui';

// -----------------------------------------------------------------------------
// Users & roles
// -----------------------------------------------------------------------------

interface UserRow {
  id: number;
  email: string;
  display_name: string;
  role: string;
  status: string;
  employee_id: number | null;
  employee_name: string | null;
  employee_title: string | null;
  location_name: string | null;
  last_login_at: string | null;
  must_change_password: number;
  extra_permissions: string;
}

interface RoleSummary {
  role: string;
  label: string;
  permissions: Record<string, string[]>;
  userCount: number;
}

export function AdminUsersPage() {
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [filters, setFilters] = useState<Record<string, string>>({ role: 'all', status: 'all' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const { can } = useAuth();
  const lookups = useLookups();

  const users = useFetch<Page<UserRow>>(
    tab === 'users'
      ? `/admin/users${query({ ...filters, q: debounced, page, pageSize: 25 })}`
      : null,
  );
  const roles = useFetch<RoleSummary[]>(tab === 'roles' ? '/admin/roles' : null);

  const columns: Column<UserRow>[] = [
    {
      key: 'display_name',
      header: 'Account',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={row.display_name} size="xs" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{row.display_name}</p>
            <p className="truncate text-2xs text-faint">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge tone={row.role === 'general_manager' ? 'brand' : 'neutral'} dot={false}>
          {humanize(row.role)}
        </Badge>
      ),
    },
    {
      key: 'employee_name',
      header: 'Linked employee',
      secondary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-ink">{row.employee_name ?? '—'}</p>
          <p className="truncate text-2xs text-faint">{row.location_name ?? ''}</p>
        </div>
      ),
    },
    {
      key: 'last_login_at',
      header: 'Last sign-in',
      secondary: true,
      render: (row) => (
        <span className="text-xs text-muted">
          {row.last_login_at ? relativeDays(row.last_login_at) : 'Never'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '136px',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.must_change_password === 1 && (
            <Badge tone="caution" dot={false} className="text-[10px]">
              Must reset
            </Badge>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Users & Roles"
        description="Accounts, what each role can reach, and who has been in recently."
        actions={
          <>
            <SegmentedControl
              value={tab}
              onChange={setTab}
              options={[
                { value: 'users', label: 'Users' },
                { value: 'roles', label: 'Role matrix' },
              ]}
            />
            {tab === 'users' && can('admin', 'write') && (
              <Button
                variant="primary"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setEditing('new')}
              >
                New user
              </Button>
            )}
          </>
        }
      />

      {tab === 'users' ? (
        <>
          <FilterBar
            search={search}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            searchPlaceholder="Search name or email…"
            values={filters}
            onChange={(key, value) => {
              setFilters((current) => ({ ...current, [key]: value }));
              setPage(1);
            }}
            filters={[
              {
                key: 'role',
                label: 'Role',
                options: (lookups?.roles ?? []).map((role) => ({
                  value: role.value,
                  label: role.label,
                })),
              },
              {
                key: 'status',
                label: 'Status',
                options: enumOptions(['active', 'suspended', 'disabled']),
              },
            ]}
          />

          <DataTable
            columns={columns}
            page={users.data}
            loading={users.loading}
            error={users.error}
            onRetry={users.refresh}
            onPageChange={setPage}
            onRowClick={can('admin', 'write') ? (row) => setEditing(row) : undefined}
            rowKey={(row) => row.id}
            emptyTitle="No accounts match these filters"
          />
        </>
      ) : (
        <RoleMatrix roles={roles.data ?? []} loading={roles.loading} />
      )}

      {editing !== null && (
        <UserForm
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            users.refresh();
          }}
        />
      )}
    </>
  );
}

/** Visual grid of every role's effective permissions. */
function RoleMatrix({ roles, loading }: { roles: RoleSummary[]; loading: boolean }) {
  const modules = useMemo(() => {
    const first = roles[0];
    return first ? Object.keys(first.permissions) : [];
  }, [roles]);

  if (loading) return <Card>Loading the permission matrix…</Card>;

  const marks: Record<string, string> = {
    read: 'R',
    write: 'W',
    delete: 'D',
    approve: 'A',
    export: 'E',
  };

  return (
    <>
      <InfoNote tone="brand">
        <span className="font-medium">R</span> read · <span className="font-medium">W</span> write ·{' '}
        <span className="font-medium">D</span> delete · <span className="font-medium">A</span>{' '}
        approve · <span className="font-medium">E</span> export. The General Manager role holds every
        permission on every module, including configuration and user management.
      </InfoNote>

      <Card className="mt-4" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-hairline bg-surface-sunken/60">
                <th className="sticky left-0 z-10 bg-surface-sunken px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-wide text-muted">
                  Module
                </th>
                {roles.map((role) => (
                  <th
                    key={role.role}
                    className="px-2 py-2.5 text-center text-2xs font-semibold text-muted"
                  >
                    <span className="block">{role.label}</span>
                    <span className="mt-0.5 block font-normal text-faint">{role.userCount}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modules.map((module) => (
                <tr key={module} className="border-b border-hairline last:border-0">
                  <td className="sticky left-0 z-10 bg-surface px-4 py-2.5 text-xs text-ink">
                    {humanize(module)}
                  </td>
                  {roles.map((role) => {
                    const actions = role.permissions[module] ?? [];
                    return (
                      <td key={role.role} className="px-2 py-2.5 text-center">
                        {actions.length === 0 ? (
                          <span className="text-2xs text-faint">—</span>
                        ) : (
                          <span className="inline-flex gap-0.5">
                            {(['read', 'write', 'delete', 'approve', 'export'] as const).map(
                              (action) =>
                                actions.includes(action) ? (
                                  <span
                                    key={action}
                                    title={action}
                                    className={cx(
                                      'flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px] font-semibold',
                                      action === 'read'
                                        ? 'bg-info/15 text-info'
                                        : action === 'write'
                                          ? 'bg-brand-500/15 text-brand-600'
                                          : action === 'approve'
                                            ? 'bg-positive/15 text-positive'
                                            : action === 'delete'
                                              ? 'bg-critical/15 text-critical'
                                              : 'bg-accent/15 text-accent',
                                    )}
                                  >
                                    {marks[action]}
                                  </span>
                                ) : null,
                            )}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function UserForm({
  user,
  onClose,
  onSaved,
}: {
  user: UserRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const lookups = useLookups();
  const { notify } = useToast();
  const [form, setForm] = useState({
    display_name: user?.display_name ?? '',
    email: user?.email ?? '',
    role: user?.role ?? 'clinician',
    employee_id: user?.employee_id ? String(user.employee_id) : '',
    status: user?.status ?? 'active',
    password: '',
    must_change_password: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: string, value: unknown) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      if (user) {
        const payload: Record<string, unknown> = {
          display_name: form.display_name,
          role: form.role,
          status: form.status,
          employee_id: form.employee_id ? Number(form.employee_id) : null,
        };
        if (form.password) payload.password = form.password;
        await api.patch(`/admin/users/${user.id}`, payload);
      } else {
        await api.post('/admin/users', {
          display_name: form.display_name,
          email: form.email,
          role: form.role,
          status: form.status,
          employee_id: form.employee_id ? Number(form.employee_id) : null,
          password: form.password,
          must_change_password: form.must_change_password,
        });
      }
      notify(user ? 'Account updated' : 'Account created');
      onSaved();
    } catch (cause) {
      if (cause instanceof ApiError) {
        setErrors(cause.details ?? {});
        setFormError(cause.details ? 'Please correct the highlighted fields.' : cause.message);
      } else {
        setFormError('Could not save this account.');
      }
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={user ? 'Edit account' : 'New account'}
      description={
        user
          ? 'Changing a role changes what this person can see and do immediately.'
          : 'The new account signs in with the password you set here.'
      }
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={() => void submit()}>
            {user ? 'Save changes' : 'Create account'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-critical/10 px-3 py-2 text-xs text-critical">
            {formError}
          </p>
        )}

        <Field label="Display name" required error={errors.display_name}>
          <Input
            value={form.display_name}
            onChange={(event) => set('display_name', event.target.value)}
            invalid={Boolean(errors.display_name)}
          />
        </Field>

        <Field label="Email" required error={errors.email} hint={user ? 'Email cannot be changed' : undefined}>
          <Input
            type="email"
            value={form.email}
            disabled={Boolean(user)}
            onChange={(event) => set('email', event.target.value)}
            invalid={Boolean(errors.email)}
          />
        </Field>

        <Field label="Role" required error={errors.role}>
          <Select value={form.role} onChange={(event) => set('role', event.target.value)}>
            {(lookups?.roles ?? []).map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Linked employee" hint="Connects this login to a staff record">
          <Select
            value={form.employee_id}
            onChange={(event) => set('employee_id', event.target.value)}
          >
            <option value="">Not linked</option>
            {(lookups?.employees ?? []).map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} — {employee.job_title}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Status">
          <Select value={form.status} onChange={(event) => set('status', event.target.value)}>
            {['active', 'suspended', 'disabled'].map((status) => (
              <option key={status} value={status}>
                {humanize(status)}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label={user ? 'Reset password' : 'Password'}
          required={!user}
          error={errors.password}
          hint="At least 12 characters, with upper case, lower case and a number."
        >
          <Input
            type="password"
            value={form.password}
            placeholder={user ? 'Leave blank to keep current password' : ''}
            onChange={(event) => set('password', event.target.value)}
            invalid={Boolean(errors.password)}
          />
        </Field>

        {!user && (
          <Checkbox
            checked={form.must_change_password}
            onChange={(event) => set('must_change_password', event.target.checked)}
            label="Require a password change at first sign-in"
          />
        )}
      </div>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Audit trail
// -----------------------------------------------------------------------------

interface AuditEntry {
  id: number;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  summary: string | null;
  ip: string | null;
  created_at: string;
}

export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [filters, setFilters] = useState<Record<string, string>>({ action: 'all', entity: 'all' });
  const [page, setPage] = useState(1);
  const { notify } = useToast();
  const { can } = useAuth();

  const listQuery = query({ ...filters, q: debounced, page, pageSize: 50 });
  const entries = useFetch<Page<AuditEntry>>(`/admin/audit-log${listQuery}`);

  const columns: Column<AuditEntry>[] = [
    {
      key: 'created_at',
      header: 'When',
      width: '176px',
      render: (row) => (
        <div>
          <p className="text-xs text-ink">{formatDateTime(row.created_at)}</p>
          <p className="text-2xs text-faint">{relativeDays(row.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'actor_name',
      header: 'Actor',
      width: '164px',
      render: (row) => <span className="text-xs text-ink">{row.actor_name ?? 'System'}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      width: '110px',
      render: (row) => (
        <Badge
          tone={
            row.action === 'delete'
              ? 'critical'
              : row.action === 'create'
                ? 'positive'
                : row.action === 'export'
                  ? 'accent'
                  : row.action === 'login' || row.action === 'logout'
                    ? 'info'
                    : 'neutral'
          }
          dot={false}
        >
          {humanize(row.action)}
        </Badge>
      ),
    },
    {
      key: 'entity',
      header: 'Record',
      secondary: true,
      width: '176px',
      render: (row) => (
        <span className="font-mono text-2xs text-muted">
          {row.entity}
          {row.entity_id && <span className="text-faint"> #{row.entity_id}</span>}
        </span>
      ),
    },
    {
      key: 'summary',
      header: 'Detail',
      render: (row) => <span className="text-xs text-muted">{row.summary ?? '—'}</span>,
    },
    {
      key: 'ip',
      header: 'IP',
      secondary: true,
      width: '120px',
      render: (row) => <span className="font-mono text-2xs text-faint">{row.ip ?? '—'}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Audit Trail"
        description="Every create, update, delete, export and sign-in. The log is append-only — entries cannot be edited or removed."
        actions={
          can('audit', 'export') && (
            <Button
              icon={<Download className="h-3.5 w-3.5" />}
              onClick={() =>
                downloadCsv(
                  `/admin/audit-log/export.csv${listQuery}`,
                  `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
                ).catch(() => notify('Export failed', 'critical'))
              }
            >
              Export
            </Button>
          )
        }
      />

      <FilterBar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Search summary, actor or record…"
        values={filters}
        onChange={(key, value) => {
          setFilters((current) => ({ ...current, [key]: value }));
          setPage(1);
        }}
        filters={[
          {
            key: 'action',
            label: 'Action',
            options: enumOptions([
              'create','update','delete','transition','export','login','logout','view',
            ]),
          },
          {
            key: 'entity',
            label: 'Record type',
            options: enumOptions([
              'ib_service_reports','clients','employees','claims','users','credentials','incidents','settings','audit_log',
            ]),
          },
        ]}
      />

      <DataTable
        columns={columns}
        page={entries.data}
        loading={entries.loading}
        error={entries.error}
        onRetry={entries.refresh}
        onPageChange={setPage}
        rowKey={(row) => row.id}
        emptyTitle="No audit entries match these filters"
      />
    </>
  );
}

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

interface Setting {
  key: string;
  value: string;
  category: string;
  label: string | null;
  description: string | null;
  updated_at: string;
}

export function SettingsPage() {
  const settings = useFetch<Setting[]>('/admin/settings');
  const { can } = useAuth();
  const { notify } = useToast();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, Setting[]>();
    for (const setting of settings.data ?? []) {
      map.set(setting.category, [...(map.get(setting.category) ?? []), setting]);
    }
    return [...map.entries()];
  }, [settings.data]);

  const save = async (setting: Setting) => {
    const value = drafts[setting.key];
    if (value === undefined || value === setting.value) return;
    setSavingKey(setting.key);
    try {
      await api.put(`/admin/settings/${setting.key}`, { value });
      notify(`${setting.label ?? setting.key} updated`);
      setDrafts((current) => {
        const next = { ...current };
        delete next[setting.key];
        return next;
      });
      settings.refresh();
    } catch (cause) {
      notify(cause instanceof ApiError ? cause.message : 'Could not save', 'critical');
    } finally {
      setSavingKey(null);
    }
  };

  const editable = can('admin', 'write');

  return (
    <>
      <PageHeader
        title="Settings"
        description="Organisation configuration. Every change is written to the audit trail."
      />

      {!editable && (
        <div className="mb-5">
          <InfoNote tone="caution">
            You have read-only access to settings. Contact a General Manager to make changes.
          </InfoNote>
        </div>
      )}

      <div className="space-y-5">
        {grouped.map(([category, items]) => (
          <Card key={category}>
            <CardHeader
              title={humanize(category)}
              description={`${items.length} setting${items.length === 1 ? '' : 's'}`}
            />
            <div className="mt-4 divide-y divide-hairline">
              {items.map((setting) => {
                const draft = drafts[setting.key] ?? setting.value;
                const dirty = draft !== setting.value;
                const isBoolean = setting.value === 'true' || setting.value === 'false';
                return (
                  <div
                    key={setting.key}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{setting.label ?? setting.key}</p>
                      {setting.description && (
                        <p className="mt-0.5 text-xs text-muted">{setting.description}</p>
                      )}
                      <p className="mt-1 font-mono text-2xs text-faint">{setting.key}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 sm:w-72">
                      {isBoolean ? (
                        <Select
                          value={draft}
                          disabled={!editable}
                          onChange={(event) =>
                            setDrafts((current) => ({ ...current, [setting.key]: event.target.value }))
                          }
                        >
                          <option value="true">Enabled</option>
                          <option value="false">Disabled</option>
                        </Select>
                      ) : (
                        <Input
                          value={draft}
                          disabled={!editable}
                          onChange={(event) =>
                            setDrafts((current) => ({ ...current, [setting.key]: event.target.value }))
                          }
                        />
                      )}
                      {dirty && editable && (
                        <Button
                          size="sm"
                          variant="primary"
                          loading={savingKey === setting.key}
                          onClick={() => void save(setting)}
                        >
                          Save
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
