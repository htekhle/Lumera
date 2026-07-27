-- =============================================================================
-- Lumera Health & Energy — ERP schema
--
-- Target: SQLite (better-sqlite3). The schema is written to be portable to
-- Postgres with minimal edits: no SQLite-only column affinities are relied on,
-- timestamps are ISO-8601 TEXT in UTC, and money is stored in integer cents to
-- keep arithmetic exact.
--
-- Conventions
--   *_at      ISO-8601 UTC timestamp, e.g. 2026-07-27T14:05:00Z
--   *_on      calendar date, YYYY-MM-DD (no time component, no timezone)
--   *_cents   integer minor units (USD)
--   status    lowercase snake_case enum enforced by CHECK constraints
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- Identity, access control and auditing
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id       INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  role              TEXT NOT NULL CHECK (role IN (
                      'general_manager','executive','clinical_director','ib_manager',
                      'prescriber','clinician','case_manager','billing_specialist',
                      'finance_manager','hr_manager','compliance_officer',
                      'facilities_manager','front_desk','auditor'
                    )),
  -- Additional permission keys granted beyond the role's baseline (JSON array).
  extra_permissions TEXT NOT NULL DEFAULT '[]',
  status            TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','suspended','disabled')),
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at     TEXT,
  failed_logins     INTEGER NOT NULL DEFAULT 0,
  locked_until      TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- Append-only. Every mutating request writes exactly one row; nothing deletes.
CREATE TABLE IF NOT EXISTS audit_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name    TEXT,
  action        TEXT NOT NULL,            -- create | update | delete | login | export | transition
  entity        TEXT NOT NULL,            -- table or logical resource name
  entity_id     TEXT,
  summary       TEXT,
  before_json   TEXT,
  after_json    TEXT,
  ip            TEXT,
  user_agent    TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log(actor_user_id);

-- -----------------------------------------------------------------------------
-- Organisation: locations, programs, integrated care teams
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS locations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL DEFAULT 'clinic'
                 CHECK (type IN ('clinic','admin','telehealth','community','energy_site','warehouse')),
  address1     TEXT,
  address2     TEXT,
  city         TEXT,
  state        TEXT,
  zip          TEXT,
  county       TEXT,
  phone        TEXT,
  fax          TEXT,
  timezone     TEXT NOT NULL DEFAULT 'America/Chicago',
  npi          TEXT,
  place_of_service_code TEXT,             -- CMS POS, e.g. 11 office / 02 telehealth
  square_feet  INTEGER,
  opened_on    TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','planned','closed')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS programs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  service_line  TEXT NOT NULL CHECK (service_line IN (
                  'psychiatry','therapy','addiction','childrens','case_management',
                  'crisis','telehealth','energy','administration'
                )),
  description   TEXT,
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  manager_id    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  gl_code       TEXT,
  capacity      INTEGER,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','paused','retired')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- The integrated-care "pod": prescriber + therapist + case manager under one
-- IB (Integrated Behavioral) Manager. This is the unit the service report log
-- rolls up to.
CREATE TABLE IF NOT EXISTS care_teams (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  ib_manager_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  prescriber_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  panel_target  INTEGER NOT NULL DEFAULT 120,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','forming','retired')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS care_team_members (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  care_team_id INTEGER NOT NULL REFERENCES care_teams(id) ON DELETE CASCADE,
  employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  team_role    TEXT NOT NULL CHECK (team_role IN (
                 'ib_manager','prescriber','therapist','case_manager','peer_support','intake'
               )),
  allocation_pct INTEGER NOT NULL DEFAULT 100,
  joined_on    TEXT,
  left_on      TEXT,
  UNIQUE (care_team_id, employee_id, team_role)
);

