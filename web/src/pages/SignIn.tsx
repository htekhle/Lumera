import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, Input } from '../components/ui';

/** Accounts offered as one-click fills so the demo tenant is explorable. */
const DEMO_ACCOUNTS = [
  { email: 'gm@onelumera.com', role: 'General Manager', note: 'Full access, including editing' },
  { email: 'camille.hodge@onelumera.com', role: 'IB Manager', note: 'Owns the service report log' },
  { email: 'tonya.puckett@onelumera.com', role: 'Billing Specialist', note: 'Revenue cycle only' },
  { email: 'gregory.barnhill@onelumera.com', role: 'Compliance Officer', note: 'Quality and audit' },
];

const DEMO_PASSWORD = 'Lumera!GM2026';

export function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('gm@onelumera.com');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Unable to sign in. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-[rgb(var(--brand-900))] lg:block">
        <div
          className="absolute inset-0 opacity-90"
          style={{
            background:
              'radial-gradient(120% 90% at 12% 8%, rgb(var(--brand-500) / 0.55) 0%, transparent 58%),' +
              'radial-gradient(100% 80% at 88% 96%, rgb(var(--accent) / 0.42) 0%, transparent 62%),' +
              'linear-gradient(155deg, rgb(var(--brand-900)), rgb(6 22 30))',
          }}
        />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="h-8 w-8" fill="none" aria-hidden>
              <path
                d="M16 2.5c7.456 0 13.5 6.044 13.5 13.5S23.456 29.5 16 29.5 2.5 23.456 2.5 16 8.544 2.5 16 2.5Z"
                stroke="white"
                strokeWidth="2.2"
                opacity="0.35"
              />
              <path
                d="M16 6.5c5.247 0 9.5 4.253 9.5 9.5s-4.253 9.5-9.5 9.5"
                stroke="white"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx="16" cy="16" r="4" fill="white" />
            </svg>
            <div className="leading-none">
              <p className="text-base font-semibold tracking-tight">Lumera</p>
              <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">
                Health &amp; Energy
              </p>
            </div>
          </div>

          <div className="max-w-md">
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight">
              One system for the whole of care.
            </h1>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              Psychiatry, therapy, recovery and targeted case management run as one coordinated
              team across Western Kentucky — with the service report log, revenue cycle,
              workforce and energy estate in a single record of truth.
            </p>

            <dl className="mt-10 grid grid-cols-3 gap-6">
              {[
                ['3', 'Clinics'],
                ['8', 'Counties served'],
                ['1', 'Integrated record'],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="text-2xl font-semibold tracking-tight">{value}</dt>
                  <dd className="mt-1 text-[11px] uppercase tracking-wide text-white/50">{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <p className="flex items-center gap-2 text-[11px] text-white/45">
            <ShieldCheck className="h-3.5 w-3.5" />
            Protected health information. Access is logged and audited.
          </p>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-canvas px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h2>
            <p className="mt-1.5 text-sm text-muted">Enter your Lumera credentials to continue.</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Email address">
              <Input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoFocus
              />
            </Field>

            <Field label="Password">
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-lg bg-critical/10 px-3 py-2 text-xs text-critical">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              className="w-full"
            >
              Sign in
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <div className="mt-10">
            <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
              Demo accounts
            </p>
            <div className="space-y-1.5">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(DEMO_PASSWORD);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2 text-left ring-1 ring-hairline transition-colors hover:bg-surface-sunken"
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-ink">{account.role}</span>
                    <span className="block truncate text-[11px] text-faint">{account.note}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-medium text-brand-600">Use</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-faint">
              All demo accounts share the password{' '}
              <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-[10px] text-muted">
                {DEMO_PASSWORD}
              </code>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
