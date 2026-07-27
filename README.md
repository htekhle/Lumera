# Lumera ERP

Enterprise resource planning for **Lumera Health & Energy** — an integrated
behavioural health provider serving Western Kentucky (Paducah, Murray and
Mayfield), plus the energy estate across its sites.

The system is built around the way the business actually runs: psychiatry,
therapy, addiction recovery and targeted case management operate as one
coordinated team, and the **IB Manager Service Report Log** is the record of
what that team delivered.

---

## Quick start

```bash
npm install
npm run seed -- --force     # build a complete demo tenant
npm run dev                 # API on :4000, web client on :5173
```

Open http://localhost:5173 and sign in:

| Role | Email | Password |
| --- | --- | --- |
| **General Manager** (full access, including editing) | `gm@onelumera.com` | `Lumera!GM2026` |
| IB Manager | `camille.hodge@onelumera.com` | `Lumera!GM2026` |
| Billing Specialist | `tonya.puckett@onelumera.com` | `Lumera!GM2026` |
| Compliance Officer | `gregory.barnhill@onelumera.com` | `Lumera!GM2026` |

Every seeded account shares that password. Sign in as different roles to see
the permission model change what is visible and editable.

### Production build

```bash
npm run build               # compiles the API and bundles the client
npm start                   # single service on :4000, serving the built client
```

---

## The IB Manager Service Report Log

The flagship module, and the operational spine of the integrated-care model.
Every service an IB Manager's pod delivers is logged here, reviewed, and only
then released to billing.

```
draft ──submit──▶ submitted ──start review──▶ under_review ──approve──▶ approved
  ▲                                                │
  └──────────── reopen ──── returned ◀── return ───┘

any state ──void──▶ void        (terminal; the entry stays in the log)
```

Design decisions worth knowing:

- **Nothing is hard-deleted.** An approved report is the billing record of
  truth, so correcting one means voiding it and logging a replacement. The log
  stays continuous, which is what makes it usable as evidence in a Medicaid or
  CARF audit.
- **Submission is an attestation.** The author types their name; the API
  refuses to submit without a service summary, a duration and a signature.
- **Approval releases billing.** A billable report moves to the billing queue
  the moment it is approved — that transition is the only way it gets there.
- **Units and value are derived, never typed.** Minutes are floored against the
  service code's unit length, then priced at the client's contracted payer rate
  where one exists, falling back to the standard rate.
- **Every state change is recorded twice** — once in the report's own event
  chain (shown as its History) and once in the global audit trail.

Managers can clear a review queue with bulk approve/return; reports that cannot
legally make the transition are skipped and reported back rather than failing
the whole batch.

---

## Modules

| Area | Modules |
| --- | --- |
| **Overview** | Command Center, Service Report Log, Tasks |
| **Care delivery** | Clients, Scheduling, Clinical Notes, Treatment Plans, Referrals & Intake, Care Teams |
| **Revenue cycle** | Claims, Payments, Authorizations, Payers, Service Codes |
| **Workforce** | Staff Directory, Credentials, Timesheets |
| **Finance** | Budgets, Payables, Expenses, Purchase Orders, Vendors |
| **Operations** | Assets, Energy, Inventory, Locations |
| **Governance** | Incidents, Audits, Policies, Reports, Audit Trail |
| **Administration** | Users & Roles, Programs, Settings |

The **Command Center** ranks everything needing attention across all of them —
expired credentials, unsigned notes past 72 hours, denied claims, authorizations
running out, plans due for review — so the working day starts from one screen.

---

## Roles and permissions

Permissions are `module:action` pairs (`read`, `write`, `delete`, `approve`,
`export`). A role's grant list may use the wildcards `*` or `module:*`.

**General Manager holds `*`** — every action on every module, including user
management and configuration.

Fourteen roles ship configured: Executive, Clinical Director, IB Manager,
Prescriber, Clinician, Targeted Case Manager, Billing Specialist, Finance
Manager, HR Manager, Compliance Officer, Facilities Manager, Front Desk and
Auditor (read-everything, change-nothing).

The matrix is enforced in two places that cannot disagree: the API rejects a
request the role cannot make, and the client hides what the role cannot reach.
`Admin → Users & Roles → Role matrix` renders the whole grid.