-- -----------------------------------------------------------------------------
-- Workforce
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS employees (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_no      TEXT NOT NULL UNIQUE,
  first_name       TEXT NOT NULL,
  last_name        TEXT NOT NULL,
  preferred_name   TEXT,
  credentials_suffix TEXT,                -- e.g. LCSW, APRN, MD, CSW
  email            TEXT UNIQUE COLLATE NOCASE,
  phone            TEXT,
  job_title        TEXT NOT NULL,
  discipline       TEXT CHECK (discipline IN (
                     'psychiatry','nursing','therapy','case_management','peer_support',
                     'billing','finance','hr','compliance','operations','facilities','it','energy'
                   )),
  employment_type  TEXT NOT NULL DEFAULT 'full_time'
                     CHECK (employment_type IN ('full_time','part_time','prn','contract','intern')),
  program_id       INTEGER REFERENCES programs(id) ON DELETE SET NULL,
  location_id      INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  supervisor_id    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  npi              TEXT,
  license_level    TEXT,                  -- independent | supervised | unlicensed
  hire_date        TEXT,
  termination_date TEXT,
  fte              REAL NOT NULL DEFAULT 1.0,
  comp_type        TEXT NOT NULL DEFAULT 'salary' CHECK (comp_type IN ('salary','hourly')),
  annual_salary_cents INTEGER,
  hourly_rate_cents   INTEGER,
  billable_target_hours REAL,             -- weekly direct-service expectation
  status           TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active','onboarding','leave','terminated')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
CREATE INDEX IF NOT EXISTS idx_employees_location ON employees(location_id);

-- Licensure, certification and clearance tracking. Expiry drives the compliance
-- dashboard, so `expires_on` is indexed.
CREATE TABLE IF NOT EXISTS credentials (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id   INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN (
                  'license','certification','dea','caqh','npi','cpr','cpi',
                  'background_check','tb_screening','immunization','malpractice','driver_license'
                )),
  name          TEXT NOT NULL,
  identifier    TEXT,
  issuing_body  TEXT,
  state         TEXT,
  issued_on     TEXT,
  expires_on    TEXT,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','expiring','expired','pending','revoked')),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_credentials_expiry ON credentials(expires_on);
CREATE INDEX IF NOT EXISTS idx_credentials_employee ON credentials(employee_id);

CREATE TABLE IF NOT EXISTS training_records (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  course       TEXT NOT NULL,
  category     TEXT CHECK (category IN ('hipaa','safety','clinical','ethics','ehr','de_escalation','orientation','energy')),
  required     INTEGER NOT NULL DEFAULT 1,
  completed_on TEXT,
  expires_on   TEXT,
  score        INTEGER,
  status       TEXT NOT NULL DEFAULT 'assigned'
                 CHECK (status IN ('assigned','in_progress','completed','overdue','waived')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_training_employee ON training_records(employee_id);

CREATE TABLE IF NOT EXISTS timesheets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id   INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  period_start  TEXT NOT NULL,
  period_end    TEXT NOT NULL,
  total_hours   REAL NOT NULL DEFAULT 0,
  billable_hours REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','submitted','approved','rejected','paid')),
  submitted_at  TEXT,
  approved_by   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  approved_at   TEXT,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (employee_id, period_start)
);

CREATE TABLE IF NOT EXISTS time_entries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  timesheet_id INTEGER REFERENCES timesheets(id) ON DELETE CASCADE,
  employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date    TEXT NOT NULL,
  hours        REAL NOT NULL,
  activity     TEXT NOT NULL DEFAULT 'direct_service'
                 CHECK (activity IN ('direct_service','documentation','supervision','travel',
                                     'training','admin','outreach','on_call','pto','holiday')),
  billable     INTEGER NOT NULL DEFAULT 0,
  program_id   INTEGER REFERENCES programs(id) ON DELETE SET NULL,
  notes        TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_time_entries_employee_date ON time_entries(employee_id, work_date);

CREATE TABLE IF NOT EXISTS pto_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('vacation','sick','personal','bereavement','fmla','unpaid','jury')),
  start_date   TEXT NOT NULL,
  end_date     TEXT NOT NULL,
  hours        REAL NOT NULL,
  reason       TEXT,
  status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','denied','cancelled')),
  decided_by   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  decided_at   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- -----------------------------------------------------------------------------
-- Payers, contracted rates and service codes
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS payers (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  name               TEXT NOT NULL,
  type               TEXT NOT NULL CHECK (type IN ('medicaid','medicare','commercial','eap','grant','self_pay')),
  payer_code         TEXT UNIQUE,
  plan_name          TEXT,
  phone              TEXT,
  portal_url         TEXT,
  timely_filing_days INTEGER NOT NULL DEFAULT 365,
  avg_days_to_pay    INTEGER,
  requires_auth      INTEGER NOT NULL DEFAULT 0,
  contract_start     TEXT,
  contract_end       TEXT,
  status             TEXT NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active','pending','terminated')),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS service_codes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL,            -- CPT / HCPCS
  modifier      TEXT,
  description   TEXT NOT NULL,
  service_line  TEXT NOT NULL,
  category      TEXT NOT NULL CHECK (category IN (
                  'evaluation','psychotherapy','medication_management','case_management',
                  'group','crisis','peer_support','testing','screening','travel','non_billable'
                )),
  unit_minutes  INTEGER NOT NULL DEFAULT 15,
  default_rate_cents INTEGER NOT NULL DEFAULT 0,
  requires_auth INTEGER NOT NULL DEFAULT 0,
  min_license_level TEXT,
  telehealth_eligible INTEGER NOT NULL DEFAULT 1,
  active        INTEGER NOT NULL DEFAULT 1,
  UNIQUE (code, modifier)
);

CREATE TABLE IF NOT EXISTS payer_rates (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  payer_id        INTEGER NOT NULL REFERENCES payers(id) ON DELETE CASCADE,
  service_code_id INTEGER NOT NULL REFERENCES service_codes(id) ON DELETE CASCADE,
  rate_cents      INTEGER NOT NULL,
  effective_from  TEXT NOT NULL,
  effective_to    TEXT,
  UNIQUE (payer_id, service_code_id, effective_from)
);

-- -----------------------------------------------------------------------------
-- Clients
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS clients (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  mrn               TEXT NOT NULL UNIQUE,
  first_name        TEXT NOT NULL,
  last_name         TEXT NOT NULL,
  preferred_name    TEXT,
  date_of_birth     TEXT NOT NULL,
  sex_at_birth      TEXT CHECK (sex_at_birth IN ('female','male','intersex','undisclosed')),
  gender_identity   TEXT,
  pronouns          TEXT,
  phone             TEXT,
  phone_alt         TEXT,
  email             TEXT,
  address1          TEXT,
  address2          TEXT,
  city              TEXT,
  state             TEXT DEFAULT 'KY',
  zip               TEXT,
  county            TEXT,
  preferred_language TEXT DEFAULT 'English',
  interpreter_needed INTEGER NOT NULL DEFAULT 0,
  emergency_contact_name  TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relation TEXT,
  guardian_name     TEXT,                 -- minors
  primary_location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  care_team_id      INTEGER REFERENCES care_teams(id) ON DELETE SET NULL,
  primary_clinician_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  case_manager_id   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  prescriber_id     INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  referral_source   TEXT,
  risk_level        TEXT NOT NULL DEFAULT 'low'
                      CHECK (risk_level IN ('low','moderate','high','critical')),
  status            TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('prospect','waitlist','active','on_hold','discharged','inactive')),
  consent_on_file   INTEGER NOT NULL DEFAULT 0,
  roi_on_file       INTEGER NOT NULL DEFAULT 0,   -- release of information
  portal_enabled    INTEGER NOT NULL DEFAULT 0,
  intake_date       TEXT,
  discharge_date    TEXT,
  notes             TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_clients_status ON clients(status);
CREATE INDEX IF NOT EXISTS idx_clients_team ON clients(care_team_id);
CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(last_name, first_name);

CREATE TABLE IF NOT EXISTS client_insurance (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  payer_id       INTEGER NOT NULL REFERENCES payers(id) ON DELETE RESTRICT,
  rank           TEXT NOT NULL DEFAULT 'primary' CHECK (rank IN ('primary','secondary','tertiary')),
  member_id      TEXT NOT NULL,
  group_number   TEXT,
  subscriber_name TEXT,
  relationship   TEXT DEFAULT 'self',
  copay_cents    INTEGER NOT NULL DEFAULT 0,
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  effective_from TEXT,
  effective_to   TEXT,
  verified_on    TEXT,
  status         TEXT NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active','inactive','termed','pending_verification')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_client_insurance_client ON client_insurance(client_id);

CREATE TABLE IF NOT EXISTS authorizations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id       INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  payer_id        INTEGER NOT NULL REFERENCES payers(id) ON DELETE RESTRICT,
  auth_number     TEXT NOT NULL,
  service_code_id INTEGER REFERENCES service_codes(id) ON DELETE SET NULL,
  units_authorized INTEGER NOT NULL,
  units_used      INTEGER NOT NULL DEFAULT 0,
  start_date      TEXT NOT NULL,
  end_date        TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','exhausted','expired','pending','denied')),
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_auth_client ON authorizations(client_id);

CREATE TABLE IF NOT EXISTS episodes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  program_id     INTEGER REFERENCES programs(id) ON DELETE SET NULL,
  episode_no     TEXT NOT NULL UNIQUE,
  admission_date TEXT NOT NULL,
  discharge_date TEXT,
  discharge_reason TEXT CHECK (discharge_reason IN (
                     'goals_met','transferred','moved','declined_services','lost_contact',
                     'higher_level_of_care','administrative','deceased'
                   )),
  level_of_care  TEXT,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_episodes_client ON episodes(client_id);

CREATE TABLE IF NOT EXISTS diagnoses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id   INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  icd10_code  TEXT NOT NULL,
  description TEXT NOT NULL,
  rank        TEXT NOT NULL DEFAULT 'primary' CHECK (rank IN ('primary','secondary','rule_out')),
  onset_date  TEXT,
  diagnosed_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved','ruled_out')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_diagnoses_client ON diagnoses(client_id);

CREATE TABLE IF NOT EXISTS treatment_plans (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id     INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  episode_id    INTEGER REFERENCES episodes(id) ON DELETE SET NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  effective_from TEXT NOT NULL,
  review_due_on TEXT,
  authored_by   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  approved_by   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  approved_at   TEXT,
  client_signed_on TEXT,
  summary       TEXT,
  status        TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','active','under_review','expired','superseded')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_plans_client ON treatment_plans(client_id);
CREATE INDEX IF NOT EXISTS idx_plans_review ON treatment_plans(review_due_on);

CREATE TABLE IF NOT EXISTS treatment_goals (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id       INTEGER NOT NULL REFERENCES treatment_plans(id) ON DELETE CASCADE,
  sequence      INTEGER NOT NULL DEFAULT 1,
  domain        TEXT,                     -- e.g. Mood, Housing, Recovery, Family
  goal          TEXT NOT NULL,
  objective     TEXT,
  intervention  TEXT,
  target_date   TEXT,
  progress_pct  INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','met','partially_met','deferred','discontinued'))
);
CREATE INDEX IF NOT EXISTS idx_goals_plan ON treatment_goals(plan_id);

-- -----------------------------------------------------------------------------
-- Access, scheduling and clinical documentation
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS referrals (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  referral_no    TEXT NOT NULL UNIQUE,
  received_at    TEXT NOT NULL,
  source_type    TEXT NOT NULL CHECK (source_type IN (
                   'self','family','primary_care','hospital','school','court','dcbs',
                   'employer_eap','crisis_line','community_agency','other'
                 )),
  source_name    TEXT,
  first_name     TEXT NOT NULL,
  last_name      TEXT NOT NULL,
  date_of_birth  TEXT,
  phone          TEXT,
  county         TEXT,
  service_requested TEXT,
  urgency        TEXT NOT NULL DEFAULT 'routine'
                   CHECK (urgency IN ('routine','urgent','emergent')),
  assigned_to    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  status         TEXT NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new','contacted','scheduled','admitted','declined','lost','duplicate')),
  first_contact_at TEXT,
  scheduled_at   TEXT,
  converted_client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  notes          TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_referrals_status ON referrals(status);

CREATE TABLE IF NOT EXISTS appointments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id       INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  employee_id     INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  location_id     INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  service_code_id INTEGER REFERENCES service_codes(id) ON DELETE SET NULL,
  starts_at       TEXT NOT NULL,
  ends_at         TEXT NOT NULL,
  modality        TEXT NOT NULL DEFAULT 'in_person'
                    CHECK (modality IN ('in_person','telehealth','phone','community','home')),
  room            TEXT,
  status          TEXT NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled','confirmed','checked_in','in_session',
                                      'completed','no_show','cancelled','rescheduled')),
  cancel_reason   TEXT,
  reminder_sent_at TEXT,
  notes           TEXT,
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_appt_starts ON appointments(starts_at);
CREATE INDEX IF NOT EXISTS idx_appt_employee ON appointments(employee_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appt_client ON appointments(client_id);

CREATE TABLE IF NOT EXISTS encounters (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id  INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  client_id       INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  employee_id     INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  episode_id      INTEGER REFERENCES episodes(id) ON DELETE SET NULL,
  service_code_id INTEGER REFERENCES service_codes(id) ON DELETE SET NULL,
  location_id     INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  encounter_date  TEXT NOT NULL,
  start_time      TEXT,
  end_time        TEXT,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  units           REAL NOT NULL DEFAULT 1,
  modality        TEXT NOT NULL DEFAULT 'in_person',
  place_of_service TEXT,
  note_template   TEXT NOT NULL DEFAULT 'soap'
                    CHECK (note_template IN ('soap','dap','birp','psych_eval','tcm','group','crisis')),
  subjective      TEXT,
  objective       TEXT,
  assessment      TEXT,
  plan            TEXT,
  mental_status   TEXT,
  risk_flag       TEXT NOT NULL DEFAULT 'none'
                    CHECK (risk_flag IN ('none','low','moderate','high','imminent')),
  note_status     TEXT NOT NULL DEFAULT 'draft'
                    CHECK (note_status IN ('draft','pending_signature','signed','cosign_required','cosigned','locked','voided')),
  signed_by       INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  signed_at       TEXT,
  cosigned_by     INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  cosigned_at     TEXT,
  billable        INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_encounters_client ON encounters(client_id, encounter_date DESC);
CREATE INDEX IF NOT EXISTS idx_encounters_status ON encounters(note_status);

-- =============================================================================
-- IB MANAGER SERVICE REPORT LOG
--
-- The operational spine of the integrated-care model. Every service an IB
-- Manager or their pod delivers is logged here, moves through a review and
-- approval workflow, and becomes the billing and compliance record of truth.
-- Nothing is hard-deleted: reports are voided so the log stays continuous.
-- =============================================================================

CREATE TABLE IF NOT EXISTS ib_service_reports (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  report_no         TEXT NOT NULL UNIQUE,   -- IBSR-2026-000123

  -- Who / where / when -------------------------------------------------------
  log_date          TEXT NOT NULL,          -- date of service
  ib_manager_id     INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  performed_by_id   INTEGER REFERENCES employees(id) ON DELETE SET NULL,  -- pod member who delivered it
  care_team_id      INTEGER REFERENCES care_teams(id) ON DELETE SET NULL,
  location_id       INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  program_id        INTEGER REFERENCES programs(id) ON DELETE SET NULL,

  -- Subject ------------------------------------------------------------------
  client_id         INTEGER REFERENCES clients(id) ON DELETE SET NULL,  -- null for non-client work
  episode_id        INTEGER REFERENCES episodes(id) ON DELETE SET NULL,

  -- What was delivered -------------------------------------------------------
  service_category  TEXT NOT NULL CHECK (service_category IN (
                      'case_management','care_coordination','psychiatric_support','therapy_support',
                      'crisis_response','outreach','collateral_contact','housing_support',
                      'benefits_navigation','transportation','school_liaison','court_liaison',
                      'discharge_planning','supervision','quality_review','administrative'
                    )),
  service_code_id   INTEGER REFERENCES service_codes(id) ON DELETE SET NULL,
  activity_summary  TEXT NOT NULL,
  modality          TEXT NOT NULL DEFAULT 'in_person'
                      CHECK (modality IN ('in_person','telehealth','phone','community','home','written')),
  place_of_service  TEXT,

  -- Time & units -------------------------------------------------------------
  start_time        TEXT,                   -- HH:MM local
  end_time          TEXT,
  duration_minutes  INTEGER NOT NULL DEFAULT 0,
  units             REAL NOT NULL DEFAULT 0,
  travel_minutes    INTEGER NOT NULL DEFAULT 0,
  travel_miles      REAL NOT NULL DEFAULT 0,

  -- Narrative ----------------------------------------------------------------
  participants      TEXT,                   -- JSON array of names/roles present
  collateral_contacts TEXT,
  presenting_situation TEXT,
  interventions     TEXT,
  client_response   TEXT,
  next_steps        TEXT,
  goal_ids          TEXT NOT NULL DEFAULT '[]',  -- JSON array of treatment_goals.id
  outcome_rating    INTEGER CHECK (outcome_rating BETWEEN 1 AND 5),
  risk_flag         TEXT NOT NULL DEFAULT 'none'
                      CHECK (risk_flag IN ('none','low','moderate','high','imminent')),
  follow_up_required INTEGER NOT NULL DEFAULT 0,
  follow_up_due_on  TEXT,

  -- Billing ------------------------------------------------------------------
  billable          INTEGER NOT NULL DEFAULT 1,
  billing_status    TEXT NOT NULL DEFAULT 'unbilled'
                      CHECK (billing_status IN ('non_billable','unbilled','ready','billed','paid','denied','written_off')),
  charge_cents      INTEGER NOT NULL DEFAULT 0,
  claim_id          INTEGER REFERENCES claims(id) ON DELETE SET NULL,
  authorization_id  INTEGER REFERENCES authorizations(id) ON DELETE SET NULL,

  -- Workflow -----------------------------------------------------------------
  status            TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','submitted','under_review','approved','returned','void')),
  submitted_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  submitted_at      TEXT,
  reviewed_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at       TEXT,
  review_notes      TEXT,
  approved_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at       TEXT,
  voided_by         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  voided_at         TEXT,
  void_reason       TEXT,

  -- Attestation --------------------------------------------------------------
  signature_name    TEXT,
  signature_at      TEXT,

  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  created_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by        INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_ibsr_log_date ON ib_service_reports(log_date DESC);
CREATE INDEX IF NOT EXISTS idx_ibsr_manager ON ib_service_reports(ib_manager_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_ibsr_client ON ib_service_reports(client_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_ibsr_status ON ib_service_reports(status);
CREATE INDEX IF NOT EXISTS idx_ibsr_billing ON ib_service_reports(billing_status);
CREATE INDEX IF NOT EXISTS idx_ibsr_team ON ib_service_reports(care_team_id, log_date DESC);

-- Immutable chain of custody for each report: who did what, when, and why.
CREATE TABLE IF NOT EXISTS ib_service_report_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id    INTEGER NOT NULL REFERENCES ib_service_reports(id) ON DELETE CASCADE,
  event        TEXT NOT NULL,              -- created | updated | submitted | approved | returned | voided | billed
  from_status  TEXT,
  to_status    TEXT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name   TEXT,
  notes        TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ibsr_events_report ON ib_service_report_events(report_id, created_at);

-- -----------------------------------------------------------------------------
-- Revenue cycle
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS claims (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_no        TEXT NOT NULL UNIQUE,
  client_id       INTEGER NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  payer_id        INTEGER NOT NULL REFERENCES payers(id) ON DELETE RESTRICT,
  service_from    TEXT NOT NULL,
  service_to      TEXT NOT NULL,
  billed_cents    INTEGER NOT NULL DEFAULT 0,
  allowed_cents   INTEGER NOT NULL DEFAULT 0,
  paid_cents      INTEGER NOT NULL DEFAULT 0,
  adjustment_cents INTEGER NOT NULL DEFAULT 0,
  patient_resp_cents INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','ready','submitted','accepted','rejected',
                                      'paid','partially_paid','denied','appealed','written_off')),
  submitted_on    TEXT,
  paid_on         TEXT,
  denial_code     TEXT,
  denial_reason   TEXT,
  clearinghouse_ref TEXT,
  era_ref         TEXT,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_payer ON claims(payer_id);
CREATE INDEX IF NOT EXISTS idx_claims_client ON claims(client_id);

CREATE TABLE IF NOT EXISTS claim_lines (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id        INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  encounter_id    INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
  ib_report_id    INTEGER REFERENCES ib_service_reports(id) ON DELETE SET NULL,
  service_code_id INTEGER REFERENCES service_codes(id) ON DELETE SET NULL,
  date_of_service TEXT NOT NULL,
  units           REAL NOT NULL DEFAULT 1,
  billed_cents    INTEGER NOT NULL DEFAULT 0,
  allowed_cents   INTEGER NOT NULL DEFAULT 0,
  paid_cents      INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','paid','denied','adjusted'))
);
CREATE INDEX IF NOT EXISTS idx_claim_lines_claim ON claim_lines(claim_id);

CREATE TABLE IF NOT EXISTS payments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id     INTEGER REFERENCES claims(id) ON DELETE SET NULL,
  client_id    INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  payer_id     INTEGER REFERENCES payers(id) ON DELETE SET NULL,
  type         TEXT NOT NULL DEFAULT 'insurance'
                 CHECK (type IN ('insurance','patient','adjustment','refund','grant')),
  amount_cents INTEGER NOT NULL,
  method       TEXT CHECK (method IN ('eft','check','card','cash','era','writeoff')),
  received_on  TEXT NOT NULL,
  reference    TEXT,
  posted_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes        TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_received ON payments(received_on DESC);

-- -----------------------------------------------------------------------------
-- Finance: ledger, budgets, payables, expenses
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS gl_accounts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('asset','liability','equity','revenue','expense')),
  parent_id  INTEGER REFERENCES gl_accounts(id) ON DELETE SET NULL,
  active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_no    TEXT NOT NULL UNIQUE,
  entry_date  TEXT NOT NULL,
  memo        TEXT,
  source      TEXT NOT NULL DEFAULT 'manual'
                CHECK (source IN ('manual','ar','ap','payroll','depreciation','energy')),
  status      TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('draft','posted','void')),
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id    INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id  INTEGER NOT NULL REFERENCES gl_accounts(id) ON DELETE RESTRICT,
  program_id  INTEGER REFERENCES programs(id) ON DELETE SET NULL,
  location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  debit_cents  INTEGER NOT NULL DEFAULT 0,
  credit_cents INTEGER NOT NULL DEFAULT 0,
  memo        TEXT
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(entry_id);

CREATE TABLE IF NOT EXISTS budgets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  fiscal_year  INTEGER NOT NULL,
  period_month INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  program_id   INTEGER REFERENCES programs(id) ON DELETE CASCADE,
  location_id  INTEGER REFERENCES locations(id) ON DELETE CASCADE,
  account_id   INTEGER REFERENCES gl_accounts(id) ON DELETE CASCADE,
  budget_cents INTEGER NOT NULL DEFAULT 0,
  actual_cents INTEGER NOT NULL DEFAULT 0,
  UNIQUE (fiscal_year, period_month, program_id, account_id)
);

CREATE TABLE IF NOT EXISTS vendors (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  category      TEXT CHECK (category IN (
                  'clinical_supplies','office','it','facilities','utilities','energy',
                  'professional_services','staffing','insurance','marketing','other'
                )),
  contact_name  TEXT,
  email         TEXT,
  phone         TEXT,
  address       TEXT,
  tax_id        TEXT,
  payment_terms TEXT DEFAULT 'net_30',
  w9_on_file    INTEGER NOT NULL DEFAULT 0,
  insurance_expires_on TEXT,
  rating        INTEGER CHECK (rating BETWEEN 1 AND 5),
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','pending_review','suspended','inactive')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  po_no         TEXT NOT NULL UNIQUE,
  vendor_id     INTEGER NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  program_id    INTEGER REFERENCES programs(id) ON DELETE SET NULL,
  requested_by  INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  approved_by   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  approved_at   TEXT,
  order_date    TEXT NOT NULL,
  expected_on   TEXT,
  received_on   TEXT,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  tax_cents     INTEGER NOT NULL DEFAULT 0,
  total_cents   INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','pending_approval','approved','ordered',
                                    'partially_received','received','cancelled','closed')),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(status);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  po_id       INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  sku         TEXT,
  quantity    REAL NOT NULL DEFAULT 1,
  unit_cents  INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  received_qty REAL NOT NULL DEFAULT 0,
  account_id  INTEGER REFERENCES gl_accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ap_invoices (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no  TEXT NOT NULL,
  vendor_id   INTEGER NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  po_id       INTEGER REFERENCES purchase_orders(id) ON DELETE SET NULL,
  issue_date  TEXT NOT NULL,
  due_date    TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  paid_cents  INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','scheduled','paid','partially_paid','disputed','void')),
  paid_on     TEXT,
  account_id  INTEGER REFERENCES gl_accounts(id) ON DELETE SET NULL,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (vendor_id, invoice_no)
);
CREATE INDEX IF NOT EXISTS idx_ap_due ON ap_invoices(due_date);

CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  incurred_on  TEXT NOT NULL,
  category     TEXT NOT NULL CHECK (category IN (
                 'mileage','meals','lodging','training','supplies','licensure','other'
               )),
  description  TEXT,
  amount_cents INTEGER NOT NULL,
  miles        REAL,
  receipt_ref  TEXT,
  status       TEXT NOT NULL DEFAULT 'submitted'
                 CHECK (status IN ('draft','submitted','approved','rejected','reimbursed')),
  approved_by  INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  reimbursed_on TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- -----------------------------------------------------------------------------
-- Assets, facilities and the energy division
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS assets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_tag     TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL CHECK (category IN (
                  'it_hardware','clinical_equipment','furniture','vehicle','facility',
                  'hvac','solar_pv','battery_storage','generator','ev_charger','network','other'
                )),
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  assigned_to   INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  vendor_id     INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  manufacturer  TEXT,
  model         TEXT,
  serial_number TEXT,
  purchase_on   TEXT,
  cost_cents    INTEGER NOT NULL DEFAULT 0,
  useful_life_months INTEGER,
  warranty_expires_on TEXT,
  service_interval_days INTEGER,
  last_service_on TEXT,
  next_service_on TEXT,
  capacity_kw   REAL,                     -- solar / storage / generator rating
  status        TEXT NOT NULL DEFAULT 'in_service'
                  CHECK (status IN ('in_service','in_repair','standby','retired','lost','disposed')),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_assets_next_service ON assets(next_service_on);
CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category);

CREATE TABLE IF NOT EXISTS asset_service_logs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id     INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  service_on   TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('preventive','corrective','inspection','calibration','upgrade')),
  performed_by TEXT,
  vendor_id    INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  cost_cents   INTEGER NOT NULL DEFAULT 0,
  downtime_hours REAL NOT NULL DEFAULT 0,
  findings     TEXT,
  next_due_on  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_asset_logs_asset ON asset_service_logs(asset_id, service_on DESC);

