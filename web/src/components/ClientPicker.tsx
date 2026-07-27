import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { useDebounced, useDismiss } from '../lib/hooks';
import { formatDate } from '../lib/format';
import { StatusBadge, cx } from './ui';

interface ClientResult {
  id: number;
  mrn: string;
  name: string;
  date_of_birth: string;
  status: string;
  risk_level: string;
}

/**
 * Typeahead client selector.
 *
 * A plain `<select>` over hundreds of clients is unusable, and loading them all
 * into the browser would ship PHI that the user may not need. This searches
 * server-side and shows the MRN and date of birth so the operator can tell
 * apart clients who share a name.
 */
export function ClientPicker({
  value,
  displayName,
  onChange,
  placeholder = 'Search by name or MRN…',
}: {
  value: number | null;
  displayName?: string;
  onChange: (client: ClientResult | null) => void;
  placeholder?: string;
}) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<ClientResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounced(term, 250);
  const ref = useDismiss<HTMLDivElement>(() => setOpen(false));

  useEffect(() => {
    if (debounced.trim().length < 2) {
      setResults([]);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .get<ClientResult[]>(`/admin/client-search?q=${encodeURIComponent(debounced)}`)
      .then((rows) => active && setResults(rows))
      .catch(() => active && setResults([]))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [debounced]);

  // A chosen client is shown as a chip rather than leaving text in the input.
  if (value && displayName) {
    return (
      <div className="flex h-9 items-center gap-2 rounded-md bg-surface px-3 ring-1 ring-inset ring-hairline">
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{displayName}</span>
        <button
          type="button"
          aria-label="Clear selected client"
          onClick={() => {
            onChange(null);
            setTerm('');
          }}
          className="shrink-0 text-faint transition-colors hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
      <input
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className="h-9 w-full rounded-md bg-surface pl-8 pr-3 text-sm text-ink ring-1 ring-inset ring-hairline placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand-500"
      />

      {open && term.trim().length >= 2 && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg bg-surface-raised p-1 shadow-lg ring-1 ring-hairline">
          {loading && <p className="px-3 py-3 text-xs text-faint">Searching…</p>}
          {!loading && results.length === 0 && (
            <p className="px-3 py-3 text-xs text-faint">No clients match “{term}”.</p>
          )}
          {results.map((client) => (
            <button
              key={client.id}
              type="button"
              onClick={() => {
                onChange(client);
                setOpen(false);
                setTerm('');
              }}
              className={cx(
                'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left transition-colors',
                'hover:bg-surface-sunken',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{client.name}</span>
                <span className="block truncate font-mono text-2xs text-faint">
                  {client.mrn} · DOB {formatDate(client.date_of_birth)}
                </span>
              </span>
              <StatusBadge status={client.status} dot={false} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
