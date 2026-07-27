import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Command,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useDismiss, useTheme } from '../lib/hooks';
import { ALL_NAV_ITEMS, NAVIGATION } from '../lib/navigation';
import { Avatar, IconButton, cx } from './ui';

/** The Lumera mark: a luminous aperture, drawn rather than imported. */
function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id="lumera-mark" x1="4" y1="3" x2="27" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="rgb(var(--brand-300))" />
          <stop offset="0.55" stopColor="rgb(var(--brand-500))" />
          <stop offset="1" stopColor="rgb(var(--brand-700))" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5c7.456 0 13.5 6.044 13.5 13.5S23.456 29.5 16 29.5 2.5 23.456 2.5 16 8.544 2.5 16 2.5Z"
        stroke="url(#lumera-mark)"
        strokeWidth="2.4"
        opacity="0.35"
      />
      <path
        d="M16 6.5c5.247 0 9.5 4.253 9.5 9.5s-4.253 9.5-9.5 9.5"
        stroke="url(#lumera-mark)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="4" fill="url(#lumera-mark)" />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { session, signOut, can } = useAuth();
  const [theme, setTheme] = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();

  // Route changes should always dismiss the mobile drawer.
  useEffect(() => setMobileOpen(false), [location.pathname]);

  // ⌘K / Ctrl-K opens the command palette from anywhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const sections = useMemo(
    () =>
      NAVIGATION.map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          const [module, action] = item.permission.split(':');
          return can(module, action);
        }),
      })).filter((section) => section.items.length > 0),
    [can],
  );

  return (
    <div className="flex h-full bg-canvas">
      {/* Sidebar */}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-hairline bg-surface',
          'transition-transform duration-300 ease-standard lg:translate-x-0',
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
          <Logo className="h-7 w-7" />
          <div className="min-w-0 leading-none">
            <p className="text-sm font-semibold tracking-tight text-ink">Lumera</p>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-faint">
              Health &amp; Energy
            </p>
          </div>
          <IconButton label="Close navigation" className="ml-auto lg:hidden" onClick={() => setMobileOpen(false)}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 pb-4">
          {sections.map((section) => (
            <div key={section.label} className="mb-4">
              <p className="px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        cx(
                          'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] font-medium',
                          'transition-colors duration-150',
                          isActive
                            ? 'bg-brand-500/[0.10] text-brand-600'
                            : 'text-muted hover:bg-surface-sunken hover:text-ink',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span className="absolute -left-2.5 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-500" />
                          )}
                          <item.icon className="h-[15px] w-[15px] shrink-0" strokeWidth={2} />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Account */}
        <div className="shrink-0 border-t border-hairline p-2.5">
          <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5">
            <Avatar name={session?.user.displayName ?? '?'} size="sm" />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-xs font-medium text-ink">{session?.user.displayName}</p>
              <p className="truncate text-[10px] text-faint">{session?.user.roleLabel}</p>
            </div>
            <IconButton label="Sign out" onClick={() => void signOut()}>
              <LogOut className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[rgb(var(--shadow))]/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-hairline frost px-4 sm:px-6">
          <IconButton label="Open navigation" className="lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="h-4 w-4" />
          </IconButton>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="group flex h-8 flex-1 items-center gap-2 rounded-lg bg-surface-sunken px-2.5 text-left text-xs text-faint ring-1 ring-transparent transition-all hover:ring-hairline sm:max-w-xs"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="flex-1 truncate">Jump to…</span>
            <kbd className="hidden items-center gap-0.5 rounded border border-hairline bg-surface px-1 py-px font-sans text-[10px] text-faint sm:inline-flex">
              <Command className="h-2.5 w-2.5" />K
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-1">
            <IconButton
              label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </IconButton>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1500px] animate-fade-rise">{children}</div>
        </main>
      </div>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

/** ⌘K navigation. Deliberately keyboard-first: type, arrow, enter. */
function CommandPalette({ onClose }: { onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [cursor, setCursor] = useState(0);
  const navigate = useNavigate();
  const { can } = useAuth();
  const ref = useDismiss<HTMLDivElement>(onClose);

  const results = useMemo(() => {
    const permitted = ALL_NAV_ITEMS.filter((item) => {
      const [module, action] = item.permission.split(':');
      return can(module, action);
    });
    const needle = term.trim().toLowerCase();
    if (!needle) return permitted.slice(0, 9);
    return permitted
      .filter(
        (item) =>
          item.label.toLowerCase().includes(needle) ||
          item.hint?.toLowerCase().includes(needle),
      )
      .slice(0, 9);
  }, [term, can]);

  useEffect(() => setCursor(0), [term]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCursor((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && results[cursor]) {
      event.preventDefault();
      navigate(results[cursor].to);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div className="fixed inset-0 animate-fade-in bg-[rgb(var(--shadow))]/45 backdrop-blur-[2px]" aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-label="Command palette"
        className="relative w-full max-w-lg animate-scale-in overflow-hidden rounded-2xl bg-surface shadow-xl ring-1 ring-hairline"
      >
        <div className="flex items-center gap-2.5 border-b border-hairline px-4">
          <Search className="h-4 w-4 shrink-0 text-faint" />
          <input
            autoFocus
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search modules…"
            className="h-12 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
          />
          <kbd className="rounded border border-hairline px-1.5 py-0.5 text-[10px] text-faint">esc</kbd>
        </div>

        <ul className="max-h-[320px] overflow-y-auto p-1.5">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-xs text-faint">No matching modules</li>
          )}
          {results.map((item, index) => (
            <li key={item.to}>
              <button
                type="button"
                onMouseEnter={() => setCursor(index)}
                onClick={() => {
                  navigate(item.to);
                  onClose();
                }}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                  index === cursor ? 'bg-brand-500/[0.10]' : 'hover:bg-surface-sunken',
                )}
              >
                <item.icon
                  className={cx('h-4 w-4 shrink-0', index === cursor ? 'text-brand-600' : 'text-faint')}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{item.label}</span>
                  {item.hint && <span className="block truncate text-[11px] text-faint">{item.hint}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