CREATE TABLE IF NOT EXISTS energy_meters (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  meter_no    TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  asset_id    INTEGER REFERENCES assets(id) ON DELETE SET NULL,
  type        TEXT NOT NULL CHECK (type IN ('electric','gas','water','solar_pv','battery','ev_charger')),
  direction   TEXT NOT NULL DEFAULT 'consumption'
                CHECK (direction IN ('consumption','generation')),
  unit        TEXT NOT NULL DEFAULT 'kWh',
  utility     TEXT,
  account_ref TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive'))
);

CREATE TABLE IF NOT EXISTS energy_readings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  meter_id    INTEGER NOT NULL REFERENCES energy_meters(id) ON DELETE CASCADE,
  period_start TEXT NOT NULL,
  period_end  TEXT NOT NULL,
  quantity    REAL NOT NULL,
  cost_cents  INTEGER NOT NULL DEFAULT 0,
  demand_kw   REAL,
  co2e_kg     REAL,
  source      TEXT NOT NULL DEFAULT 'utility_bill'
                CHECK (source IN ('utility_bill','meter_read','inverter','estimate')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_energy_readings_meter ON energy_readings(meter_id, period_start);

CREATE TABLE IF NOT EXISTS inventory_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sku           TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  category      TEXT,
  unit          TEXT NOT NULL DEFAULT 'each',
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  on_hand       REAL NOT NULL DEFAULT 0,
  reorder_point REAL NOT NULL DEFAULT 0,
  reorder_qty   REAL NOT NULL DEFAULT 0,
  unit_cost_cents INTEGER NOT NULL DEFAULT 0,
  vendor_id     INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  is_controlled INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','discontinued'))
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  moved_on    TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('receipt','issue','adjustment','transfer','waste')),
  quantity    REAL NOT NULL,
  location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  reference   TEXT,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- -----------------------------------------------------------------------------
