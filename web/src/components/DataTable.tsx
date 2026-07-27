import { type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { Button, EmptyState, ErrorState, Skeleton, cx } from './ui';
import type { Page } from '../lib/api';

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Cell renderer. Falls back to the raw value at `key`. */
  render?: (row: T) => ReactNode;
  /** Sort key sent to the API; omit to make the column unsortable. */
  sortKey?: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Hidden below `md` — use for secondary columns on narrow screens. */
  secondary?: boolean;
  width?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  page: Page<T> | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  sort?: string;
  onSortChange?: (sort: string) => void;
  onPageChange?: (page: number) => void;
  onRowClick?: (row: T) => void;
  rowKey: (row: T) => string | number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  /** Row selection — enables the bulk-action bar in the IB report log. */
  selected?: Set<number>;
  onSelectedChange?: (next: Set<number>) => void;
  selectionKey?: (row: T) => number;
  /** Rendered above the table when at least one row is selected. */
  bulkActions?: ReactNode;
}

/**
 * The single table used by every module: server-driven sorting and paging,
 * optional row selection, and honest loading / empty / error states.
 */
export function DataTable<T>({
  columns,
  page,
  loading = false,
  error = null,
  onRetry,
  sort,
  onSortChange,
  onPageChange,
  onRowClick,
  rowKey,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyAction,
  selected,
  onSelectedChange,
  selectionKey,
  bulkActions,
}: DataTableProps<T>) {
  const rows = page?.data ?? [];
  const selectable = Boolean(selected && onSelectedChange && selectionKey);
  const [sortColumn, sortDirection] = (sort ?? '').split(':');

  const toggleSort = (column: Column<T>) => {
    if (!column.sortKey || !onSortChange) return;
    const next =
      sortColumn === column.sortKey && sortDirection !== 'asc'
        ? `${column.sortKey}:asc`
        : `${column.sortKey}:desc`;
    onSortChange(next);
  };

  const allSelected =
    selectable && rows.length > 0 && rows.every((row) => selected!.has(selectionKey!(row)));

  const toggleAll = () => {
    if (!selectable) return;
    const next = new Set(selected);
    if (allSelected) rows.forEach((row) => next.delete(selectionKey!(row)));
    else rows.forEach((row) => next.add(selectionKey!(row)));
    onSelectedChange!(next);
  };

  const align = (value: Column<T>['align']) =>
    value === 'right' ? 'text-right' : value === 'center' ? 'text-center' : 'text-left';

  if (error) {
    return (
      <div className="rounded-xl bg-surface ring-1 ring-hairline">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl bg-surface ring-1 ring-hairline shadow-sm">
      {selectable && selected!.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-brand-500/[0.06] px-4 py-2.5">
          <p className="text-xs font-medium text-ink">
            {selected!.size} selected
            <button
              type="button"
              onClick={() => onSelectedChange!(new Set())}
              className="ml-2 font-normal text-muted underline-offset-2 hover:underline"
            >
              Clear
            </button>
          </p>
          <div className="flex flex-wrap items-center gap-2">{bulkActions}</div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-hairline bg-surface-sunken/60">
              {selectable && (
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="h-3.5 w-3.5 cursor-pointer rounded border-hairline accent-[rgb(var(--brand-500))]"
                  />
                </th>
              )}
              {columns.map((column) => {
                const sorted = column.sortKey && sortColumn === column.sortKey;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    style={column.width ? { width: column.width } : undefined}
                    className={cx(
                      'px-4 py-2.5 text-2xs font-semibold uppercase tracking-wide text-muted',
                      align(column.align),
                      column.secondary && 'hidden md:table-cell',
                      column.sortKey && 'cursor-pointer select-none hover:text-ink',
                    )}
                    onClick={() => toggleSort(column)}
                  >
                    <span
                      className={cx(
                        'inline-flex items-center gap-1',
                        column.align === 'right' && 'flex-row-reverse',
                      )}
                    >
                      {column.header}
                      {sorted &&
                        (sortDirection === 'asc' ? (
                          <ArrowUp className="h-3 w-3 text-brand-600" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-brand-600" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {loading && rows.length === 0
              ? Array.from({ length: 8 }, (_, index) => (
                  <tr key={index} className="border-b border-hairline last:border-0">
                    {selectable && <td className="px-4 py-3" />}
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cx('px-4 py-3', column.secondary && 'hidden md:table-cell')}
                      >
                        <Skeleton className="h-3.5 w-full max-w-[140px]" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => {
                  const id = selectable ? selectionKey!(row) : null;
                  const isSelected = id !== null && selected!.has(id);
                  return (
                    <tr
                      key={rowKey(row)}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cx(
                        'border-b border-hairline transition-colors last:border-0',
                        onRowClick && 'cursor-pointer',
                        isSelected ? 'bg-brand-500/[0.05]' : 'hover:bg-surface-sunken/60',
                      )}
                    >
                      {selectable && (
                        <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label="Select row"
                            checked={isSelected}
                            onChange={() => {
                              const next = new Set(selected);
                              if (isSelected) next.delete(id!);
                              else next.add(id!);
                              onSelectedChange!(next);
                            }}
                            className="h-3.5 w-3.5 cursor-pointer rounded border-hairline accent-[rgb(var(--brand-500))]"
                          />
                        </td>
                      )}
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={cx(
                            'px-4 py-3 text-ink',
                            align(column.align),
                            column.secondary && 'hidden md:table-cell',
                            column.className,
                          )}
                        >
                          {column.render
                            ? column.render(row)
                            : ((row as Record<string, unknown>)[column.key] as ReactNode) ?? (
                                <span className="text-faint">—</span>
                              )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {!loading && rows.length === 0 && (
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      )}

      {page && page.total > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-3">
          <p className="tabular text-xs text-muted">
            {(page.page - 1) * page.pageSize + 1}–
            {Math.min(page.page * page.pageSize, page.total)} of {page.total.toLocaleString()}
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={page.page <= 1}
              onClick={() => onPageChange?.(page.page - 1)}
              icon={<ChevronLeft className="h-3.5 w-3.5" />}
            >
              Prev
            </Button>
            <span className="tabular px-1 text-xs text-muted">
              {page.page} / {page.totalPages}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={page.page >= page.totalPages}
              onClick={() => onPageChange?.(page.page + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
