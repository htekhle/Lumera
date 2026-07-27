import { type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { Button, Select, cx } from './ui';
import { humanize } from '../lib/format';

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterSpec {
  key: string;
  label: string;
  options: FilterOption[];
  /** Label for the "no filter" entry. Defaults to `All <label>`. */
  allLabel?: string;
}

/**
 * Search + dropdown filters + optional date range, above a DataTable.
 * State lives in the parent so it can be pushed into the query string.
 */
export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search…',
  filters = [],
  values,
  onChange,
  dateRange,
  onDateRangeChange,
  actions,
  className,
}: {
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: FilterSpec[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  dateRange?: { from: string; to: string };
  onDateRangeChange?: (range: { from: string; to: string }) => void;
  actions?: ReactNode;
  className?: string;
}) {
  const activeCount =
    filters.filter((filter) => values[filter.key] && values[filter.key] !== 'all').length +
    (dateRange?.from ? 1 : 0) +
    (dateRange?.to ? 1 : 0);

  const clearAll = () => {
    filters.forEach((filter) => onChange(filter.key, 'all'));
    onDateRangeChange?.({ from: '', to: '' });
    onSearchChange?.('');
  };

  return (
    <div className={cx('mb-4 flex flex-wrap items-center gap-2', className)}>
      {onSearchChange && (
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <input
            type="search"
            value={search ?? ''}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="h-9 w-full rounded-md bg-surface pl-8 pr-3 text-sm text-ink ring-1 ring-inset ring-hairline placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      )}

      {filters.map((filter) => (
        <Select
          key={filter.key}
          value={values[filter.key] ?? 'all'}
          onChange={(event) => onChange(filter.key, event.target.value)}
          aria-label={filter.label}
          className={cx(
            'w-auto min-w-[132px]',
            values[filter.key] && values[filter.key] !== 'all' && 'ring-brand-500/50 text-brand-600',
          )}
        >
          <option value="all">{filter.allLabel ?? `All ${filter.label.toLowerCase()}`}</option>
          {filter.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      ))}

      {dateRange && onDateRangeChange && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="From date"
            value={dateRange.from}
            onChange={(event) => onDateRangeChange({ ...dateRange, from: event.target.value })}
            className="h-9 rounded-md bg-surface px-2.5 text-xs text-ink ring-1 ring-inset ring-hairline focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <span className="text-xs text-faint">to</span>
          <input
            type="date"
            aria-label="To date"
            value={dateRange.to}
            onChange={(event) => onDateRangeChange({ ...dateRange, to: event.target.value })}
            className="h-9 rounded-md bg-surface px-2.5 text-xs text-ink ring-1 ring-inset ring-hairline focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      )}

      {activeCount > 0 && (
        <Button size="sm" variant="ghost" onClick={clearAll} icon={<X className="h-3 w-3" />}>
          Clear {activeCount}
        </Button>
      )}

      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Turns a list of enum values into filter options with humanised labels. */
export const enumOptions = (values: readonly string[]): FilterOption[] =>
  values.map((value) => ({ value, label: humanize(value) }));