-- Compliance, quality and risk
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS incidents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_no    TEXT NOT NULL UNIQUE,
  occurred_at    TEXT NOT NULL,
  discovered_at  TEXT,
  location_id    INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  employee_id    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  reported_by    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  type           TEXT NOT NULL CHECK (type IN (
                   'medication_error','client_injury','staff_injury','hipaa_breach','privacy',
                   'behavioral','elopement','suicide_attempt','death','grievance',
                   'property_damage','vehicle','safety_hazard','other'
                 )),
  severity       TEXT NOT NULL DEFAULT 'low'
                   CHECK (severity IN ('low','moderate','high','sentinel')),
  description    TEXT NOT NULL,
  immediate_action TEXT,
  root_cause     TEXT,
  corrective_action TEXT,
  reportable_to  TEXT,                    -- e.g. Cabinet for Health and Family Services
  reported_on    TEXT,
  status         TEXT NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open','investigating','corrective_action','closed')),
  closed_by      INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  closed_at      TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_occurred ON incidents(occurred_at DESC);

CREATE TABLE IF NOT EXISTS audits (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_no      TEXT NOT NULL UNIQUE,
  type          TEXT NOT NULL CHECK (type IN ('carf','chart_audit','medicaid','hipaa','financial','internal','payer')),
  scope         TEXT NOT NULL,
  period_start  TEXT,
  period_end    TEXT,
  auditor       TEXT,
  lead_id       INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  sample_size   INTEGER,
  score_pct     REAL,
  findings_count INTEGER NOT NULL DEFAULT 0,
  due_on        TEXT,
  status        TEXT NOT NULL DEFAULT 'planned'
                  CHECK (status IN ('planned','in_progress','findings_issued','remediation','closed')),
  summary       TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_findings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id    INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  reference   TEXT,
  severity    TEXT NOT NULL DEFAULT 'minor'
                CHECK (severity IN ('observation','minor','major','critical')),
  finding     TEXT NOT NULL,
  standard    TEXT,
  owner_id    INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  due_on      TEXT,
  remediation TEXT,
  status      TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','in_progress','resolved','accepted_risk'))
);

