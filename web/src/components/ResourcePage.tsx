/**
 * A complete module screen driven by configuration.
 *
 * Most ERP modules are the same shape: filter a table, open a record, edit it.
 * Declaring that shape once means every module gets identical keyboard
 * behaviour, loading states, validation handling and audit-safe writes — and a
 * new module is a config object rather than a new page to keep in sync.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Plus } from 'lucide-react';
import { api, ApiError, downloadCsv, query, type Page } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDebounced, useFetch, useLookups, type Lookups } from '../lib/hooks';
import { DataTable, type Column } from './DataTable';
import { FilterBar, type FilterSpec } from './FilterBar';
import { StatTile } from './StatTile';
import { ClientPicker } from './ClientPicker';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
  useToast,
} from './ui';

export type FieldType =
  | 'text'
  | 'number'
  | 'money'
  | 'date'
  | 'time'
  | 'datetime'
  | 'select'
  | 'textarea'
  | 'checkbox'
  | 'client';

export interface FormFieldSpec {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  /** Static options for `select`. */
  options?: { value: string; label: string }[];
  /** Populate a `select` from the shared lookup bundle. */
  lookup?: keyof Lookups;
  /** Renders full width in the two-column grid. */
  wide?: boolean;
  /** Section heading this field belongs under. */
  section?: string;
}

export interface ResourcePageProps<T> {
  title: string;
  description?: string;
  /** API path segment, e.g. `clients`. */
  endpoint: string;
  /** RBAC module gating reads and writes. */
  module: string;
  columns: Column<T>[];
  filters?: FilterSpec[];
  fields?: FormFieldSpec[];
  defaultSort?: string;
  searchPlaceholder?: string;
  singular: string;
  onRowClick?: (row: T) => void;
  rowKey?: (row: T) => string | number;
  /** Enables the from/to date range control. */
  dateFilter?: boolean;
  /** Tiles rendered above the filter bar, computed from the loaded page. */
  stats?: (page: Page<T> | null) => ReactNode;
  /** Extra content between the header and the tiles. */
  banner?: ReactNode;
  /** Defaults applied when opening the create form. */
  createDefaults?: Record<string, unknown>;
  pageSize?: number;
}

export function ResourcePage<T extends { id: number }>({
  title,
  description,
  endpoint,
  module,
  columns,
  filters = [],
  fields = [],
  defaultSort,
  searchPlaceholder = 'Search…',
  singular,
  onRowClick,
  rowKey,
  dateFilter = false,
  stats,
  banner,
  createDefaults = {},
  pageSize = 25,
}: ResourcePageProps<T>) {
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const { notify } = useToast();

  const [search, setSearch] = useState(params.get('q') ?? '');
  const debouncedSearch = useDebounced(search);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState(defaultSort ?? '');
  const [editing, setEditing] = useState<T | 'new' | null>(null);

  const filterValues = useMemo(() => {
    const values: Record<string, string> = {};
    for (const filter of filters) values[filter.key] = params.get(filter.key) ?? 'all';
    return values;
  }, [params, filters]);

  const dateRange = { from: params.get('from') ?? '', to: params.get('to') ?? '' };

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setPage(1);
  };

  const listQuery = query({
    ...Object.fromEntries(Object.entries(filterValues).filter(([, value]) => value !== 'all')),
    from: dateRange.from,
    to: dateRange.to,
    q: debouncedSearch,
    sort,
    page,
    pageSize,
  });

  const list = useFetch<Page<T>>(`/${endpoint}${listQuery}`);
  const canWrite = can(module, 'write');

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {can(module, 'read') && (
              <Button
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() =>
                  downloadCsv(
                    `/${endpoint}/export.csv${listQuery}`,
                    `${endpoint}-${new Date().toISOString().slice(0, 10)}.csv`,
                  ).catch(() => notify('Export failed', 'critical'))
                }
              >
                Export
              </Button>
            )}
            {canWrite && fields.length > 0 && (
              <Button
                variant="primary"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setEditing('new')}
              >
                New {singular.toLowerCase()}
              </Button>
            )}
          </>
        }
      />

      {banner}
      {stats?.(list.data)}

      <FilterBar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder={searchPlaceholder}
        filters={filters}
        values={filterValues}
        onChange={setFilter}
        dateRange={dateFilter ? dateRange : undefined}
        onDateRangeChange={
          dateFilter
            ? (range) => {
                const next = new URLSearchParams(params);
                range.from ? next.set('from', range.from) : next.delete('from');
                range.to ? next.set('to', range.to) : next.delete('to');
                setParams(next, { replace: true });
                setPage(1);
              }
            : undefined
        }
      />

      <DataTable
        columns={columns}
        page={list.data}
        loading={list.loading}
        error={list.error}
        onRetry={list.refresh}
        sort={sort}
        onSortChange={setSort}
        onPageChange={setPage}
        onRowClick={onRowClick ?? (canWrite && fields.length > 0 ? (row) => setEditing(row) : undefined)}
        rowKey={rowKey ?? ((row) => row.id)}
        emptyTitle={`No ${title.toLowerCase()} match these filters`}
        emptyDescription="Try widening the filters, or create the first record."
        emptyAction={
          canWrite && fields.length > 0 ? (
            <Button variant="primary" onClick={() => setEditing('new')}>
              New {singular.toLowerCase()}
            </Button>
          ) : undefined
        }
      />

      {editing !== null && fields.length > 0 && (
        <ResourceForm
          endpoint={endpoint}
          singular={singular}
          fields={fields}
          record={editing === 'new' ? null : (editing as unknown as Record<string, unknown>)}
          defaults={createDefaults}
          readOnly={!canWrite}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(`${singular} saved`);
            list.refresh();
          }}
        />
      )}
    </>
  );
}

