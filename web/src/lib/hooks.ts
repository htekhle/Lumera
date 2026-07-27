import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

interface FetchState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** Re-runs the request, keeping the previous data visible while it loads. */
  refresh: () => void;
}

/**
 * GETs `path` and tracks loading/error state.
 *
 * In-flight requests are aborted when `path` changes or the component unmounts,
 * so a fast sequence of filter changes can't land an older response last.
 */
export function useFetch<T>(path: string | null, deps: unknown[] = []): FetchState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const [nonce, setNonce] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;

    setLoading(true);
    api
      .get<T>(path, active.signal)
      .then((result) => {
        if (active.signal.aborted) return;
        setData(result);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (active.signal.aborted || (cause as Error)?.name === 'AbortError') return;
        setError(cause instanceof ApiError ? cause.message : 'Something went wrong.');
      })
      .finally(() => {
        if (!active.signal.aborted) setLoading(false);
      });

    return () => active.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, nonce, ...deps]);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);
  return { data, error, loading, refresh };
}

/** Delays a fast-changing value — used to keep search inputs from thrashing. */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export type Theme = 'light' | 'dark';

/** Reads, applies and persists the colour scheme. */
export function useTheme(): [Theme, (next: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem('lumera.theme', next);
    } catch {
      /* non-fatal */
    }
  }, []);

  return [theme, setTheme];
}

/** Closes popovers and menus on outside click or Escape. */
export function useDismiss<T extends HTMLElement>(onDismiss: () => void) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onDismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onDismiss]);

  return ref;
}

export interface Lookups {
  locations: { id: number; code: string; name: string; type: string }[];
  programs: { id: number; code: string; name: string; service_line: string }[];
  careTeams: { id: number; code: string; name: string; ib_manager_id: number | null; ib_manager_name: string | null }[];
  employees: { id: number; employee_no: string; name: string; job_title: string; discipline: string | null; credentials_suffix: string | null; location_id: number | null }[];
  ibManagers: { id: number; name: string; job_title: string }[];
  payers: { id: number; name: string; type: string }[];
  serviceCodes: { id: number; code: string; modifier: string | null; description: string; category: string; service_line: string; unit_minutes: number; default_rate_cents: number }[];
  glAccounts: { id: number; code: string; name: string; type: string }[];
  vendors: { id: number; name: string; category: string | null }[];
  roles: { value: string; label: string }[];
}

/**
 * The lookup bundle is fetched once and shared process-wide — it backs every
 * select in the app and changes far less often than a page's lifetime.
 */
let lookupsPromise: Promise<Lookups> | null = null;
let lookupsCache: Lookups | null = null;

export function useLookups() {
  const [lookups, setLookups] = useState<Lookups | null>(lookupsCache);

  useEffect(() => {
    if (lookupsCache) return;
    lookupsPromise ??= api.get<Lookups>('/admin/lookups');
    let active = true;
    lookupsPromise
      .then((result) => {
        lookupsCache = result;
        if (active) setLookups(result);
      })
      .catch(() => {
        lookupsPromise = null;
      });
    return () => {
      active = false;
    };
  }, []);

  return lookups;
}