CREATE TABLE IF NOT EXISTS policies (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  category      TEXT CHECK (category IN ('clinical','hr','privacy','safety','finance','it','governance','energy')),
  version       TEXT NOT NULL DEFAULT '1.0',
  owner_id      INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  effective_on  TEXT,
  review_due_on TEXT,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('draft','active','under_review','retired')),
  summary       TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- -----------------------------------------------------------------------------
-- Cross-cutting: documents, tasks, announcements
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS documents (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type  TEXT NOT NULL,
  entity_id    INTEGER,
  name         TEXT NOT NULL,
  category     TEXT CHECK (category IN (
                 'consent','roi','insurance_card','assessment','plan','correspondence',
                 'invoice','contract','credential','policy','incident','other'
               )),
  mime_type    TEXT,
  size_bytes   INTEGER,
  storage_key  TEXT,
  confidential INTEGER NOT NULL DEFAULT 1,
  uploaded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  expires_on   TEXT
);
CREATE INDEX IF NOT EXISTS idx_documents_entity ON documents(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  description TEXT,
  entity_type TEXT,
  entity_id   INTEGER,
  assignee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  due_on      TEXT,
  priority    TEXT NOT NULL DEFAULT 'normal'
                CHECK (priority IN ('low','normal','high','urgent')),
  status      TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','in_progress','blocked','done','cancelled')),
  completed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id, status);

CREATE TABLE IF NOT EXISTS announcements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  severity    TEXT NOT NULL DEFAULT 'info'
                CHECK (severity IN ('info','success','warning','critical')),
  audience    TEXT NOT NULL DEFAULT 'all',
  published_at TEXT,
  expires_at  TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Key/value organisation settings surfaced in the Admin module.
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'general',
  label       TEXT,
  description TEXT,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