/** Create / edit dialog generated from a field spec. */
function ResourceForm({
  endpoint,
  singular,
  fields,
  record,
  defaults,
  readOnly,
  onClose,
  onSaved,
}: {
  endpoint: string;
  singular: string;
  fields: FormFieldSpec[];
  record: Record<string, unknown> | null;
  defaults: Record<string, unknown>;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const lookups = useLookups();
  const [form, setForm] = useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {};
    for (const field of fields) {
      const existing = record?.[field.name];
      if (field.type === 'checkbox') initial[field.name] = existing === 1 || existing === true;
      else initial[field.name] = existing ?? defaults[field.name] ?? '';
    }
    return initial;
  });
  const [clientName, setClientName] = useState(String(record?.client_name ?? ''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (name: string, value: unknown) =>
    setForm((current) => ({ ...current, [name]: value }));

  const sections = useMemo(() => {
    const grouped = new Map<string, FormFieldSpec[]>();
    for (const field of fields) {
      const key = field.section ?? '';
      grouped.set(key, [...(grouped.get(key) ?? []), field]);
    }
    return [...grouped.entries()];
  }, [fields]);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);

    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      const value = form[field.name];
      if (field.type === 'checkbox') {
        payload[field.name] = Boolean(value);
      } else if (value === '' || value === null || value === undefined) {
        // Empty must become null so nullable foreign keys clear correctly.
        payload[field.name] = null;
      } else if (field.type === 'money') {
        payload[field.name] = Math.round(Number(value) * 100);
      } else {
        payload[field.name] = value;
      }
    }

    try {
      if (record?.id) await api.patch(`/${endpoint}/${record.id}`, payload);
      else await api.post(`/${endpoint}`, payload);
      onSaved();
    } catch (cause) {
      if (cause instanceof ApiError) {
        setErrors(cause.details ?? {});
        setFormError(cause.details ? 'Please correct the highlighted fields.' : cause.message);
      } else {
        setFormError('Could not save. Please try again.');
      }
      setSaving(false);
    }
  };

  const renderField = (field: FormFieldSpec) => {
    const value = form[field.name];
    const error = errors[field.name];
    const common = { invalid: Boolean(error), disabled: readOnly };

    let control: ReactNode;
    switch (field.type) {
      case 'textarea':
        control = (
          <Textarea
            {...common}
            value={String(value ?? '')}
            placeholder={field.placeholder}
            onChange={(event) => set(field.name, event.target.value)}
          />
        );
        break;
      case 'select': {
        const options =
          field.options ??
          ((lookups?.[field.lookup!] as { id: number; name: string; code?: string }[]) ?? []).map(
            (item) => ({ value: String(item.id), label: item.name }),
          );
        control = (
          <Select
            {...common}
            value={String(value ?? '')}
            onChange={(event) => set(field.name, event.target.value)}
          >
            <option value="">{field.required ? 'Select…' : 'None'}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        );
        break;
      }
      case 'checkbox':
        control = (
          <div className="flex h-9 items-center">
            <Checkbox
              checked={Boolean(value)}
              disabled={readOnly}
              onChange={(event) => set(field.name, event.target.checked)}
              label={field.hint ?? field.label}
            />
          </div>
        );
        break;
      case 'client':
        control = (
          <ClientPicker
            value={Number(value) || null}
            displayName={clientName}
            onChange={(client) => {
              set(field.name, client?.id ?? '');
              setClientName(client?.name ?? '');
            }}
          />
        );
        break;
      case 'money':
        control = (
          <Input
            {...common}
            type="number"
            step="0.01"
            value={
              // Cents on the wire, dollars in the input.
              record && typeof value === 'number' && !Number.isNaN(value) ? value / 100 : String(value ?? '')
            }
            onChange={(event) => set(field.name, event.target.value)}
            placeholder={field.placeholder ?? '0.00'}
          />
        );
        break;
      default:
        control = (
          <Input
            {...common}
            type={
              field.type === 'number'
                ? 'number'
                : field.type === 'date'
                  ? 'date'
                  : field.type === 'time'
                    ? 'time'
                    : field.type === 'datetime'
                      ? 'datetime-local'
                      : 'text'
            }
            value={String(value ?? '')}
            placeholder={field.placeholder}
            onChange={(event) => set(field.name, event.target.value)}
          />
        );
    }

    return (
      <Field
        key={field.name}
        label={field.type === 'checkbox' ? undefined : field.label}
        required={field.required}
        error={error}
        hint={field.type === 'checkbox' ? undefined : field.hint}
        className={field.wide ? 'sm:col-span-2' : undefined}
      >
        {control}
      </Field>
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={record ? `Edit ${singular.toLowerCase()}` : `New ${singular.toLowerCase()}`}
      footer={
        <>
          <Button onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</Button>
          {!readOnly && (
            <Button variant="primary" loading={saving} onClick={() => void submit()}>
              {record ? 'Save changes' : `Create ${singular.toLowerCase()}`}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        {formError && (
          <p role="alert" className="rounded-lg bg-critical/10 px-3 py-2 text-xs text-critical">
            {formError}
          </p>
        )}
        {sections.map(([sectionName, sectionFields]) => (
          <section key={sectionName || 'default'}>
            {sectionName && (
              <h4 className="mb-3 text-2xs font-semibold uppercase tracking-wide text-faint">
                {sectionName}
              </h4>
            )}
            <div className="grid gap-4 sm:grid-cols-2">{sectionFields.map(renderField)}</div>
          </section>
        ))}
      </div>
    </Modal>
  );
}

/** Convenience: a row of tiles above a resource table. */
export function StatRow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
  );
}

export { StatTile };