Two guards protect against lockout: you cannot change your own role or disable
your own account, and the last active General Manager cannot be demoted.

---

## Architecture

```
server/          Express + SQLite (better-sqlite3), TypeScript
  src/db/        schema.sql, connection, seed
  src/lib/       auth (JWT), RBAC, audit, HTTP helpers, resource factory
  src/routes/    auth, ib-reports, analytics, admin, resources
web/             React 18 + Vite + Tailwind, TypeScript
  src/components/ design system, DataTable, ResourcePage, AppShell
  src/pages/     dashboard, IB log, module screens, admin
  src/lib/       API client, auth context, formatting, status tokens
```

**Why SQLite.** better-sqlite3 is synchronous, so each request runs its queries
in a single tick with no connection pool to starve, and multi-table writes get
real transactions for free. The schema is written to port to Postgres with
minimal edits: ISO-8601 UTC timestamps, integer cents for money, and no
reliance on SQLite-only column affinities.

**The resource factory.** Most ERP modules are the same shape — filter a table,
open a record, edit it. `server/src/lib/resource.ts` turns a declaration
(joins, searchable columns, filters, Zod schemas) into a permission-checked,
audited REST router; `web/src/components/ResourcePage.tsx` does the same on the
client. Adding a module is a config object, not a new pair of files to keep in
sync. Every value reaching SQL is either a bound parameter or a column name
checked against that module's own whitelist.

**Money is integer cents everywhere**, formatted only at the edge.

---

## Data model

Roughly 45 tables covering identity and audit, organisation (locations,
programs, care teams), workforce (employees, credentials, training, timesheets,
PTO), clients (demographics, insurance, authorizations, episodes, diagnoses,
treatment plans and goals), access and delivery (referrals, appointments,
encounters), **the IB service report log and its event chain**, revenue cycle
(claims, claim lines, payments, payers, service codes, contracted rates),
finance (GL accounts, journals, budgets, vendors, purchase orders, payables,
expenses), operations (assets, service logs, energy meters and readings,
inventory) and governance (incidents, audits, findings, policies, documents,
tasks).

The seed builds a coherent tenant — around 63 employees across four integrated
pods, 260 clients, 1,300+ service reports spread across the review workflow,
500+ claims with realistic denials, two years of energy readings, and
deliberately seeded compliance problems (expired licences, overdue plan
reviews, exhausted authorizations) so the alerting has something true to say.
Randomness is seeded, so repeated runs produce identical data.

---

## Security

- Bcrypt password hashing; JWT bearer tokens, also set as an httpOnly cookie.
- Account lockout after 8 failed sign-ins; sign-in failures return one generic
  message so the endpoint cannot enumerate accounts.
- Password policy enforced server-side (12+ characters, mixed case, a digit).
- Append-only audit log capturing actor, action, entity, before/after state, IP
  and user agent for every mutation, export and sign-in.
- Conservative response headers; CORS restricted to configured origins.

Set `JWT_SECRET` in production — the server refuses to boot with the
development default.

### Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `DATABASE_PATH` | `./data/lumera.db` | SQLite file |
| `JWT_SECRET` | dev default | Token signing secret (**required in production**) |
| `ACCESS_TOKEN_TTL` | `43200` | Access token lifetime, seconds |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed origins |
| `SERVE_WEB_DIST` | `true` | Serve the built client from the API process |

---

## Design

A single token set in `web/src/styles/index.css` drives both colour schemes, so
Tailwind classes stay semantic (`bg-surface`, `text-muted`) rather than literal.
Dark mode is not a filter over light: surfaces get their own luminance ramp so
elevation still reads.

Status colour lives in exactly one place (`web/src/lib/status.ts`), which is
what stops "approved" being green on one screen and blue on the next.

Also: a restrained type ramp with tightening tracking at display sizes, tabular
figures wherever numbers stack in a column, layered low-opacity shadows,
`⌘K` command palette, full keyboard focus rings, and
`prefers-reduced-motion` respected throughout.

---

## Notes and limitations

- Document management stores metadata and a storage key; no blob store is
  wired up.
- Claim generation from approved reports is modelled in the seed; the
  production path would be an 837P export to a clearinghouse.
- No multi-tenancy — the schema models a single organisation.
