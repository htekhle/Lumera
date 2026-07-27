import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeUnits,
  isLegal,
  isLocked,
  LEGAL_FROM,
  TRANSITIONS,
  type ReportStatus,
} from '../src/lib/ibWorkflow.js';
import { can, permissionsFor } from '../src/lib/rbac.js';

const ALL_STATUSES: ReportStatus[] = [
  'draft',
  'submitted',
  'under_review',
  'approved',
  'returned',
  'void',
];

describe('IB service report workflow', () => {
  it('walks the happy path from draft to approved', () => {
    assert.ok(isLegal('draft', 'submit'));
    assert.ok(isLegal('submitted', 'start_review'));
    assert.ok(isLegal('under_review', 'approve'));
  });

  it('allows approving straight from submitted, skipping explicit review', () => {
    assert.ok(isLegal('submitted', 'approve'));
  });

  it('sends a returned report back round the loop', () => {
    assert.ok(isLegal('under_review', 'return'));
    assert.ok(isLegal('returned', 'submit'), 'a returned report must be resubmittable');
    assert.ok(isLegal('returned', 'reopen'), 'a returned report must be editable again');
  });

  it('refuses to move an approved report anywhere but void', () => {
    assert.deepEqual(LEGAL_FROM.approved, ['void']);
    for (const action of ['submit', 'approve', 'return', 'reopen', 'start_review']) {
      assert.ok(!isLegal('approved', action), `approved must not accept "${action}"`);
    }
  });

  it('treats void as fully terminal', () => {
    assert.deepEqual(LEGAL_FROM.void, []);
    for (const action of Object.keys(TRANSITIONS)) {
      assert.ok(!isLegal('void', action), `void must not accept "${action}"`);
    }
  });

  it('lets any non-terminal status be voided', () => {
    for (const status of ALL_STATUSES) {
      if (status === 'void') continue;
      assert.ok(isLegal(status, 'void'), `${status} should be voidable`);
    }
  });

  it('locks approved and voided reports against in-place editing', () => {
    assert.ok(isLocked('approved'));
    assert.ok(isLocked('void'));
    for (const status of ['draft', 'submitted', 'under_review', 'returned'] as ReportStatus[]) {
      assert.ok(!isLocked(status), `${status} should still be editable`);
    }
  });

  it('references only known actions from every status', () => {
    for (const [status, actions] of Object.entries(LEGAL_FROM)) {
      for (const action of actions) {
        assert.ok(TRANSITIONS[action], `${status} references unknown action "${action}"`);
      }
    }
  });

  it('demands a written reason for the destructive transitions', () => {
    assert.ok(TRANSITIONS.return.requiresNote, 'returning must explain what to correct');
    assert.ok(TRANSITIONS.void.requiresNote, 'voiding must explain why');
    assert.ok(!TRANSITIONS.approve.requiresNote, 'approving should not be gated on a note');
  });

  it('gates each transition behind a permission the right roles hold', () => {
    const ibManager = permissionsFor('ib_manager');
    const clinician = permissionsFor('clinician');
    const generalManager = permissionsFor('general_manager');

    assert.ok(can(ibManager, TRANSITIONS.approve.permission), 'IB Managers approve reports');
    assert.ok(!can(clinician, TRANSITIONS.approve.permission), 'clinicians cannot self-approve');
    assert.ok(can(clinician, TRANSITIONS.submit.permission), 'clinicians can submit their work');
    assert.ok(!can(ibManager, TRANSITIONS.void.permission), 'voiding is above an IB Manager');

    for (const transition of Object.values(TRANSITIONS)) {
      assert.ok(
        can(generalManager, transition.permission),
        `the General Manager must be able to ${transition.verb} a report`,
      );
    }
  });
});

describe('unit calculation', () => {
  it('floors minutes against the code unit — partial units are not billable', () => {
    assert.equal(computeUnits(60, 15), 4);
    assert.equal(computeUnits(59, 15), 3, '59 minutes is three whole 15-minute units');
    assert.equal(computeUnits(14, 15), 0, 'under one unit bills nothing');
    assert.equal(computeUnits(45, 45), 1);
  });

  it('returns zero rather than dividing by an invalid unit length', () => {
    assert.equal(computeUnits(60, 0), 0);
    assert.equal(computeUnits(60, -15), 0);
    assert.equal(computeUnits(0, 15), 0);
    assert.equal(computeUnits(-30, 15), 0);
  });
});
