/**
 * Seeds a complete, self-consistent demo tenant for Lumera Health & Energy.
 *
 * The dataset models the real shape of the business — an integrated behavioural
 * health provider across Western Kentucky, plus the energy assets on its sites —
 * so every dashboard, queue and report has something meaningful to show.
 *
 * Randomness is seeded, so repeated runs produce identical data.
 *
 *   npm run seed              # seeds only if the database is empty
 *   npm run seed -- --force   # wipes and reseeds
 */
import { db, migrate, tableIsEmpty, transact } from './index.js';
import { hashPassword } from '../lib/auth.js';

// -----------------------------------------------------------------------------
// Deterministic pseudo-randomness (mulberry32)
// -----------------------------------------------------------------------------

let state = 0x9e3779b9;
function random(): number {
  state |= 0;
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => Math.floor(random() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
const chance = (probability: number) => random() < probability;
const sample = <T>(items: readonly T[], count: number): T[] => {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) out.push(...pool.splice(int(0, pool.length - 1), 1));
  return out;
};

const DAY_MS = 86_400_000;
const TODAY = new Date('2026-07-27T00:00:00Z');

/** ISO date `n` days from today (negative = past). */
const dateAt = (offsetDays: number): string =>
  new Date(TODAY.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10);
const timestampAt = (offsetDays: number, hour = 9, minute = 0): string => {
  const date = new Date(TODAY.getTime() + offsetDays * DAY_MS);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
};
const clockTime = (hour: number, minute: number) =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** Inserts a row and returns its new id. */
function insert(table: string, row: Record<string, unknown>): number {
  const fields = Object.keys(row).filter((key) => row[key] !== undefined);
  const info = db
    .prepare(
      `INSERT INTO ${table} (${fields.join(', ')})
       VALUES (${fields.map((field) => `@${field}`).join(', ')})`,
    )
    .run(row);
  return Number(info.lastInsertRowid);
}

// -----------------------------------------------------------------------------
// Reference data
// -----------------------------------------------------------------------------

const FIRST_NAMES = [
  'James','Mary','Robert','Patricia','John','Jennifer','Michael','Linda','David','Elizabeth',
  'William','Barbara','Richard','Susan','Joseph','Jessica','Thomas','Sarah','Charles','Karen',
  'Christopher','Nancy','Daniel','Lisa','Matthew','Betty','Anthony','Margaret','Mark','Sandra',
  'Donald','Ashley','Steven','Kimberly','Andrew','Emily','Paul','Donna','Joshua','Michelle',
  'Kenneth','Carol','Kevin','Amanda','Brian','Dorothy','George','Melissa','Timothy','Deborah',
  'Dustin','Brittany','Cody','Whitney','Tyler','Hannah','Austin','Kayla','Logan','Savannah',
  'Marcus','Latoya','DeShawn','Imani','Xavier','Aaliyah','Miguel','Rosa','Diego','Elena',
];

const LAST_NAMES = [
  'Smith','Johnson','Williams','Brown','Jones','Garcia','Miller','Davis','Rodriguez','Martinez',
  'Hernandez','Lopez','Gonzalez','Wilson','Anderson','Thomas','Taylor','Moore','Jackson','Martin',
  'Lee','Perez','Thompson','White','Harris','Sanchez','Clark','Ramirez','Lewis','Robinson',
  'Walker','Young','Allen','King','Wright','Scott','Torres','Nguyen','Hill','Flores',
  'Hodge','Tucker','Bryant','Cavanaugh','Puckett','Sanderson','Whitfield','Overstreet','Barnhill','Coursey',
];

const KY_COUNTIES = [
  'McCracken','Calloway','Graves','Marshall','Ballard','Carlisle','Hickman','Fulton',
  'Livingston','Lyon','Trigg','Caldwell','Crittenden','Muhlenberg','Hopkins',
];

const CITIES: Record<string, { city: string; zip: string }> = {
  McCracken: { city: 'Paducah', zip: '42001' },
  Calloway: { city: 'Murray', zip: '42071' },
  Graves: { city: 'Mayfield', zip: '42066' },
  Marshall: { city: 'Benton', zip: '42025' },
  Ballard: { city: 'La Center', zip: '42056' },
  Carlisle: { city: 'Bardwell', zip: '42023' },
  Hickman: { city: 'Clinton', zip: '42031' },
  Fulton: { city: 'Fulton', zip: '42041' },
  Livingston: { city: 'Smithland', zip: '42081' },
  Lyon: { city: 'Eddyville', zip: '42038' },
  Trigg: { city: 'Cadiz', zip: '42211' },
  Caldwell: { city: 'Princeton', zip: '42445' },
  Crittenden: { city: 'Marion', zip: '42064' },
  Muhlenberg: { city: 'Greenville', zip: '42345' },
  Hopkins: { city: 'Madisonville', zip: '42431' },
};

const DIAGNOSES = [
  ['F41.1', 'Generalized anxiety disorder'],
  ['F33.1', 'Major depressive disorder, recurrent, moderate'],
  ['F43.10', 'Post-traumatic stress disorder, unspecified'],
  ['F90.2', 'ADHD, combined presentation'],
  ['F31.81', 'Bipolar II disorder'],
  ['F10.20', 'Alcohol use disorder, moderate'],
  ['F11.20', 'Opioid use disorder, moderate'],
  ['F42.2', 'Obsessive-compulsive disorder'],
  ['F40.10', 'Social anxiety disorder'],
  ['F43.21', 'Adjustment disorder with depressed mood'],
  ['F91.3', 'Oppositional defiant disorder'],
  ['F84.0', 'Autism spectrum disorder'],
  ['F32.1', 'Major depressive disorder, single episode, moderate'],
  ['F60.3', 'Borderline personality disorder'],
];

const GOAL_DOMAINS = [
  ['Mood', 'Reduce depressive symptoms to a manageable level', 'Client reports PHQ-9 below 10 for four consecutive weeks'],
  ['Anxiety', 'Build tolerance for anxiety-provoking situations', 'Client attends three community outings without leaving early'],
  ['Recovery', 'Sustain abstinence from substances', 'Client completes 90 days without a return to use'],
  ['Housing', 'Secure and maintain stable housing', 'Client signs a lease and holds it for 60 days'],
  ['Employment', 'Return to or maintain paid work', 'Client holds part-time employment for 90 days'],
  ['Family', 'Improve family communication', 'Family completes eight joint sessions with reduced conflict reports'],
  ['Medication', 'Achieve medication adherence', 'Client reports taking prescribed medication on 90% of days'],
  ['Coping', 'Expand the coping repertoire', 'Client demonstrates three new coping skills in session'],
  ['Trauma', 'Reduce trauma-related distress', 'PCL-5 score decreases by at least 10 points'],
  ['Education', 'Re-engage with school', 'Client attends school on 85% of days for one grading period'],
];

/** CPT / HCPCS the organisation actually bills. */
const SERVICE_CODES: [string, string | null, string, string, string, number, number][] = [
  // code, modifier, description, service_line, category, unit_minutes, rate_cents
  ['90791', null, 'Psychiatric diagnostic evaluation', 'therapy', 'evaluation', 60, 21500],
  ['90792', null, 'Psychiatric diagnostic evaluation with medical services', 'psychiatry', 'evaluation', 60, 27500],
  ['90832', null, 'Psychotherapy, 30 minutes', 'therapy', 'psychotherapy', 30, 7200],
  ['90834', null, 'Psychotherapy, 45 minutes', 'therapy', 'psychotherapy', 45, 10400],
  ['90837', null, 'Psychotherapy, 60 minutes', 'therapy', 'psychotherapy', 60, 15200],
  ['90846', null, 'Family psychotherapy without patient', 'childrens', 'psychotherapy', 50, 11800],
  ['90847', null, 'Family psychotherapy with patient', 'childrens', 'psychotherapy', 50, 12600],
  ['90853', null, 'Group psychotherapy', 'therapy', 'group', 60, 4200],
  ['90839', null, 'Psychotherapy for crisis, first 60 minutes', 'crisis', 'crisis', 60, 16800],
  ['99213', null, 'Office visit, established patient, low complexity', 'psychiatry', 'medication_management', 20, 9800],
  ['99214', null, 'Office visit, established patient, moderate complexity', 'psychiatry', 'medication_management', 30, 14200],
  ['H0031', null, 'Mental health assessment by non-physician', 'case_management', 'evaluation', 60, 9600],
  ['H0032', null, 'Mental health service plan development', 'case_management', 'case_management', 15, 2800],
  ['T1016', null, 'Case management, each 15 minutes', 'case_management', 'case_management', 15, 2450],
  ['T1017', null, 'Targeted case management, each 15 minutes', 'case_management', 'case_management', 15, 2600],
  ['H0038', null, 'Self-help/peer support services, per 15 minutes', 'case_management', 'peer_support', 15, 1850],
  ['H0004', null, 'Behavioral health counseling and therapy, per 15 minutes', 'addiction', 'psychotherapy', 15, 2900],
  ['H0015', null, 'Intensive outpatient program, per diem', 'addiction', 'group', 180, 22500],
  ['H0020', null, 'Methadone administration', 'addiction', 'medication_management', 15, 3200],
  ['96127', null, 'Brief emotional/behavioral assessment', 'therapy', 'screening', 15, 1200],
  ['S9484', null, 'Crisis intervention, per hour', 'crisis', 'crisis', 60, 18000],
  ['A0170', null, 'Transportation, ancillary', 'case_management', 'travel', 15, 900],
  ['ADMIN', null, 'Internal administrative time (non-billable)', 'administration', 'non_billable', 15, 0],
  ['SUPV', null, 'Clinical supervision (non-billable)', 'administration', 'non_billable', 15, 0],
];

const IB_CATEGORIES = [
  'case_management','care_coordination','psychiatric_support','therapy_support','crisis_response',
  'outreach','collateral_contact','housing_support','benefits_navigation','transportation',
  'school_liaison','court_liaison','discharge_planning','supervision','quality_review','administrative',
] as const;

/** Narrative fragments, chosen per category so the log reads like real casework. */
const NARRATIVES: Record<string, { summary: string[]; intervention: string[]; response: string[] }> = {
  case_management: {
    summary: [
      'Monthly case management contact to review service plan progress and coordinate upcoming appointments.',
      'Face-to-face case management visit at the client home to assess needs and barriers to care.',
      'Case management follow-up after a missed psychiatric appointment.',
    ],
    intervention: [
      'Reviewed each active service plan goal with the client, updated progress ratings, and problem-solved two identified barriers.',
      'Completed a needs assessment across housing, food security, transportation and medication access; made two warm referrals.',
      'Coordinated with the prescriber to move the medication review earlier and arranged transportation to the visit.',
    ],
    response: [
      'Client engaged readily, identified transportation as the main barrier and agreed to the plan.',
      'Client was guarded at first but participated once the agenda was set collaboratively.',
      'Client expressed relief at the earlier appointment and confirmed the new date.',
    ],
  },
  care_coordination: {
    summary: [
      'Coordinated care between the prescriber, therapist and primary care provider following a medication change.',
      'Care coordination call with the hospital discharge planner ahead of the client returning to outpatient care.',
      'Team huddle to align on a shared plan for a client with rising acuity.',
    ],
    intervention: [
      'Convened the pod, reconciled the medication list against the PCP record, and documented a single shared plan.',
      'Obtained the discharge summary, scheduled the seven-day follow-up, and confirmed the medication bridge supply.',
      'Facilitated a 20-minute huddle; assigned owners and due dates for each open item.',
    ],
    response: [
      'All parties agreed to the coordinated plan; no conflicting instructions remain.',
      'Discharge planner confirmed the handoff and sent records the same day.',
      'Team aligned; client informed of the plan and voiced agreement.',
    ],
  },
  psychiatric_support: {
    summary: [
      'Supported the client before and after a psychiatric medication review.',
      'Follow-up on medication side effects reported between visits.',
      'Assisted the client in preparing questions for their prescriber.',
    ],
    intervention: [
      'Reviewed reported side effects, documented them for the prescriber, and reinforced not stopping the medication abruptly.',
      'Helped the client write down three concerns and rehearsed raising them in the appointment.',
      'Confirmed pharmacy fill history and resolved a prior-authorization hold with the plan.',
    ],
    response: [
      'Client reported feeling more prepared and less anxious about the visit.',
      'Client agreed to continue the medication until the prescriber can review.',
      'Client relieved the prescription was released; collected it the same day.',
    ],
  },
  crisis_response: {
    summary: [
      'Responded to a crisis call reporting acute distress and passive suicidal ideation.',
      'Crisis outreach following an after-hours call to the on-call line.',
      'Mobile crisis response at the client home with law enforcement already on scene.',
    ],
    intervention: [
      'Completed a Columbia risk screen, developed a written safety plan, secured means, and engaged a support person.',
      'De-escalated by phone, confirmed no plan or intent, and arranged a same-day face-to-face assessment.',
      'Coordinated with responding officers, completed an on-site assessment, and arranged voluntary evaluation.',
    ],
    response: [
      'Client contracted for safety, agreed to the plan, and accepted a next-day follow-up.',
      'Client calmed over the call and agreed to be seen the following morning.',
      'Client accepted transport voluntarily; family notified with consent.',
    ],
  },
  housing_support: {
    summary: [
      'Assisted the client with a housing application and supporting documentation.',
      'Accompanied the client to a housing authority appointment.',
      'Advocacy with a landlord following a late-rent notice.',
    ],
    intervention: [
      'Completed the application, gathered proof of income and identification, and submitted the packet.',
      'Provided transport and in-person support; clarified the waitlist timeline with the caseworker.',
      'Negotiated a payment plan with the landlord and connected the client to emergency rental assistance.',
    ],
    response: [
      'Client engaged well and now holds a copy of the full application packet.',
      'Client understood the timeline and expressed cautious optimism.',
      'Client relieved that the eviction risk is paused; agreed to the payment plan.',
    ],
  },
  benefits_navigation: {
    summary: [
      'Assisted the client with a Medicaid recertification that was close to lapsing.',
      'Supported an SSI/SSDI application review with the client.',
      'Resolved a benefits gap that was blocking pharmacy access.',
    ],
    intervention: [
      'Completed the recertification online with the client, uploaded verification, and printed the confirmation.',
      'Reviewed the application for gaps, gathered two missing medical records, and submitted the update.',
      'Called the plan, corrected the address on file, and confirmed reinstatement effective the same day.',
    ],
    response: [
      'Client confirmed understanding and holds the confirmation number.',
      'Client engaged and agreed to gather the remaining documents by next week.',
      'Client able to fill the prescription that afternoon.',
    ],
  },
  school_liaison: {
    summary: [
      'Attended an IEP meeting with the family to advocate for behavioural supports.',
      'Coordinated with the school counsellor about escalating classroom behaviour.',
      'Facilitated a re-entry meeting after a school suspension.',
    ],
    intervention: [
      'Presented clinical recommendations, advocated for a functional behaviour assessment, and secured two accommodations.',
      'Shared de-escalation strategies with school staff and set a weekly check-in cadence.',
      'Built a shared re-entry plan with the school, family and client.',
    ],
    response: [
      'School agreed to the accommodations; parent felt heard and supported.',
      'Counsellor agreed to the strategies and the weekly check-in.',
      'Client agreed to the plan and returned to class the next day.',
    ],
  },
  default: {
    summary: [
      'Provided integrated behavioural health support consistent with the service plan.',
      'Completed scheduled contact with the client to advance active goals.',
      'Delivered a coordinated service in line with the treatment plan.',
    ],
    intervention: [
      'Reviewed goal progress, provided psychoeducation and coordinated the next steps with the pod.',
      'Assessed current needs, addressed the presenting barrier and documented follow-up actions.',
      'Provided direct support, updated the record and notified the responsible team member.',
    ],
    response: [
      'Client engaged appropriately and agreed to the plan.',
      'Client participated with prompting; follow-up scheduled.',
      'Client receptive; no new concerns identified.',
    ],
  },
};

const narrativeFor = (category: string) => NARRATIVES[category] ?? NARRATIVES.default;

// -----------------------------------------------------------------------------
// Seed
// -----------------------------------------------------------------------------

export function seed(force = false): void {
  migrate();

  if (!force && !tableIsEmpty('users')) {
    console.log('Database already contains data. Re-run with --force to wipe and reseed.');
    return;
  }

  if (force) {
    console.log('Wiping existing data…');
    db.pragma('foreign_keys = OFF');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[];
    transact(() => {
      for (const { name } of tables) db.exec(`DELETE FROM ${name}`);
      db.exec("DELETE FROM sqlite_sequence WHERE name NOT LIKE 'sqlite_%'");
    });
    db.pragma('foreign_keys = ON');
  }

  state = 0x9e3779b9; // reset the PRNG so runs are reproducible

  transact(() => {
    console.log('Seeding Lumera Health & Energy…');

    // -- Locations ------------------------------------------------------------
    const locations = {
      paducah: insert('locations', {
        code: 'PAH', name: 'Paducah Clinic', type: 'clinic',
        address1: '2620 Perkins Creek Drive', city: 'Paducah', state: 'KY', zip: '42001',
        county: 'McCracken', phone: '(270) 558-4200', fax: '(270) 558-4201',
        place_of_service_code: '11', square_feet: 14200, opened_on: '2016-03-01', status: 'active',
      }),
      murray: insert('locations', {
        code: 'MUR', name: 'Murray Clinic', type: 'clinic',
        address1: '1401 Johnson Boulevard', city: 'Murray', state: 'KY', zip: '42071',
        county: 'Calloway', phone: '(270) 753-6000', place_of_service_code: '11',
        square_feet: 9800, opened_on: '2018-09-10', status: 'active',
      }),
      mayfield: insert('locations', {
        code: 'MAY', name: 'Mayfield Clinic', type: 'clinic',
        address1: '1210 Paris Road', city: 'Mayfield', state: 'KY', zip: '42066',
        county: 'Graves', phone: '(270) 247-3300', place_of_service_code: '11',
        square_feet: 7400, opened_on: '2022-06-01', status: 'active',
      }),
      telehealth: insert('locations', {
        code: 'TEL', name: 'Lumera Virtual Care', type: 'telehealth',
        city: 'Paducah', state: 'KY', zip: '42001', county: 'McCracken',
        phone: '(270) 558-4250', place_of_service_code: '02', status: 'active',
      }),
      support: insert('locations', {
        code: 'HQ', name: 'Business Support Center', type: 'admin',
        address1: '300 Broadway Street', city: 'Paducah', state: 'KY', zip: '42001',
        county: 'McCracken', phone: '(270) 558-4100', square_feet: 6200, status: 'active',
      }),
      energy: insert('locations', {
        code: 'ENR', name: 'Lumera Energy — Paducah Solar Array', type: 'energy_site',
        address1: '2620 Perkins Creek Drive', city: 'Paducah', state: 'KY', zip: '42001',
        county: 'McCracken', status: 'active',
      }),
    };
    const clinicIds = [locations.paducah, locations.murray, locations.mayfield];

    // -- Employees ------------------------------------------------------------
    interface Staff { id: number; name: string; discipline: string; location: number }
    const staff: Staff[] = [];
    let employeeSeq = 0;

    function addEmployee(options: {
      first: string; last: string; title: string; discipline: string;
      suffix?: string; location: number; type?: string; salary?: number;
      hourly?: number; supervisor?: number | null; licenseLevel?: string;
      target?: number; status?: string; hireOffset?: number; npi?: string;
    }): number {
      employeeSeq += 1;
      const id = insert('employees', {
        employee_no: `EMP-${String(employeeSeq).padStart(4, '0')}`,
        first_name: options.first,
        last_name: options.last,
        credentials_suffix: options.suffix ?? null,
        email: `${options.first.toLowerCase()}.${options.last.toLowerCase()}@onelumera.com`,
        phone: `(270) 55${int(0, 9)}-${int(1000, 9999)}`,
        job_title: options.title,
        discipline: options.discipline,
        employment_type: options.type ?? 'full_time',
        location_id: options.location,
        supervisor_id: options.supervisor ?? null,
        npi: options.npi ?? (chance(0.5) ? String(int(1000000000, 1999999999)) : null),
        license_level: options.licenseLevel ?? null,
        hire_date: dateAt(options.hireOffset ?? -int(120, 2400)),
        fte: options.type === 'part_time' ? 0.6 : 1.0,
        comp_type: options.hourly ? 'hourly' : 'salary',
        annual_salary_cents: options.salary ? options.salary * 100 : null,
        hourly_rate_cents: options.hourly ? options.hourly * 100 : null,
        billable_target_hours: options.target ?? null,
        status: options.status ?? 'active',
      });
      staff.push({ id, name: `${options.first} ${options.last}`, discipline: options.discipline, location: options.location });
      return id;
    }

    // Executive team
    const gmId = addEmployee({
      first: 'Adrienne', last: 'Whitfield', title: 'General Manager', discipline: 'operations',
      suffix: 'MBA', location: locations.support, salary: 186000, hireOffset: -2100,
    });
    const cooId = addEmployee({
      first: 'Janet', last: 'James', title: 'Chief Operating & Compliance Officer',
      discipline: 'operations', suffix: 'RN, MHA', location: locations.support,
      salary: 178000, supervisor: gmId, hireOffset: -1900,
    });
    const cmoId = addEmployee({
      first: 'Ronald', last: 'Kelley', title: 'Chief Medical Officer', discipline: 'psychiatry',
      suffix: 'MD', location: locations.paducah, salary: 292000, supervisor: gmId,
      licenseLevel: 'independent', target: 20, hireOffset: -1700,
    });
    const cfoId = addEmployee({
      first: 'Marcus', last: 'Overstreet', title: 'Director of Finance', discipline: 'finance',
      suffix: 'CPA', location: locations.support, salary: 152000, supervisor: gmId, hireOffset: -1500,
    });
    const clinicalDirectorId = addEmployee({
      first: 'Priya', last: 'Raman', title: 'Clinical Director', discipline: 'therapy',
      suffix: 'LCSW', location: locations.paducah, salary: 128000, supervisor: cmoId,
      licenseLevel: 'independent', target: 12, hireOffset: -1400,
    });
    const hrId = addEmployee({
      first: 'Denise', last: 'Coursey', title: 'Human Resources Manager', discipline: 'hr',
      suffix: 'SHRM-CP', location: locations.support, salary: 98000, supervisor: gmId, hireOffset: -1200,
    });
    const complianceId = addEmployee({
      first: 'Gregory', last: 'Barnhill', title: 'Compliance & Quality Officer',
      discipline: 'compliance', suffix: 'CHC', location: locations.support,
      salary: 104000, supervisor: cooId, hireOffset: -1000,
    });
    const billingLeadId = addEmployee({
      first: 'Tonya', last: 'Puckett', title: 'Revenue Cycle Manager', discipline: 'billing',
      location: locations.support, salary: 86000, supervisor: cfoId, hireOffset: -1100,
    });
    const facilitiesId = addEmployee({
      first: 'Wesley', last: 'Sanderson', title: 'Facilities & Energy Manager',
      discipline: 'facilities', location: locations.support, salary: 92000,
      supervisor: cooId, hireOffset: -800,
    });

    // IB Managers — one per pod
    const ibManagerIds = [
      addEmployee({ first: 'Camille', last: 'Hodge', title: 'IB Manager — Paducah Adult',
        discipline: 'case_management', suffix: 'LCSW', location: locations.paducah,
        salary: 96000, supervisor: clinicalDirectorId, licenseLevel: 'independent',
        target: 18, hireOffset: -1300 }),
      addEmployee({ first: 'Andre', last: 'Bryant', title: 'IB Manager — Murray Integrated',
        discipline: 'case_management', suffix: 'LPCC', location: locations.murray,
        salary: 94000, supervisor: clinicalDirectorId, licenseLevel: 'independent',
        target: 18, hireOffset: -1150 }),
      addEmployee({ first: 'Rebecca', last: 'Tucker', title: "IB Manager — Children's Services",
        discipline: 'case_management', suffix: 'LMFT', location: locations.mayfield,
        salary: 93000, supervisor: clinicalDirectorId, licenseLevel: 'independent',
        target: 16, hireOffset: -900 }),
      addEmployee({ first: 'Nathan', last: 'Cavanaugh', title: 'IB Manager — Recovery Services',
        discipline: 'case_management', suffix: 'LCADC', location: locations.paducah,
        salary: 95000, supervisor: clinicalDirectorId, licenseLevel: 'independent',
        target: 18, hireOffset: -700 }),
    ];

    // Prescribers
    const prescriberIds = [
      cmoId,
      addEmployee({ first: 'Sofia', last: 'Delgado', title: 'Psychiatric APRN', discipline: 'psychiatry',
        suffix: 'PMHNP-BC', location: locations.murray, salary: 168000, supervisor: cmoId,
        licenseLevel: 'independent', target: 28 }),
      addEmployee({ first: 'Elliot', last: 'Nakamura', title: 'Psychiatric APRN', discipline: 'psychiatry',
        suffix: 'PMHNP-BC', location: locations.mayfield, salary: 164000, supervisor: cmoId,
        licenseLevel: 'independent', target: 28 }),
      addEmployee({ first: 'Harold', last: 'Vance', title: 'Staff Psychiatrist', discipline: 'psychiatry',
        suffix: 'DO', location: locations.telehealth, salary: 276000, supervisor: cmoId,
        licenseLevel: 'independent', target: 24 }),
    ];

    // Therapists
    const therapistIds: number[] = [];
    const therapistTitles = ['Therapist', 'Senior Therapist', 'Child & Family Therapist', 'Addiction Counselor'];
    for (let i = 0; i < 16; i += 1) {
      const first = pick(FIRST_NAMES);
      const last = pick(LAST_NAMES);
      const independent = chance(0.6);
      therapistIds.push(
        addEmployee({
          first, last,
          title: pick(therapistTitles),
          discipline: 'therapy',
          suffix: independent ? pick(['LCSW', 'LPCC', 'LMFT']) : pick(['CSW', 'LPCA', 'MFTA']),
          location: pick(clinicIds),
          salary: independent ? int(68, 84) * 1000 : int(52, 63) * 1000,
          supervisor: clinicalDirectorId,
          licenseLevel: independent ? 'independent' : 'supervised',
          target: 25,
          status: chance(0.08) ? 'onboarding' : 'active',
        }),
      );
    }

    // Targeted case managers and peer support
    const caseManagerIds: number[] = [];
    for (let i = 0; i < 14; i += 1) {
      caseManagerIds.push(
        addEmployee({
          first: pick(FIRST_NAMES), last: pick(LAST_NAMES),
          title: 'Targeted Case Manager', discipline: 'case_management',
          location: pick(clinicIds), salary: int(44, 54) * 1000,
          supervisor: pick(ibManagerIds), licenseLevel: 'unlicensed', target: 26,
          status: chance(0.06) ? 'leave' : 'active',
        }),
      );
    }
    const peerIds: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      peerIds.push(
        addEmployee({
          first: pick(FIRST_NAMES), last: pick(LAST_NAMES),
          title: 'Peer Support Specialist', discipline: 'peer_support',
          location: pick(clinicIds), hourly: int(19, 24),
          supervisor: pick(ibManagerIds), target: 24,
        }),
      );
    }

    // Support staff
    const frontDeskIds: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      frontDeskIds.push(
        addEmployee({
          first: pick(FIRST_NAMES), last: pick(LAST_NAMES),
          title: 'Patient Access Coordinator', discipline: 'operations',
          location: pick(clinicIds), hourly: int(17, 21), supervisor: cooId,
        }),
      );
    }
    const billingIds: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      billingIds.push(
        addEmployee({
          first: pick(FIRST_NAMES), last: pick(LAST_NAMES),
          title: 'Billing Specialist', discipline: 'billing',
          location: locations.support, hourly: int(21, 26), supervisor: billingLeadId,
        }),
      );
    }
    const nurseIds = [
      addEmployee({ first: 'Marlene', last: 'Ott', title: 'Registered Nurse', discipline: 'nursing',
        suffix: 'RN', location: locations.paducah, salary: 74000, supervisor: cmoId, target: 20 }),
      addEmployee({ first: 'Trevor', last: 'Aldridge', title: 'Medical Assistant', discipline: 'nursing',
        location: locations.murray, hourly: 22, supervisor: cmoId, target: 20 }),
    ];

    // -- User accounts --------------------------------------------------------
    // Created before any operational data: service reports, tasks and documents
    // all carry `created_by`/`approved_by` references into `users`.
    const password = hashPassword('Lumera!GM2026');
    const accounts: [string, string, string, number | null][] = [
      ['gm@onelumera.com', 'Adrienne Whitfield', 'general_manager', gmId],
      ['janet.james@onelumera.com', 'Janet James', 'executive', cooId],
      ['ron.kelley@onelumera.com', 'Ronald Kelley, MD', 'prescriber', cmoId],
      ['priya.raman@onelumera.com', 'Priya Raman, LCSW', 'clinical_director', clinicalDirectorId],
      ['camille.hodge@onelumera.com', 'Camille Hodge, LCSW', 'ib_manager', ibManagerIds[0]],
      ['andre.bryant@onelumera.com', 'Andre Bryant, LPCC', 'ib_manager', ibManagerIds[1]],
      ['rebecca.tucker@onelumera.com', 'Rebecca Tucker, LMFT', 'ib_manager', ibManagerIds[2]],
      ['nathan.cavanaugh@onelumera.com', 'Nathan Cavanaugh, LCADC', 'ib_manager', ibManagerIds[3]],
      ['tonya.puckett@onelumera.com', 'Tonya Puckett', 'billing_specialist', billingLeadId],
      ['marcus.overstreet@onelumera.com', 'Marcus Overstreet, CPA', 'finance_manager', cfoId],
      ['denise.coursey@onelumera.com', 'Denise Coursey', 'hr_manager', hrId],
      ['gregory.barnhill@onelumera.com', 'Gregory Barnhill', 'compliance_officer', complianceId],
      ['wesley.sanderson@onelumera.com', 'Wesley Sanderson', 'facilities_manager', facilitiesId],
      ['auditor@onelumera.com', 'External Auditor', 'auditor', null],
    ];
    for (const [email, displayName, role, employeeId] of accounts) {
      insert('users', {
        email, display_name: displayName, role, employee_id: employeeId,
        password_hash: password, extra_permissions: '[]', status: 'active',
        must_change_password: 0,
        last_login_at:
          role === 'general_manager' ? timestampAt(0, 7, 42) : timestampAt(-int(0, 6), int(7, 18)),
      });
    }
    const accountCount = accounts.length;

    // -- Programs -------------------------------------------------------------
    const programs = {
      psychiatry: insert('programs', { code: 'PSY', name: 'Psychiatric Services', service_line: 'psychiatry',
        description: 'Medication evaluation and management across all sites, in person and virtual.',
        location_id: locations.paducah, manager_id: cmoId, gl_code: '4100', capacity: 900, status: 'active' }),
      therapy: insert('programs', { code: 'THR', name: 'Outpatient Therapy', service_line: 'therapy',
        description: 'Individual, family, couples and group psychotherapy for all ages.',
        location_id: locations.paducah, manager_id: clinicalDirectorId, gl_code: '4200', capacity: 1200, status: 'active' }),
      addiction: insert('programs', { code: 'REC', name: 'Recovery & Addiction Services', service_line: 'addiction',
        description: 'Outpatient and intensive outpatient substance use treatment with MAT coordination.',
        location_id: locations.paducah, manager_id: ibManagerIds[3], gl_code: '4300', capacity: 320, status: 'active' }),
      childrens: insert('programs', { code: 'CHD', name: "Children's & Family Services", service_line: 'childrens',
        description: 'School-based and clinic services for children, teens and their families.',
        location_id: locations.mayfield, manager_id: ibManagerIds[2], gl_code: '4400', capacity: 480, status: 'active' }),
      tcm: insert('programs', { code: 'TCM', name: 'Targeted Case Management', service_line: 'case_management',
        description: 'Individualised support addressing social determinants of health and system navigation.',
        location_id: locations.paducah, manager_id: ibManagerIds[0], gl_code: '4500', capacity: 640, status: 'active' }),
      crisis: insert('programs', { code: 'CRS', name: 'Crisis Response', service_line: 'crisis',
        description: '24/7 crisis line and mobile response across the eight-county service area.',
        location_id: locations.paducah, manager_id: cooId, gl_code: '4600', capacity: 200, status: 'active' }),
      telehealth: insert('programs', { code: 'TLH', name: 'Virtual Care', service_line: 'telehealth',
        description: 'HIPAA-compliant psychiatric and psychological services delivered remotely.',
        location_id: locations.telehealth, manager_id: prescriberIds[3], gl_code: '4700', capacity: 700, status: 'active' }),
      energy: insert('programs', { code: 'ENR', name: 'Lumera Energy', service_line: 'energy',
        description: 'On-site generation, storage and efficiency programme across the clinic estate.',
        location_id: locations.energy, manager_id: facilitiesId, gl_code: '4900', status: 'active' }),
    };

    db.prepare('UPDATE employees SET program_id = ? WHERE discipline = ?').run(programs.psychiatry, 'psychiatry');
    db.prepare('UPDATE employees SET program_id = ? WHERE discipline = ?').run(programs.therapy, 'therapy');
    db.prepare('UPDATE employees SET program_id = ? WHERE discipline = ?').run(programs.tcm, 'case_management');

    // -- Care teams (integrated pods) ----------------------------------------
    const careTeams = [
      { code: 'POD-PAH-A', name: 'Paducah Adult Integrated Pod', location: locations.paducah,
        manager: ibManagerIds[0], prescriber: prescriberIds[0], target: 140 },
      { code: 'POD-MUR-A', name: 'Murray Integrated Pod', location: locations.murray,
        manager: ibManagerIds[1], prescriber: prescriberIds[1], target: 130 },
      { code: 'POD-MAY-C', name: "Mayfield Children's Pod", location: locations.mayfield,
        manager: ibManagerIds[2], prescriber: prescriberIds[2], target: 110 },
      { code: 'POD-PAH-R', name: 'Paducah Recovery Pod', location: locations.paducah,
        manager: ibManagerIds[3], prescriber: prescriberIds[3], target: 120 },
    ].map((team) => {
      const id = insert('care_teams', {
        code: team.code, name: team.name, location_id: team.location,
        ib_manager_id: team.manager, prescriber_id: team.prescriber,
        panel_target: team.target, status: 'active',
      });
      insert('care_team_members', { care_team_id: id, employee_id: team.manager,
        team_role: 'ib_manager', joined_on: dateAt(-int(400, 900)) });
      insert('care_team_members', { care_team_id: id, employee_id: team.prescriber,
        team_role: 'prescriber', allocation_pct: 40, joined_on: dateAt(-int(300, 800)) });
      for (const therapist of sample(therapistIds, 4)) {
        insert('care_team_members', { care_team_id: id, employee_id: therapist,
          team_role: 'therapist', allocation_pct: 60, joined_on: dateAt(-int(120, 700)) });
      }
      for (const manager of sample(caseManagerIds, 3)) {
        insert('care_team_members', { care_team_id: id, employee_id: manager,
          team_role: 'case_manager', joined_on: dateAt(-int(120, 700)) });
      }
      insert('care_team_members', { care_team_id: id, employee_id: pick(peerIds),
        team_role: 'peer_support', allocation_pct: 50, joined_on: dateAt(-int(90, 500)) });
      return { ...team, id };
    });

    // -- Credentials and training --------------------------------------------
    const licensedStaff = [...therapistIds, ...prescriberIds, ...ibManagerIds, ...nurseIds, clinicalDirectorId];
    for (const employeeId of licensedStaff) {
      // Most licences are current; a deliberate few are near or past expiry so
      // the compliance queue has real work in it.
      const roll = random();
      const expiryOffset = roll < 0.06 ? -int(5, 60) : roll < 0.22 ? int(3, 58) : int(120, 900);
      insert('credentials', {
        employee_id: employeeId, type: 'license',
        name: pick(['Licensed Clinical Social Worker', 'Licensed Professional Clinical Counselor',
                    'Advanced Practice Registered Nurse', 'Physician License', 'Marriage & Family Therapist']),
        identifier: `KY-${int(100000, 999999)}`, issuing_body: 'Kentucky Board of Licensure',
        state: 'KY', issued_on: dateAt(-int(400, 1800)), expires_on: dateAt(expiryOffset),
        status: expiryOffset < 0 ? 'expired' : expiryOffset < 60 ? 'expiring' : 'active',
      });
    }
    for (const employee of staff) {
      if (chance(0.75)) {
        const offset = chance(0.15) ? int(1, 55) : int(90, 700);
        insert('credentials', {
          employee_id: employee.id, type: 'cpr', name: 'CPR / First Aid',
          issuing_body: 'American Heart Association', issued_on: dateAt(-int(200, 700)),
          expires_on: dateAt(offset), status: offset < 60 ? 'expiring' : 'active',
        });
      }
      if (chance(0.9)) {
        insert('credentials', {
          employee_id: employee.id, type: 'background_check', name: 'Kentucky Background Check',
          issuing_body: 'Kentucky State Police', issued_on: dateAt(-int(100, 900)),
          expires_on: dateAt(int(60, 900)), status: 'active',
        });
      }
      for (const course of sample(
        [['HIPAA Privacy & Security Annual', 'hipaa'], ['Crisis De-escalation', 'de_escalation'],
         ['Suicide Risk Assessment', 'clinical'], ['Workplace Safety', 'safety'],
         ['Professional Ethics & Boundaries', 'ethics'], ['EHR Documentation Standards', 'ehr']],
        int(2, 4),
      )) {
        const done = chance(0.78);
        insert('training_records', {
          employee_id: employee.id, course: course[0], category: course[1], required: 1,
          completed_on: done ? dateAt(-int(10, 340)) : null,
          expires_on: done ? dateAt(int(20, 360)) : null,
          score: done ? int(82, 100) : null,
          status: done ? 'completed' : chance(0.4) ? 'overdue' : 'assigned',
        });
      }
    }

    // -- Payers, service codes, contracted rates ------------------------------
    const payerRows = [
      ['Kentucky Medicaid (Fee-for-Service)', 'medicaid', 'KYMCD', 'Traditional Medicaid', 365, 21, 0],
      ['Passport Health Plan by Molina', 'medicaid', 'PASSPT', 'Medicaid Managed Care', 365, 26, 1],
      ['Anthem Medicaid', 'medicaid', 'ANTHMCD', 'Medicaid Managed Care', 365, 29, 1],
      ['Aetna Better Health of Kentucky', 'medicaid', 'AETBH', 'Medicaid Managed Care', 365, 31, 1],
      ['WellCare of Kentucky', 'medicaid', 'WELLKY', 'Medicaid Managed Care', 365, 34, 1],
      ['Humana Healthy Horizons', 'medicaid', 'HUMHH', 'Medicaid Managed Care', 365, 28, 1],
      ['Medicare Part B', 'medicare', 'MCRB', 'Original Medicare', 365, 18, 0],
      ['Anthem Blue Cross Blue Shield KY', 'commercial', 'ANTHCOM', 'PPO', 180, 33, 1],
      ['UnitedHealthcare', 'commercial', 'UHC', 'Choice Plus', 180, 37, 1],
      ['Cigna Behavioral Health', 'commercial', 'CIGNA', 'Open Access Plus', 180, 35, 1],
      ['Employer EAP Network', 'eap', 'EAPNET', 'Employee Assistance Program', 90, 24, 1],
      ['Self Pay / Sliding Scale', 'self_pay', 'SELF', 'Sliding fee schedule', 0, 0, 0],
    ] as const;

    const payerIds = payerRows.map(([name, type, code, plan, filing, days, auth]) =>
      insert('payers', {
        name, type, payer_code: code, plan_name: plan,
        phone: `(800) ${int(200, 899)}-${int(1000, 9999)}`,
        portal_url: `https://provider.${String(code).toLowerCase()}.example.com`,
        timely_filing_days: filing, avg_days_to_pay: days, requires_auth: auth,
        contract_start: dateAt(-int(400, 1600)), contract_end: dateAt(int(120, 700)),
        status: 'active',
      }),
    );

    const serviceCodeIds = SERVICE_CODES.map(
      ([code, modifier, description, line, category, unitMinutes, rate]) =>
        insert('service_codes', {
          code, modifier, description, service_line: line, category,
          unit_minutes: unitMinutes, default_rate_cents: rate,
          requires_auth: category === 'case_management' || category === 'group' ? 1 : 0,
          telehealth_eligible: category === 'non_billable' ? 0 : 1,
          active: 1,
        }),
    );
    const codeIdByCode = new Map(SERVICE_CODES.map(([code], index) => [code, serviceCodeIds[index]]));
    const billableCodeIds = serviceCodeIds.filter((_, index) => SERVICE_CODES[index][6] > 0);
    /** Codes an IB Manager's pod actually logs against. */
    const ibCodeIds = ['T1016', 'T1017', 'H0032', 'H0031', 'H0038', 'S9484', 'A0170']
      .map((code) => codeIdByCode.get(code)!)
      .filter(Boolean);

    for (const payerId of payerIds) {
      for (let index = 0; index < serviceCodeIds.length; index += 1) {
        const listRate = SERVICE_CODES[index][6];
        if (listRate === 0) continue;
        // Medicaid pays below list; commercial a little above.
        const multiplier = 0.72 + random() * 0.5;
        insert('payer_rates', {
          payer_id: payerId, service_code_id: serviceCodeIds[index],
          rate_cents: Math.round((listRate * multiplier) / 25) * 25,
          effective_from: dateAt(-365),
        });
      }
    }

    // -- Clients --------------------------------------------------------------
    interface Client { id: number; team: number; location: number; clinician: number;
      caseManager: number; prescriber: number; status: string; payer: number; intake: string }
    const clients: Client[] = [];

    for (let i = 0; i < 260; i += 1) {
      const county = pick(KY_COUNTIES);
      const place = CITIES[county];
      const team = pick(careTeams);
      const isMinor = chance(0.22);
      const age = isMinor ? int(6, 17) : int(18, 78);
      const birth = new Date(TODAY.getTime() - (age * 365.25 + int(0, 364)) * DAY_MS);
      const statusRoll = random();
      const status =
        statusRoll < 0.72 ? 'active' : statusRoll < 0.8 ? 'waitlist'
        : statusRoll < 0.87 ? 'discharged' : statusRoll < 0.93 ? 'on_hold' : 'inactive';
      const intakeOffset = -int(15, 900);
      const riskRoll = random();

      const clinician = pick(therapistIds);
      const caseManager = pick(caseManagerIds);
      const clientId = insert('clients', {
        mrn: `LH-${String(100000 + i).padStart(6, '0')}`,
        first_name: pick(FIRST_NAMES), last_name: pick(LAST_NAMES),
        date_of_birth: birth.toISOString().slice(0, 10),
        sex_at_birth: pick(['female', 'male', 'undisclosed'] as const),
        pronouns: pick(['she/her', 'he/him', 'they/them', null]),
        phone: `(270) ${int(200, 899)}-${int(1000, 9999)}`,
        email: chance(0.55) ? `client${i}@example.com` : null,
        address1: `${int(100, 9800)} ${pick(['Oak', 'Maple', 'Jefferson', 'Broadway', 'Lone Oak', 'Clark', 'Cairo'])} ${pick(['Street', 'Road', 'Avenue', 'Lane'])}`,
        city: place.city, state: 'KY', zip: place.zip, county,
        preferred_language: chance(0.05) ? 'Spanish' : 'English',
        interpreter_needed: chance(0.04) ? 1 : 0,
        emergency_contact_name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
        emergency_contact_phone: `(270) ${int(200, 899)}-${int(1000, 9999)}`,
        emergency_contact_relation: pick(['Parent', 'Spouse', 'Sibling', 'Friend', 'Guardian']),
        guardian_name: isMinor ? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}` : null,
        primary_location_id: team.location,
        care_team_id: team.id,
        primary_clinician_id: clinician,
        case_manager_id: caseManager,
        prescriber_id: team.prescriber,
        referral_source: pick(['Self', 'Primary care', 'Hospital discharge', 'School', 'Court', 'Family', 'DCBS', 'Crisis line']),
        risk_level: riskRoll < 0.62 ? 'low' : riskRoll < 0.85 ? 'moderate' : riskRoll < 0.96 ? 'high' : 'critical',
        status,
        consent_on_file: chance(0.93) ? 1 : 0,
        roi_on_file: chance(0.78) ? 1 : 0,
        portal_enabled: chance(0.5) ? 1 : 0,
        intake_date: dateAt(intakeOffset),
        discharge_date: status === 'discharged' ? dateAt(int(intakeOffset + 30, -5)) : null,
      });

      const payerId = chance(0.68)
        ? payerIds[int(0, 5)]                    // Medicaid and its MCOs
        : chance(0.5) ? payerIds[int(7, 9)]      // commercial
        : pick([payerIds[6], payerIds[10], payerIds[11]]);

      insert('client_insurance', {
        client_id: clientId, payer_id: payerId, rank: 'primary',
        member_id: `${int(100000000, 999999999)}`,
        group_number: chance(0.5) ? `GRP${int(1000, 9999)}` : null,
        subscriber_name: isMinor ? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}` : null,
        relationship: isMinor ? 'child' : 'self',
        copay_cents: chance(0.3) ? int(0, 40) * 100 : 0,
        effective_from: dateAt(-int(60, 700)),
        verified_on: chance(0.85) ? dateAt(-int(1, 90)) : null,
        status: chance(0.94) ? 'active' : 'pending_verification',
      });

      clients.push({ id: clientId, team: team.id, location: team.location, clinician,
        caseManager, prescriber: team.prescriber, status, payer: payerId, intake: dateAt(intakeOffset) });

      // Diagnoses
      const diagnosisCount = int(1, 3);
      for (let d = 0; d < diagnosisCount; d += 1) {
        const [icd, description] = pick(DIAGNOSES);
        insert('diagnoses', {
          client_id: clientId, icd10_code: icd, description,
          rank: d === 0 ? 'primary' : 'secondary',
          onset_date: dateAt(intakeOffset - int(0, 400)),
          diagnosed_by: team.prescriber, status: 'active',
        });
      }

      if (status === 'active' || status === 'discharged' || status === 'on_hold') {
        const episodeId = insert('episodes', {
          client_id: clientId,
          program_id: pick([programs.therapy, programs.psychiatry, programs.tcm, programs.addiction, programs.childrens]),
          episode_no: `EP-${String(200000 + i).padStart(6, '0')}`,
          admission_date: dateAt(intakeOffset),
          discharge_date: status === 'discharged' ? dateAt(int(intakeOffset + 30, -5)) : null,
          discharge_reason: status === 'discharged'
            ? pick(['goals_met', 'transferred', 'moved', 'lost_contact', 'declined_services'] as const)
            : null,
          level_of_care: pick(['Outpatient', 'Intensive outpatient', 'Targeted case management']),
          status: status === 'discharged' ? 'closed' : 'open',
        });

        // Treatment plan with goals — review dates deliberately cluster near now.
        const planStart = int(intakeOffset, -20);
        const reviewOffset = chance(0.2) ? int(-30, 13) : int(14, 200);
        const planId = insert('treatment_plans', {
          client_id: clientId, episode_id: episodeId, version: 1,
          effective_from: dateAt(planStart), review_due_on: dateAt(reviewOffset),
          authored_by: clinician, approved_by: chance(0.85) ? clinicalDirectorId : null,
          approved_at: chance(0.85) ? timestampAt(planStart + 2) : null,
          client_signed_on: chance(0.8) ? dateAt(planStart + 1) : null,
          summary: 'Integrated plan coordinating psychiatry, therapy and targeted case management.',
          status: status === 'discharged' ? 'superseded' : reviewOffset < 0 ? 'under_review' : 'active',
        });
        for (const [index, [domain, goal, objective]] of sample(GOAL_DOMAINS, int(2, 4)).entries()) {
          insert('treatment_goals', {
            plan_id: planId, sequence: index + 1, domain, goal, objective,
            intervention: 'Weekly individual therapy plus targeted case management contact.',
            target_date: dateAt(int(20, 220)), progress_pct: int(0, 95),
            status: pick(['active', 'active', 'active', 'partially_met', 'met'] as const),
          });
        }

        // Authorizations for the managed-care population
        if (chance(0.55)) {
          const authorized = int(24, 160);
          const used = int(0, authorized);
          const endOffset = chance(0.25) ? int(1, 29) : int(40, 260);
          insert('authorizations', {
            client_id: clientId, payer_id: payerId,
            auth_number: `AU${int(1000000, 9999999)}`,
            service_code_id: pick(ibCodeIds),
            units_authorized: authorized, units_used: used,
            start_date: dateAt(-int(30, 200)), end_date: dateAt(endOffset),
            status: used >= authorized ? 'exhausted' : 'active',
          });
        }
      }
    }

    const activeClients = clients.filter((client) => client.status === 'active');

    // -- Referrals ------------------------------------------------------------
    for (let i = 0; i < 90; i += 1) {
      const receivedOffset = -int(0, 120);
      const statusRoll = random();
      const status =
        statusRoll < 0.14 ? 'new' : statusRoll < 0.3 ? 'contacted' : statusRoll < 0.52 ? 'scheduled'
        : statusRoll < 0.82 ? 'admitted' : statusRoll < 0.92 ? 'declined' : 'lost';
      const county = pick(KY_COUNTIES);
      insert('referrals', {
        referral_no: `REF-${String(300000 + i).padStart(6, '0')}`,
        received_at: timestampAt(receivedOffset, int(8, 17), pick([0, 15, 30, 45])),
        source_type: pick(['self', 'family', 'primary_care', 'hospital', 'school', 'court', 'dcbs',
                           'employer_eap', 'crisis_line', 'community_agency'] as const),
        source_name: pick(['Baptist Health Paducah', 'Murray-Calloway County Hospital', 'Jackson Purchase Medical Center',
                           'Graves County Schools', 'McCracken County Family Court', 'Four Rivers Crisis Line', null]),
        first_name: pick(FIRST_NAMES), last_name: pick(LAST_NAMES),
        date_of_birth: dateAt(-int(2500, 25000)),
        phone: `(270) ${int(200, 899)}-${int(1000, 9999)}`,
        county,
        service_requested: pick(['Individual therapy', 'Psychiatric evaluation', 'Substance use assessment',
                                 'Child & family therapy', 'Targeted case management', 'Crisis follow-up']),
        urgency: chance(0.12) ? 'urgent' : chance(0.04) ? 'emergent' : 'routine',
        assigned_to: pick([...frontDeskIds, ...caseManagerIds]),
        status,
        first_contact_at: status === 'new' ? null : timestampAt(receivedOffset + int(0, 3), int(9, 16)),
        scheduled_at: ['scheduled', 'admitted'].includes(status)
          ? timestampAt(receivedOffset + int(3, 20), int(9, 16)) : null,
        converted_client_id: status === 'admitted' ? pick(clients).id : null,
      });
    }

    // -- Appointments and encounters -----------------------------------------
    const clinicalStaff = [...therapistIds, ...prescriberIds, ...caseManagerIds, ...nurseIds];
    let encounterCount = 0;

    for (let offset = -75; offset <= 30; offset += 1) {
      const weekday = new Date(TODAY.getTime() + offset * DAY_MS).getUTCDay();
      if (weekday === 0 || weekday === 6) continue;

      const perDay = int(22, 40);
      for (let i = 0; i < perDay; i += 1) {
        const client = pick(clients);
        const provider = pick(clinicalStaff);
        const hour = int(8, 16);
        const minute = pick([0, 15, 30, 45]);
        const codeId = pick(billableCodeIds);
        const codeIndex = serviceCodeIds.indexOf(codeId);
        const duration = SERVICE_CODES[codeIndex][5];
        const modality = chance(0.28) ? 'telehealth' : chance(0.08) ? 'community' : 'in_person';

        // Past appointments have resolved; future ones are still scheduled.
        let status: string;
        if (offset > 0) status = chance(0.25) ? 'confirmed' : 'scheduled';
        else if (offset === 0) status = pick(['checked_in', 'in_session', 'completed', 'confirmed']);
        else {
          const roll = random();
          status = roll < 0.79 ? 'completed' : roll < 0.9 ? 'no_show' : roll < 0.97 ? 'cancelled' : 'rescheduled';
        }

        const startsAt = timestampAt(offset, hour, minute);
        const endsAt = new Date(new Date(startsAt).getTime() + duration * 60_000)
          .toISOString().replace(/\.\d{3}Z$/, 'Z');

        const appointmentId = insert('appointments', {
          client_id: client.id, employee_id: provider,
          location_id: modality === 'telehealth' ? locations.telehealth : client.location,
          service_code_id: codeId, starts_at: startsAt, ends_at: endsAt,
          modality, room: modality === 'in_person' ? `Room ${int(1, 12)}` : null,
          status,
          cancel_reason: status === 'cancelled' ? pick(['Client illness', 'Transportation', 'Provider illness', 'Weather']) : null,
          reminder_sent_at: offset > -1 ? timestampAt(offset - 1, 18) : null,
        });

        if (status !== 'completed') continue;

        // A completed appointment produces a clinical note.
        const noteRoll = random();
        const noteStatus =
          offset < -10 ? (noteRoll < 0.93 ? 'signed' : 'cosigned')
          : noteRoll < 0.62 ? 'signed' : noteRoll < 0.8 ? 'cosign_required'
          : noteRoll < 0.92 ? 'pending_signature' : 'draft';
        const riskRoll = random();

        insert('encounters', {
          appointment_id: appointmentId, client_id: client.id, employee_id: provider,
          service_code_id: codeId, location_id: client.location,
          encounter_date: dateAt(offset), start_time: clockTime(hour, minute),
          end_time: clockTime(hour + Math.floor((minute + duration) / 60), (minute + duration) % 60),
          duration_minutes: duration, units: 1, modality,
          place_of_service: modality === 'telehealth' ? '02' : '11',
          note_template: pick(['soap', 'dap', 'birp'] as const),
          subjective: 'Client presented on time and engaged in session. Reported a mixed week with some improvement in sleep.',
          objective: 'Alert and oriented ×4. Mood congruent with affect. No acute distress observed.',
          assessment: 'Symptoms consistent with the working diagnosis; measurable progress on two active plan goals.',
          plan: 'Continue the current frequency, reinforce coping practice between sessions and reassess at the next visit.',
          mental_status: 'Cooperative, linear thought process, no perceptual disturbance, no current SI/HI.',
          risk_flag: riskRoll < 0.86 ? 'none' : riskRoll < 0.95 ? 'low' : riskRoll < 0.99 ? 'moderate' : 'high',
          note_status: noteStatus,
          signed_by: ['signed', 'cosigned', 'cosign_required'].includes(noteStatus) ? provider : null,
          signed_at: ['signed', 'cosigned', 'cosign_required'].includes(noteStatus)
            ? timestampAt(offset, hour + 2) : null,
          cosigned_by: noteStatus === 'cosigned' ? clinicalDirectorId : null,
          cosigned_at: noteStatus === 'cosigned' ? timestampAt(offset + 1, 10) : null,
          billable: 1,
        });
        encounterCount += 1;
      }
    }

    // -- ⭐ IB Manager service report log -------------------------------------
    let reportSeq = 0;
    const reportIdsForBilling: { id: number; clientId: number; payerId: number;
      codeId: number; charge: number; date: string }[] = [];

    for (let offset = -120; offset <= 0; offset += 1) {
      const weekday = new Date(TODAY.getTime() + offset * DAY_MS).getUTCDay();
      if (weekday === 0 || weekday === 6) continue;

      for (const team of careTeams) {
        const perTeam = int(2, 6);
        for (let i = 0; i < perTeam; i += 1) {
          reportSeq += 1;
          const category = pick(IB_CATEGORIES);
          const isClientFacing = !['supervision', 'quality_review', 'administrative'].includes(category);
          const teamClients = activeClients.filter((client) => client.team === team.id);
          const client = isClientFacing && teamClients.length > 0 ? pick(teamClients) : null;

          const performer = isClientFacing
            ? pick([team.manager, client?.caseManager ?? pick(caseManagerIds), pick(peerIds)])
            : team.manager;

          const codeId = isClientFacing ? pick(ibCodeIds) : codeIdByCode.get('ADMIN')!;
          const codeIndex = serviceCodeIds.indexOf(codeId);
          const unitMinutes = SERVICE_CODES[codeIndex][5];
          const listRate = SERVICE_CODES[codeIndex][6];

          const duration = int(1, 8) * 15;
          const units = Math.floor(duration / unitMinutes);
          const billable = isClientFacing && listRate > 0;
          const charge = billable ? units * listRate : 0;

          const hour = int(8, 16);
          const minute = pick([0, 15, 30, 45]);
          const modality = category === 'crisis_response'
            ? pick(['phone', 'community', 'home'] as const)
            : pick(['in_person', 'telehealth', 'phone', 'community', 'home', 'written'] as const);
          const travelMiles = ['community', 'home'].includes(modality) ? int(3, 48) : 0;

          // Older reports are settled; recent ones populate the review queue.
          let status: string;
          if (offset < -21) status = chance(0.965) ? 'approved' : 'void';
          else if (offset < -7) {
            const roll = random();
            status = roll < 0.74 ? 'approved' : roll < 0.87 ? 'under_review'
              : roll < 0.95 ? 'submitted' : 'returned';
          } else {
            const roll = random();
            status = roll < 0.3 ? 'approved' : roll < 0.52 ? 'submitted'
              : roll < 0.68 ? 'under_review' : roll < 0.78 ? 'returned' : 'draft';
          }

          const riskRoll = random();
          const riskFlag = category === 'crisis_response'
            ? pick(['moderate', 'high', 'high', 'imminent'] as const)
            : riskRoll < 0.9 ? 'none' : riskRoll < 0.96 ? 'low' : riskRoll < 0.99 ? 'moderate' : 'high';

          const followUp = category === 'crisis_response' || chance(0.18);
          const narrative = narrativeFor(category);
          const performerName = staff.find((member) => member.id === performer)?.name ?? 'Lumera staff';

          const billingStatus = !billable ? 'non_billable'
            : status === 'approved' ? (offset < -35 ? (chance(0.9) ? 'paid' : 'billed') : chance(0.55) ? 'billed' : 'ready')
            : status === 'void' ? 'non_billable' : 'unbilled';

          const reportId = insert('ib_service_reports', {
            report_no: `IBSR-2026-${String(reportSeq).padStart(6, '0')}`,
            log_date: dateAt(offset),
            ib_manager_id: team.manager,
            performed_by_id: performer,
            care_team_id: team.id,
            location_id: modality === 'telehealth' ? locations.telehealth : team.location,
            program_id: programs.tcm,
            client_id: client?.id ?? null,
            service_category: category,
            service_code_id: codeId,
            activity_summary: pick(narrative.summary),
            modality,
            place_of_service: modality === 'telehealth' ? '02' : modality === 'home' ? '12' : '11',
            start_time: clockTime(hour, minute),
            end_time: clockTime(hour + Math.floor((minute + duration) / 60), (minute + duration) % 60),
            duration_minutes: duration,
            units,
            travel_minutes: travelMiles > 0 ? travelMiles * 2 : 0,
            travel_miles: travelMiles,
            participants: JSON.stringify(
              [performerName, client ? 'Client' : null, chance(0.3) ? 'Family member' : null].filter(Boolean),
            ),
            collateral_contacts: chance(0.3)
              ? pick(['School counsellor', 'Primary care provider', 'Probation officer', 'Housing caseworker', 'Parent/guardian'])
              : null,
            presenting_situation: client
              ? 'Client contacted as scheduled under the active integrated service plan.'
              : 'Internal activity supporting pod operations and documentation quality.',
            interventions: pick(narrative.intervention),
            client_response: client ? pick(narrative.response) : null,
            next_steps: followUp
              ? 'Follow up within the agreed timeframe and escalate to the prescriber if symptoms worsen.'
              : 'Continue the current plan; next contact at the scheduled interval.',
            goal_ids: '[]',
            outcome_rating: client ? int(2, 5) : null,
            risk_flag: riskFlag,
            follow_up_required: followUp ? 1 : 0,
            follow_up_due_on: followUp ? dateAt(offset + int(1, 14)) : null,
            billable: billable ? 1 : 0,
            billing_status: billingStatus,
            charge_cents: charge,
            status,
            submitted_by: status === 'draft' ? null : 1,
            submitted_at: status === 'draft' ? null : timestampAt(offset, hour + 3),
            reviewed_by: ['under_review', 'approved', 'returned'].includes(status) ? 1 : null,
            reviewed_at: ['under_review', 'approved', 'returned'].includes(status)
              ? timestampAt(offset + 1, 9) : null,
            review_notes: status === 'returned'
              ? pick(['Please add the specific intervention used and the client response.',
                      'Duration does not match the start and end times — please correct.',
                      'Link this contact to an active treatment plan goal before resubmitting.',
                      'Add the collateral contact name and their relationship to the client.'])
              : null,
            approved_by: status === 'approved' ? 1 : null,
            approved_at: status === 'approved' ? timestampAt(offset + 1, 11) : null,
            voided_by: status === 'void' ? 1 : null,
            voided_at: status === 'void' ? timestampAt(offset + 2, 14) : null,
            void_reason: status === 'void' ? 'Duplicate entry — corrected report logged separately.' : null,
            signature_name: status === 'draft' ? null : performerName,
            signature_at: status === 'draft' ? null : timestampAt(offset, hour + 3),
            created_by: 1,
            updated_by: 1,
          });

          // Workflow history
          logSeedEvent(reportId, 'created', null, 'draft', performerName, offset, 'Report created');
          if (status !== 'draft') {
            logSeedEvent(reportId, 'submit', 'draft', 'submitted', performerName, offset, 'Submitted for review');
          }
          if (['under_review', 'approved', 'returned'].includes(status)) {
            const managerName = staff.find((member) => member.id === team.manager)?.name ?? 'IB Manager';
            logSeedEvent(reportId, 'start_review', 'submitted', 'under_review', managerName, offset + 1, 'Review started');
            if (status === 'approved') {
              logSeedEvent(reportId, 'approve', 'under_review', 'approved', managerName, offset + 1, 'Approved and released to billing');
            }
            if (status === 'returned') {
              logSeedEvent(reportId, 'return', 'under_review', 'returned', managerName, offset + 1, 'Returned for correction');
            }
          }
          if (status === 'void') {
            logSeedEvent(reportId, 'void', 'approved', 'void', 'Gregory Barnhill', offset + 2, 'Voided as duplicate');
          }

          if (billable && client && ['billed', 'paid'].includes(billingStatus)) {
            reportIdsForBilling.push({ id: reportId, clientId: client.id, payerId: client.payer,
              codeId, charge, date: dateAt(offset) });
          }
        }
      }
    }

    // -- Claims, lines and payments ------------------------------------------
    let claimSeq = 0;
    const byClientPayer = new Map<string, typeof reportIdsForBilling>();
    for (const entry of reportIdsForBilling) {
      const key = `${entry.clientId}:${entry.payerId}:${entry.date.slice(0, 7)}`;
      const bucket = byClientPayer.get(key) ?? [];
      bucket.push(entry);
      byClientPayer.set(key, bucket);
    }

    for (const bucket of byClientPayer.values()) {
      claimSeq += 1;
      const dates = bucket.map((entry) => entry.date).sort();
      const billed = bucket.reduce((total, entry) => total + entry.charge, 0);
      if (billed === 0) continue;

      const roll = random();
      const status = roll < 0.6 ? 'paid' : roll < 0.72 ? 'partially_paid' : roll < 0.82 ? 'submitted'
        : roll < 0.9 ? 'denied' : roll < 0.95 ? 'accepted' : 'appealed';

      const allowed = status === 'denied' ? 0 : Math.round(billed * (0.72 + random() * 0.24));
      const paid = status === 'paid' ? allowed
        : status === 'partially_paid' ? Math.round(allowed * (0.4 + random() * 0.4)) : 0;
      const adjustment = status === 'denied' ? 0 : Math.max(0, billed - allowed);
      const submittedOffset = -int(3, 110);

      const claimId = insert('claims', {
        claim_no: `CLM-2026-${String(claimSeq).padStart(6, '0')}`,
        client_id: bucket[0].clientId, payer_id: bucket[0].payerId,
        service_from: dates[0], service_to: dates[dates.length - 1],
        billed_cents: billed, allowed_cents: allowed, paid_cents: paid,
        adjustment_cents: adjustment,
        patient_resp_cents: status === 'paid' ? Math.max(0, allowed - paid) : 0,
        status,
        submitted_on: dateAt(submittedOffset),
        paid_on: paid > 0 ? dateAt(submittedOffset + int(12, 45)) : null,
        denial_code: status === 'denied' ? pick(['CO-197', 'CO-16', 'CO-29', 'PR-204', 'CO-50']) : null,
        denial_reason: status === 'denied'
          ? pick(['Prior authorization absent or invalid', 'Missing or incomplete information',
                  'Timely filing limit exceeded', 'Service not covered under the plan',
                  'Not deemed medically necessary'])
          : null,
        clearinghouse_ref: `CH${int(1000000, 9999999)}`,
      });

      for (const entry of bucket) {
        insert('claim_lines', {
          claim_id: claimId, ib_report_id: entry.id, service_code_id: entry.codeId,
          date_of_service: entry.date, units: 1,
          billed_cents: entry.charge,
          allowed_cents: Math.round(entry.charge * (allowed / billed)),
          paid_cents: Math.round(entry.charge * (paid / billed)),
          status: status === 'denied' ? 'denied' : paid > 0 ? 'paid' : 'open',
        });
        db.prepare('UPDATE ib_service_reports SET claim_id = ?, billing_status = ? WHERE id = ?')
          .run(claimId, status === 'denied' ? 'denied' : paid > 0 ? 'paid' : 'billed', entry.id);
      }

      if (paid > 0) {
        insert('payments', {
          claim_id: claimId, client_id: bucket[0].clientId, payer_id: bucket[0].payerId,
          type: 'insurance', amount_cents: paid, method: chance(0.85) ? 'eft' : 'check',
          received_on: dateAt(submittedOffset + int(12, 45)),
          reference: `ERA${int(100000, 999999)}`,
        });
      }
    }

    // -- Timesheets and time entries -----------------------------------------
    const activeStaff = staff.filter(() => chance(0.8));
    for (let period = 0; period < 6; period += 1) {
      const periodStart = -14 * (period + 1);
      for (const member of activeStaff) {
        let total = 0;
        let billable = 0;
        const entries: { date: string; hours: number; activity: string; billable: number }[] = [];

        for (let day = 0; day < 14; day += 1) {
          const weekday = new Date(TODAY.getTime() + (periodStart + day) * DAY_MS).getUTCDay();
          if (weekday === 0 || weekday === 6) continue;
          const direct = Math.round((3 + random() * 3.5) * 4) / 4;
          const admin = Math.round((1.5 + random() * 2) * 4) / 4;
          entries.push({ date: dateAt(periodStart + day), hours: direct, activity: 'direct_service', billable: 1 });
          entries.push({ date: dateAt(periodStart + day), hours: admin, activity: pick(['documentation', 'admin', 'supervision', 'travel']), billable: 0 });
          total += direct + admin;
          billable += direct;
        }

        const status = period === 0 ? pick(['open', 'submitted'] as const)
          : period === 1 ? pick(['submitted', 'approved'] as const) : chance(0.9) ? 'paid' : 'approved';

        const timesheetId = insert('timesheets', {
          employee_id: member.id, period_start: dateAt(periodStart), period_end: dateAt(periodStart + 13),
          total_hours: Math.round(total * 100) / 100, billable_hours: Math.round(billable * 100) / 100,
          status,
          submitted_at: status === 'open' ? null : timestampAt(periodStart + 14, 17),
          approved_by: ['approved', 'paid'].includes(status) ? pick(ibManagerIds) : null,
          approved_at: ['approved', 'paid'].includes(status) ? timestampAt(periodStart + 15, 10) : null,
        });

        for (const entry of entries) {
          insert('time_entries', {
            timesheet_id: timesheetId, employee_id: member.id, work_date: entry.date,
            hours: entry.hours, activity: entry.activity, billable: entry.billable,
            program_id: programs.tcm,
          });
        }
      }
    }

    for (let i = 0; i < 40; i += 1) {
      const start = int(-60, 90);
      const length = int(1, 5);
      insert('pto_requests', {
        employee_id: pick(staff).id,
        type: pick(['vacation', 'sick', 'personal', 'bereavement', 'fmla'] as const),
        start_date: dateAt(start), end_date: dateAt(start + length - 1), hours: length * 8,
        reason: pick(['Family travel', 'Medical appointment', 'Personal', 'Illness', null]),
        status: start > 0 ? pick(['pending', 'approved'] as const) : 'approved',
        decided_by: start > 0 ? null : hrId,
        decided_at: start > 0 ? null : timestampAt(start - 5, 12),
      });
    }

    // -- Finance --------------------------------------------------------------
    const accountRows: [string, string, string][] = [
      ['1000', 'Cash and cash equivalents', 'asset'],
      ['1200', 'Accounts receivable — patient services', 'asset'],
      ['1500', 'Property, plant and equipment', 'asset'],
      ['1600', 'Energy assets', 'asset'],
      ['2000', 'Accounts payable', 'liability'],
      ['2100', 'Accrued payroll', 'liability'],
      ['3000', 'Net assets', 'equity'],
      ['4100', 'Psychiatric services revenue', 'revenue'],
      ['4200', 'Therapy services revenue', 'revenue'],
      ['4300', 'Addiction services revenue', 'revenue'],
      ['4400', "Children's services revenue", 'revenue'],
      ['4500', 'Case management revenue', 'revenue'],
      ['4600', 'Crisis services revenue', 'revenue'],
      ['4900', 'Energy incentives and credits', 'revenue'],
      ['5000', 'Salaries and wages', 'expense'],
      ['5100', 'Employee benefits', 'expense'],
      ['5200', 'Contract and professional services', 'expense'],
      ['5300', 'Occupancy and facilities', 'expense'],
      ['5400', 'Utilities', 'expense'],
      ['5500', 'Clinical supplies', 'expense'],
      ['5600', 'Technology and software', 'expense'],
      ['5700', 'Travel and mileage', 'expense'],
      ['5800', 'Insurance', 'expense'],
      ['5900', 'Training and development', 'expense'],
    ];
    const accountIds = new Map(
      accountRows.map(([code, name, type]) => [code, insert('gl_accounts', { code, name, type, active: 1 })]),
    );

    const programList = Object.values(programs);
    for (const [code] of accountRows.filter(([, , type]) => type === 'revenue' || type === 'expense')) {
      for (const programId of programList) {
        for (let month = 1; month <= 12; month += 1) {
          const base = int(18, 140) * 1000 * 100;
          insert('budgets', {
            fiscal_year: 2026, period_month: month, program_id: programId,
            location_id: null, account_id: accountIds.get(code)!,
            budget_cents: base,
            actual_cents: month <= 7 ? Math.round(base * (0.82 + random() * 0.36)) : 0,
          });
        }
      }
    }

    const vendorRows: [string, string][] = [
      ['Kentucky Power & Light', 'utilities'],
      ['Purchase District Solar Partners', 'energy'],
      ['Bluegrass Medical Supply', 'clinical_supplies'],
      ['Rivertown Office Solutions', 'office'],
      ['Meridian IT Services', 'it'],
      ['Paducah Facilities Group', 'facilities'],
      ['Commonwealth Behavioral Staffing', 'staffing'],
      ['Tri-State Janitorial', 'facilities'],
      ['Ohio Valley Insurance Brokers', 'insurance'],
      ['Delta Clinical Consulting', 'professional_services'],
      ['Four Rivers Print & Mail', 'marketing'],
      ['SecureShred Kentucky', 'professional_services'],
      ['Cumberland HVAC Services', 'facilities'],
      ['WestKY Fleet Services', 'facilities'],
    ];
    const vendorIds = vendorRows.map(([name, category]) =>
      insert('vendors', {
        name, category,
        contact_name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
        email: `ap@${name.toLowerCase().replace(/[^a-z]+/g, '')}.example.com`,
        phone: `(270) ${int(200, 899)}-${int(1000, 9999)}`,
        address: `${int(100, 4000)} ${pick(['Commerce', 'Industrial', 'Main', 'Market'])} ${pick(['Drive', 'Street', 'Parkway'])}, Paducah, KY 42001`,
        tax_id: `${int(10, 99)}-${int(1000000, 9999999)}`,
        payment_terms: pick(['net_15', 'net_30', 'net_45']),
        w9_on_file: chance(0.9) ? 1 : 0,
        insurance_expires_on: dateAt(int(-20, 400)),
        rating: int(3, 5),
        status: chance(0.9) ? 'active' : 'pending_review',
      }),
    );

    for (let i = 0; i < 55; i += 1) {
      const orderOffset = -int(1, 260);
      const vendorId = pick(vendorIds);
      const lines = int(1, 4);
      let subtotal = 0;

      const status = orderOffset < -45
        ? pick(['received', 'closed'] as const)
        : pick(['draft', 'pending_approval', 'approved', 'ordered', 'partially_received', 'received'] as const);

      const poId = insert('purchase_orders', {
        po_no: `PO-2026-${String(1000 + i).padStart(5, '0')}`,
        vendor_id: vendorId, location_id: pick([...clinicIds, locations.support]),
        program_id: pick(programList), requested_by: pick(staff).id,
        approved_by: ['approved', 'ordered', 'partially_received', 'received', 'closed'].includes(status) ? cfoId : null,
        approved_at: ['approved', 'ordered', 'partially_received', 'received', 'closed'].includes(status)
          ? timestampAt(orderOffset + 1, 14) : null,
        order_date: dateAt(orderOffset),
        expected_on: dateAt(orderOffset + int(5, 30)),
        received_on: ['received', 'closed'].includes(status) ? dateAt(orderOffset + int(6, 32)) : null,
        subtotal_cents: 0, tax_cents: 0, total_cents: 0, status,
      });

      for (let line = 0; line < lines; line += 1) {
        const quantity = int(1, 25);
        const unit = int(8, 900) * 100;
        subtotal += quantity * unit;
        insert('purchase_order_lines', {
          po_id: poId,
          description: pick(['Ergonomic office chair', 'Laptop, 14-inch', 'Telehealth webcam kit',
                             'Exam room supplies', 'Waiting-room seating', 'Sharps disposal service',
                             'Printer toner', 'Group therapy whiteboard', 'HVAC filter set',
                             'LED lighting retrofit', 'Solar inverter service kit']),
          sku: `SKU-${int(10000, 99999)}`, quantity, unit_cents: unit,
          total_cents: quantity * unit,
          received_qty: ['received', 'closed'].includes(status) ? quantity : 0,
          account_id: accountIds.get(pick(['5500', '5600', '5300', '5200']))!,
        });
      }

      const tax = Math.round(subtotal * 0.06);
      db.prepare('UPDATE purchase_orders SET subtotal_cents = ?, tax_cents = ?, total_cents = ? WHERE id = ?')
        .run(subtotal, tax, subtotal + tax, poId);

      if (['received', 'closed', 'partially_received'].includes(status)) {
        const amount = subtotal + tax;
        const dueOffset = orderOffset + int(20, 50);
        const invoiceStatus = dueOffset < -10 ? (chance(0.85) ? 'paid' : 'disputed')
          : dueOffset < 0 ? pick(['approved', 'scheduled', 'paid'] as const)
          : pick(['pending', 'approved'] as const);
        insert('ap_invoices', {
          invoice_no: `INV-${int(100000, 999999)}-${i}`,
          vendor_id: vendorId, po_id: poId,
          issue_date: dateAt(orderOffset + int(6, 20)), due_date: dateAt(dueOffset),
          amount_cents: amount,
          paid_cents: invoiceStatus === 'paid' ? amount : 0,
          status: invoiceStatus,
          paid_on: invoiceStatus === 'paid' ? dateAt(dueOffset - int(0, 8)) : null,
          account_id: accountIds.get('2000')!,
        });
      }
    }

    for (let i = 0; i < 120; i += 1) {
      const incurred = -int(1, 150);
      const category = pick(['mileage', 'meals', 'training', 'supplies', 'licensure', 'lodging', 'other'] as const);
      const miles = category === 'mileage' ? int(8, 180) : null;
      insert('expenses', {
        employee_id: pick(staff).id, incurred_on: dateAt(incurred), category,
        description: category === 'mileage'
          ? 'Community-based client visits and inter-clinic travel'
          : pick(['Continuing education workshop', 'Client engagement supplies',
                  'Licence renewal fee', 'Team meeting refreshments', 'Conference lodging']),
        amount_cents: miles ? Math.round(miles * 67) : int(15, 850) * 100,
        miles,
        status: incurred < -25 ? 'reimbursed' : pick(['submitted', 'approved', 'reimbursed'] as const),
        approved_by: incurred < -10 ? cfoId : null,
        reimbursed_on: incurred < -25 ? dateAt(incurred + int(8, 22)) : null,
      });
    }

    // -- Assets, energy and inventory ----------------------------------------
    let assetSeq = 0;
    const addAsset = (row: Record<string, unknown>) => {
      assetSeq += 1;
      return insert('assets', { asset_tag: `AST-${String(assetSeq).padStart(5, '0')}`, ...row });
    };

    for (const locationId of [...clinicIds, locations.support]) {
      for (let i = 0; i < int(10, 18); i += 1) {
        const category = pick(['it_hardware', 'clinical_equipment', 'furniture', 'network'] as const);
        const purchase = -int(60, 1500);
        addAsset({
          name: pick(['Clinician laptop', 'Telehealth cart', 'Vitals monitor', 'Reception workstation',
                      'Group room projector', 'Network switch', 'Waiting room seating set',
                      'Secure file cabinet', 'Wireless access point']),
          category, location_id: locationId, assigned_to: chance(0.5) ? pick(staff).id : null,
          vendor_id: pick(vendorIds), manufacturer: pick(['Dell', 'HP', 'Lenovo', 'Cisco', 'Welch Allyn', 'Steelcase']),
          model: `MDL-${int(1000, 9999)}`, serial_number: `SN${int(100000, 999999)}`,
          purchase_on: dateAt(purchase), cost_cents: int(300, 6500) * 100,
          useful_life_months: 60, warranty_expires_on: dateAt(purchase + 1095),
          service_interval_days: 365, last_service_on: dateAt(-int(30, 340)),
          next_service_on: dateAt(int(-15, 320)),
          status: chance(0.93) ? 'in_service' : pick(['in_repair', 'standby'] as const),
        });
      }

      // Facilities plant
      const hvacId = addAsset({
        name: 'Rooftop HVAC unit', category: 'hvac', location_id: locationId,
        vendor_id: vendorIds[12], manufacturer: 'Carrier', model: 'RTU-48HC',
        serial_number: `HV${int(10000, 99999)}`, purchase_on: dateAt(-int(400, 2200)),
        cost_cents: int(18000, 42000) * 100, useful_life_months: 180,
        service_interval_days: 180, last_service_on: dateAt(-int(20, 170)),
        next_service_on: dateAt(int(-10, 170)), capacity_kw: 48, status: 'in_service',
      });
      insert('asset_service_logs', {
        asset_id: hvacId, service_on: dateAt(-int(20, 170)), type: 'preventive',
        performed_by: 'Cumberland HVAC Services', vendor_id: vendorIds[12],
        cost_cents: int(400, 1800) * 100, downtime_hours: int(1, 5),
        findings: 'Filters replaced, refrigerant charge verified, condensate line cleared.',
        next_due_on: dateAt(int(30, 180)),
      });
    }

    // Energy division assets
    const solarId = addAsset({
      name: 'Paducah rooftop solar array', category: 'solar_pv', location_id: locations.paducah,
      vendor_id: vendorIds[1], manufacturer: 'Qcells', model: 'Q.PEAK DUO BLK ML-G10+',
      serial_number: `PV${int(100000, 999999)}`, purchase_on: dateAt(-820),
      cost_cents: 41_800_00, useful_life_months: 300, warranty_expires_on: dateAt(3600),
      service_interval_days: 180, last_service_on: dateAt(-96), next_service_on: dateAt(84),
      capacity_kw: 186.4, status: 'in_service',
      notes: 'Behind-the-meter array offsetting roughly a third of Paducah clinic consumption.',
    });
    const batteryId = addAsset({
      name: 'Paducah battery storage', category: 'battery_storage', location_id: locations.paducah,
      vendor_id: vendorIds[1], manufacturer: 'Tesla', model: 'Megapack 2',
      purchase_on: dateAt(-540), cost_cents: 29_500_00, useful_life_months: 240,
      service_interval_days: 365, last_service_on: dateAt(-160), next_service_on: dateAt(205),
      capacity_kw: 250, status: 'in_service',
      notes: 'Peak shaving plus four hours of clinical continuity during outages.',
    });
    addAsset({
      name: 'Murray standby generator', category: 'generator', location_id: locations.murray,
      manufacturer: 'Generac', model: 'Industrial 150kW', purchase_on: dateAt(-1200),
      cost_cents: 6_400_00, service_interval_days: 90, last_service_on: dateAt(-42),
      next_service_on: dateAt(48), capacity_kw: 150, status: 'in_service',
    });
    addAsset({
      name: 'Mayfield solar array', category: 'solar_pv', location_id: locations.mayfield,
      vendor_id: vendorIds[1], manufacturer: 'Qcells', purchase_on: dateAt(-300),
      cost_cents: 18_200_00, service_interval_days: 180, last_service_on: dateAt(-30),
      next_service_on: dateAt(150), capacity_kw: 74.5, status: 'in_service',
    });
    addAsset({
      name: 'Paducah EV charging station', category: 'ev_charger', location_id: locations.paducah,
      manufacturer: 'ChargePoint', model: 'CT4021', purchase_on: dateAt(-420),
      cost_cents: 1_150_00, service_interval_days: 180, last_service_on: dateAt(-80),
      next_service_on: dateAt(100), capacity_kw: 7.2, status: 'in_service',
    });
    for (let i = 0; i < 6; i += 1) {
      addAsset({
        name: `Fleet vehicle ${i + 1} — community outreach`, category: 'vehicle',
        location_id: pick(clinicIds), assigned_to: pick(caseManagerIds),
        manufacturer: pick(['Ford', 'Toyota', 'Chevrolet']),
        model: pick(['Transit Connect', 'RAV4 Hybrid', 'Equinox']),
        serial_number: `VIN${int(10000000, 99999999)}`, purchase_on: dateAt(-int(200, 1600)),
        cost_cents: int(22000, 38000) * 100, useful_life_months: 96,
        service_interval_days: 120, last_service_on: dateAt(-int(10, 110)),
        next_service_on: dateAt(int(-5, 115)), status: 'in_service',
      });
    }

    insert('asset_service_logs', {
      asset_id: solarId, service_on: dateAt(-96), type: 'inspection',
      performed_by: 'Purchase District Solar Partners', vendor_id: vendorIds[1],
      cost_cents: 2_400_00, downtime_hours: 2,
      findings: 'String voltages within tolerance. Two panels cleaned; inverter firmware updated.',
      next_due_on: dateAt(84),
    });
    insert('asset_service_logs', {
      asset_id: batteryId, service_on: dateAt(-160), type: 'preventive',
      performed_by: 'Purchase District Solar Partners', vendor_id: vendorIds[1],
      cost_cents: 3_100_00, downtime_hours: 4,
      findings: 'Cell balancing verified; thermal management serviced; capacity at 97.4% of nameplate.',
      next_due_on: dateAt(205),
    });

    // Meters and 24 months of readings
    interface Meter {
      no: string;
      location: number;
      type: string;
      direction: 'consumption' | 'generation';
      unit: string;
      base: number;
      asset?: number;
    }
    const meters: Meter[] = [
      { no: 'ELE-PAH-001', location: locations.paducah, type: 'electric', direction: 'consumption', unit: 'kWh', base: 41000 },
      { no: 'ELE-MUR-001', location: locations.murray, type: 'electric', direction: 'consumption', unit: 'kWh', base: 26500 },
      { no: 'ELE-MAY-001', location: locations.mayfield, type: 'electric', direction: 'consumption', unit: 'kWh', base: 19800 },
      { no: 'ELE-HQ-001', location: locations.support, type: 'electric', direction: 'consumption', unit: 'kWh', base: 14200 },
      { no: 'GAS-PAH-001', location: locations.paducah, type: 'gas', direction: 'consumption', unit: 'therms', base: 1850 },
      { no: 'GAS-MUR-001', location: locations.murray, type: 'gas', direction: 'consumption', unit: 'therms', base: 1120 },
      { no: 'PV-PAH-001', location: locations.paducah, type: 'solar_pv', direction: 'generation', unit: 'kWh', base: 21500, asset: solarId },
      { no: 'PV-MAY-001', location: locations.mayfield, type: 'solar_pv', direction: 'generation', unit: 'kWh', base: 8600 },
      { no: 'WTR-PAH-001', location: locations.paducah, type: 'water', direction: 'consumption', unit: 'kgal', base: 78 },
    ];

    for (const meter of meters) {
      const meterId = insert('energy_meters', {
        meter_no: meter.no, location_id: meter.location, asset_id: meter.asset ?? null,
        type: meter.type, direction: meter.direction, unit: meter.unit,
        utility: meter.type === 'gas' ? 'Atmos Energy' : meter.type === 'water' ? 'Paducah Water' : 'Kentucky Power',
        account_ref: `ACCT-${int(1000000, 9999999)}`, status: 'active',
      });

      for (let monthsAgo = 23; monthsAgo >= 0; monthsAgo -= 1) {
        const start = new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() - monthsAgo, 1));
        const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
        const month = start.getUTCMonth();

        // Consumption peaks in summer and winter; generation peaks mid-year.
        const seasonal = meter.direction === 'generation'
          ? 0.55 + 0.45 * Math.sin(((month - 3) / 12) * 2 * Math.PI + Math.PI / 2)
          : 0.82 + 0.28 * Math.abs(Math.cos(((month - 6) / 12) * Math.PI));

        const quantity = Math.round(meter.base * seasonal * (0.94 + random() * 0.12));
        const unitCost = meter.type === 'electric' ? 11.4 : meter.type === 'gas' ? 92 : 640;

        insert('energy_readings', {
          meter_id: meterId,
          period_start: start.toISOString().slice(0, 10),
          period_end: end.toISOString().slice(0, 10),
          quantity,
          // Generation is a credit, not a cost.
          cost_cents: meter.direction === 'generation'
            ? -Math.round(quantity * 9.6)
            : Math.round(quantity * unitCost),
          demand_kw: meter.type === 'electric' ? Math.round(quantity / 180) : null,
          co2e_kg: meter.type === 'electric'
            ? Math.round(quantity * (meter.direction === 'generation' ? -0.386 : 0.386))
            : meter.type === 'gas' ? Math.round(quantity * 5.3) : null,
          source: meter.direction === 'generation' ? 'inverter' : 'utility_bill',
        });
      }
    }

    const inventoryRows: [string, string, string, number, number][] = [
      ['SUP-1001', 'Nitrile exam gloves (box of 100)', 'clinical_supplies', 240, 60],
      ['SUP-1002', 'Hand sanitiser, 1L', 'clinical_supplies', 88, 30],
      ['SUP-1003', 'Urine drug screen cups', 'clinical_supplies', 42, 50],
      ['SUP-1004', 'PHQ-9 / GAD-7 assessment forms', 'clinical_forms', 900, 250],
      ['SUP-1005', 'Naloxone nasal spray kits', 'clinical_supplies', 34, 25],
      ['SUP-2001', 'Copy paper (case)', 'office', 62, 20],
      ['SUP-2002', 'Printer toner, black', 'office', 9, 12],
      ['SUP-2003', 'Confidential shred bags', 'office', 140, 40],
      ['SUP-3001', 'Telehealth headsets', 'it', 16, 10],
      ['SUP-3002', 'Laptop docking stations', 'it', 7, 8],
      ['SUP-4001', 'HVAC filters, 20x25', 'facilities', 48, 24],
      ['SUP-4002', 'LED tube lamps', 'facilities', 130, 40],
    ];
    for (const [sku, name, category, onHand, reorderPoint] of inventoryRows) {
      insert('inventory_items', {
        sku, name, category, unit: 'each', location_id: pick([...clinicIds, locations.support]),
        on_hand: onHand, reorder_point: reorderPoint, reorder_qty: reorderPoint * 2,
        unit_cost_cents: int(300, 9000), vendor_id: pick(vendorIds),
        is_controlled: sku === 'SUP-1005' ? 1 : 0, status: 'active',
      });
    }

    // -- Compliance -----------------------------------------------------------
    for (let i = 0; i < 46; i += 1) {
      const occurred = -int(1, 300);
      const severityRoll = random();
      const severity = severityRoll < 0.55 ? 'low' : severityRoll < 0.82 ? 'moderate'
        : severityRoll < 0.96 ? 'high' : 'sentinel';
      const status = occurred < -60 ? 'closed'
        : pick(['open', 'investigating', 'corrective_action', 'closed'] as const);

      insert('incidents', {
        incident_no: `INC-2026-${String(100 + i).padStart(5, '0')}`,
        occurred_at: timestampAt(occurred, int(8, 20), int(0, 59)),
        discovered_at: timestampAt(occurred, int(8, 21), int(0, 59)),
        location_id: pick([...clinicIds, locations.support]),
        client_id: chance(0.6) ? pick(clients).id : null,
        employee_id: chance(0.35) ? pick(staff).id : null,
        reported_by: pick(staff).id,
        type: pick(['medication_error', 'client_injury', 'staff_injury', 'hipaa_breach', 'privacy',
                    'behavioral', 'elopement', 'grievance', 'property_damage', 'vehicle', 'safety_hazard'] as const),
        severity,
        description: pick([
          'Client became escalated in the waiting area; staff implemented de-escalation and the situation resolved without injury.',
          'A fax containing protected health information was sent to an incorrect number; the recipient confirmed destruction.',
          'A staff member sustained a minor injury moving furniture in a group room.',
          'A medication list discrepancy was identified between the pharmacy record and the chart during reconciliation.',
          'A client left the building before completing a scheduled assessment.',
          'A client filed a grievance regarding a scheduling change made without notice.',
          'Water intrusion was found in a storage room following heavy rainfall.',
        ]),
        immediate_action: 'Immediate safety measures taken, supervisor notified, and the event documented within the shift.',
        root_cause: status === 'closed' ? 'Process gap identified during review; contributing factors documented.' : null,
        corrective_action: status === 'closed'
          ? 'Procedure updated, affected staff retrained, and adherence verified at the 30-day follow-up.' : null,
        reportable_to: severity === 'sentinel' ? 'Cabinet for Health and Family Services' : null,
        reported_on: severity === 'sentinel' ? dateAt(occurred + 1) : null,
        status,
        closed_by: status === 'closed' ? complianceId : null,
        closed_at: status === 'closed' ? timestampAt(occurred + int(5, 40), 15) : null,
      });
    }

    const auditRows: [string, string, string, number][] = [
      ['carf', 'Three-year CARF survey — Behavioral Health and Integrated Care', 'CARF International', 60],
      ['chart_audit', 'Quarterly clinical documentation review — 40 charts', 'Internal quality committee', -14],
      ['medicaid', 'Kentucky Medicaid targeted case management review', 'Department for Medicaid Services', 21],
      ['hipaa', 'Annual HIPAA security risk analysis', 'Meridian IT Services', 95],
      ['financial', 'FY2025 financial statement audit', 'Ohio Valley CPA Group', -40],
      ['payer', 'Passport Health Plan network compliance review', 'Passport by Molina', 45],
      ['internal', 'IB service report log integrity review', 'Compliance & Quality', 7],
    ];
    auditRows.forEach(([type, scope, auditor, dueOffset], index) => {
      const status = dueOffset < -20 ? 'closed' : dueOffset < 0 ? 'remediation'
        : dueOffset < 30 ? 'in_progress' : 'planned';
      const auditId = insert('audits', {
        audit_no: `AUD-2026-${String(index + 1).padStart(4, '0')}`,
        type, scope, period_start: dateAt(-180), period_end: dateAt(-1),
        auditor, lead_id: complianceId, location_id: pick(clinicIds),
        sample_size: int(20, 60),
        score_pct: status === 'planned' ? null : Math.round((84 + random() * 15) * 10) / 10,
        findings_count: 0, due_on: dateAt(dueOffset), status,
        summary: 'Scope, sample and standards defined in the engagement letter on file.',
      });

      if (status === 'planned') return;
      const findingCount = int(1, 5);
      for (let f = 0; f < findingCount; f += 1) {
        insert('audit_findings', {
          audit_id: auditId, reference: `${index + 1}.${f + 1}`,
          severity: pick(['observation', 'minor', 'minor', 'major', 'critical'] as const),
          finding: pick([
            'Service report narratives did not consistently link the contact to an active treatment plan goal.',
            'Treatment plan reviews were completed after the documented due date in 4 of 40 charts sampled.',
            'Two staff licences were not verified against the primary source within the required interval.',
            'Consent forms were missing a witness signature in 3 of 40 charts sampled.',
            'Progress note signature timeliness exceeded the 72-hour policy in 6 of 40 charts sampled.',
            'Encryption at rest was not documented for one legacy workstation.',
          ]),
          standard: pick(['CARF 2.A.3', 'CARF 3.B.1', '907 KAR 15:010', '45 CFR 164.312', 'Policy CL-104']),
          owner_id: pick([complianceId, clinicalDirectorId, hrId, ...ibManagerIds]),
          due_on: dateAt(int(-20, 90)),
          remediation: 'Corrective action plan documented with owner, due date and verification method.',
          status: status === 'closed' ? 'resolved'
            : pick(['open', 'in_progress', 'resolved', 'accepted_risk'] as const),
        });
      }
      db.prepare('UPDATE audits SET findings_count = ? WHERE id = ?').run(findingCount, auditId);
    });

    const policyRows: [string, string, string][] = [
      ['CL-101', 'Clinical Documentation Standards', 'clinical'],
      ['CL-104', 'Treatment Planning and Review', 'clinical'],
      ['CL-112', 'Suicide Risk Assessment and Safety Planning', 'clinical'],
      ['CL-120', 'IB Manager Service Report Log Procedure', 'clinical'],
      ['PR-201', 'HIPAA Privacy Practices', 'privacy'],
      ['PR-205', 'Breach Notification', 'privacy'],
      ['HR-301', 'Credentialing and Primary Source Verification', 'hr'],
      ['HR-308', 'Supervision of Unlicensed and Supervised Staff', 'hr'],
      ['SF-401', 'Workplace Safety and Incident Reporting', 'safety'],
      ['SF-410', 'Emergency Preparedness and Continuity of Operations', 'safety'],
      ['FN-501', 'Billing Integrity and Claims Review', 'finance'],
      ['IT-601', 'Information Security and Acceptable Use', 'it'],
      ['GV-701', 'Governance and Delegation of Authority', 'governance'],
      ['EN-801', 'Energy Management and Sustainability', 'energy'],
    ];
    for (const [code, title, category] of policyRows) {
      const reviewOffset = chance(0.2) ? int(-40, 20) : int(40, 400);
      insert('policies', {
        code, title, category, version: `${int(1, 4)}.${int(0, 9)}`,
        owner_id: pick([complianceId, clinicalDirectorId, hrId, cfoId, facilitiesId]),
        effective_on: dateAt(-int(200, 1400)), review_due_on: dateAt(reviewOffset),
        status: reviewOffset < 0 ? 'under_review' : 'active',
        summary: 'Approved by the governance committee; applies to all Lumera staff and contractors.',
      });
    }

    // -- Tasks, announcements, documents -------------------------------------
    const taskTitles: [string, string][] = [
      ['Verify licence renewal', 'Confirm the renewed licence is on file and update the credential record.'],
      ['Complete treatment plan review', 'Plan review is approaching its due date; schedule the client and update goals.'],
      ['Follow up on denied claim', 'Review the denial reason, correct the submission and refile before the filing deadline.'],
      ['Contact new referral', 'Referral has not been contacted within the 48-hour target.'],
      ['Close incident investigation', 'Root cause and corrective action need documenting before the incident can close.'],
      ['Submit timesheet', 'Pay period closes at the end of the week.'],
      ['Schedule HVAC preventive service', 'Unit is approaching its preventive maintenance interval.'],
      ['Review IB report queue', 'Submitted service reports are waiting on review and cannot bill until approved.'],
      ['Renew payer contract', 'Contract end date is approaching; begin renewal discussions.'],
      ['Update safety plan', 'Client risk level increased at the last contact; safety plan needs refreshing.'],
    ];
    for (let i = 0; i < 70; i += 1) {
      const [title, description] = pick(taskTitles);
      const due = int(-20, 45);
      insert('tasks', {
        title, description,
        entity_type: pick(['clients', 'ib_service_reports', 'claims', 'credentials', 'incidents', 'assets']),
        entity_id: int(1, 40),
        assignee_id: pick(staff).id, created_by: 1, due_on: dateAt(due),
        priority: due < 0 ? pick(['high', 'urgent'] as const) : pick(['low', 'normal', 'normal', 'high'] as const),
        status: due < -10 ? pick(['done', 'done', 'in_progress'] as const)
          : pick(['open', 'open', 'in_progress', 'blocked'] as const),
        completed_at: due < -10 ? timestampAt(due + 3, 15) : null,
      });
    }

    const announcements: [string, string, string][] = [
      ['CARF survey window confirmed',
       'Our three-year CARF resurvey is confirmed for the window beginning in September. Chart review preparation starts next month — your IB Manager will share the sampling plan for your pod.',
       'info'],
      ['Service report log: goal linking now expected',
       'Following the Medicaid review, every client-facing service report should link to at least one active treatment plan goal. The goal selector is available on the report form.',
       'warning'],
      ['Mayfield solar array now live',
       'The Mayfield 74.5 kW array came online this quarter and is already offsetting roughly 28% of that site\'s consumption. Generation is visible in the Energy module.',
       'success'],
      ['Reminder: credential renewals',
       'Several licences and CPR certifications expire within 60 days. Check the Compliance module and submit renewals to HR before the expiry date to avoid a lapse in billable coverage.',
       'warning'],
    ];
    for (const [title, body, severity] of announcements) {
      insert('announcements', {
        title, body, severity, audience: 'all',
        published_at: timestampAt(-int(1, 25), 9), created_by: 1,
      });
    }

    for (let i = 0; i < 90; i += 1) {
      const entity = pick(['clients', 'employees', 'incidents', 'vendors', 'policies'] as const);
      insert('documents', {
        entity_type: entity, entity_id: int(1, 40),
        name: pick(['Consent for Treatment.pdf', 'Release of Information.pdf', 'Insurance Card.jpg',
                    'Intake Assessment.pdf', 'Treatment Plan Signature Page.pdf', 'Service Agreement.pdf',
                    'Licence Certificate.pdf', 'Incident Report.pdf', 'W-9.pdf']),
        category: pick(['consent', 'roi', 'insurance_card', 'assessment', 'plan',
                        'contract', 'credential', 'incident'] as const),
        mime_type: pick(['application/pdf', 'image/jpeg']),
        size_bytes: int(40_000, 4_000_000),
        storage_key: `s3://lumera-documents/${int(100000, 999999)}`,
        confidential: entity === 'clients' ? 1 : chance(0.5) ? 1 : 0,
        uploaded_by: 1, uploaded_at: timestampAt(-int(1, 400), int(8, 17)),
      });
    }

    // -- Settings -------------------------------------------------------------
    const settingRows: [string, string, string, string, string][] = [
      ['org.name', 'Lumera Health & Energy', 'general', 'Organisation name', 'Appears throughout the application and on exports.'],
      ['org.legal_name', 'Lumera Healthcare, LLC', 'general', 'Legal entity name', 'Used on claims and contracts.'],
      ['org.npi', '1932847561', 'general', 'Group NPI', 'Billing provider identifier submitted on claims.'],
      ['org.tax_id', '61-1874203', 'general', 'Tax identification number', 'Federal EIN.'],
      ['org.timezone', 'America/Chicago', 'general', 'Default timezone', 'Used when rendering dates and times.'],
      ['clinical.note_signature_hours', '72', 'clinical', 'Note signature deadline (hours)', 'Notes unsigned beyond this window are escalated.'],
      ['clinical.plan_review_days', '90', 'clinical', 'Treatment plan review interval (days)', 'Drives the plan review queue.'],
      ['ib.require_goal_link', 'true', 'ib_reports', 'Require a goal link on client-facing reports', 'Enforces the Medicaid corrective action.'],
      ['ib.review_sla_hours', '48', 'ib_reports', 'Service report review target (hours)', 'Time from submission to an approval decision.'],
      ['ib.auto_release_to_billing', 'true', 'ib_reports', 'Release approved reports to billing', 'Approved billable reports move to the billing queue automatically.'],
      ['rcm.timely_filing_warning_days', '30', 'rcm', 'Timely filing warning (days)', 'Warn this many days before a payer filing deadline.'],
      ['compliance.credential_warning_days', '60', 'compliance', 'Credential expiry warning (days)', 'Lead time for licence and certification renewals.'],
      ['finance.mileage_rate_cents', '67', 'finance', 'Mileage reimbursement (cents per mile)', 'Applied to mileage expense claims.'],
      ['energy.co2e_factor_kwh', '0.386', 'energy', 'Grid emissions factor (kg CO₂e per kWh)', 'Regional factor used for carbon reporting.'],
    ];
    for (const [key, value, category, label, description] of settingRows) {
      insert('settings', { key, value, category, label, description });
    }

    insert('audit_log', {
      actor_user_id: 1, actor_name: 'System', action: 'create', entity: 'system',
      summary: 'Demo tenant provisioned with reference and operational data',
    });

    console.log(`  locations         ${Object.keys(locations).length}`);
    console.log(`  employees         ${staff.length}`);
    console.log(`  care teams        ${careTeams.length}`);
    console.log(`  clients           ${clients.length} (${activeClients.length} active)`);
    console.log(`  encounters        ${encounterCount}`);
    console.log(`  IB service reports ${reportSeq}`);
    console.log(`  claims            ${claimSeq}`);
    console.log(`  user accounts     ${accountCount}`);
  });

  console.log('\nSeed complete.');
  console.log('  Sign in as General Manager → gm@onelumera.com / Lumera!GM2026');
}

function logSeedEvent(
  reportId: number,
  event: string,
  from: string | null,
  to: string,
  actorName: string,
  dayOffset: number,
  notes: string,
) {
  insert('ib_service_report_events', {
    report_id: reportId, event, from_status: from, to_status: to,
    actor_user_id: 1, actor_name: actorName, notes,
    created_at: timestampAt(dayOffset, int(8, 18), int(0, 59)),
  });
}

// Run when invoked directly (`npm run seed`).
const invokedDirectly = process.argv[1]?.includes('seed');
if (invokedDirectly) {
  seed(process.argv.includes('--force'));
}
