import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react';
import { TONE_CLASSES, type Tone } from '../lib/status';
import { Skeleton, cx } from './ui';

interface StatTileProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  /** Percentage change; positive renders as an upward move. */
  delta?: number | null;
  /** Set when an increase is bad (denials, no-shows) so colour still means "good/bad". */
  invertDelta?: boolean;
  to?: string;
  loading?: boolean;
  className?: string;
}

/**
 * The KPI tile used across every dashboard.
 *
 * Value first and largest, label above it, context below — so a row of tiles
 * scans as data rather than as decoration.
 */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'brand',
  delta,
  invertDelta = false,
  to,
  loading = false,
  className,
}: StatTileProps) {
  const positiveMove = (delta ?? 0) >= 0;
  const isGood = invertDelta ? !positiveMove : positiveMove;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        {Icon && (
          <span
            className={cx(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
              TONE_CLASSES[tone],
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      {loading ? (
        <Skeleton className="mt-3 h-7 w-24" />
      ) : (
        <p className="tabular mt-2 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      )}

      <div className="mt-1.5 flex items-center gap-2">
        {delta !== undefined && delta !== null && (
          <span
            className={cx(
              'inline-flex items-center gap-0.5 text-xs font-medium',
              isGood ? 'text-positive' : 'text-critical',
            )}
          >
            {positiveMove ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : (
              <ArrowDownRight className="h-3 w-3" />
            )}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        {hint && <span className="truncate text-xs text-faint">{hint}</span>}
      </div>
    </>
  );

  const base =
    'rounded-xl bg-surface p-4 ring-1 ring-hairline shadow-sm transition-all duration-200 ease-standard';

  if (to) {
    return (
      <Link to={to} className={cx(base, 'block hover:shadow-md hover:ring-brand-500/30', className)}>
        {body}
      </Link>
    );
  }
  return <div className={cx(base, className)}>{body}</div>;
}
