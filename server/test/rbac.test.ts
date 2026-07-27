import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  can,
  effectiveMatrix,
  MODULES,
  permissionsFor,
  ROLES,
  ROLE_PERMISSIONS,
} from '../src/lib/rbac.js';

describe('RBAC', () => {
  it('grants the General Manager every action on every module', () => {
    const matrix = effectiveMatrix('general_manager');
    for (const module of MODULES) {
      assert.deepEqual(
        matrix[module],
        ['read', 'write', 'delete', 'approve', 'export'],
        `general_manager should hold all actions on ${module}`,
      );
    }
  });

  it('expands module wildcards but not across modules', () => {
    const granted = permissionsFor('clinical_director');
    assert.ok(can(granted, 'ib_reports:approve'), 'ib_reports:* should cover approve');
    assert.ok(can(granted, 'ib_reports:delete'), 'ib_reports:* should cover delete');
    assert.ok(!can(granted, 'finance:write'), 'a clinical role must not gain finance writes');
    assert.ok(!can(granted, 'admin:write'), 'a clinical role must not gain admin writes');
  });

  it('keeps the auditor read-only across the platform', () => {
    const matrix = effectiveMatrix('auditor');
    for (const module of MODULES) {
      assert.ok(matrix[module].includes('read'), `auditor should read ${module}`);
      assert.ok(!matrix[module].includes('write'), `auditor must not write ${module}`);
      assert.ok(!matrix[module].includes('delete'), `auditor must not delete ${module}`);
    }
  });

  it('reserves user administration for the General Manager', () => {
    for (const role of ROLES) {
      if (role === 'general_manager') continue;
      assert.ok(
        !can(permissionsFor(role), 'admin:write'),
        `${role} must not be able to manage user accounts`,
      );
    }
  });

  it('lets an IB Manager approve service reports but not delete financial records', () => {
    const granted = permissionsFor('ib_manager');
    assert.ok(can(granted, 'ib_reports:approve'));
    assert.ok(can(granted, 'ib_reports:export'));
    assert.ok(!can(granted, 'ib_reports:delete'), 'voiding is a delete-level action');
    assert.ok(!can(granted, 'finance:delete'));
  });

  it('applies per-user extra permissions on top of the role baseline', () => {
    const baseline = permissionsFor('front_desk');
    assert.ok(!can(baseline, 'rcm:read'));

    const elevated = permissionsFor('front_desk', ['rcm:read']);
    assert.ok(can(elevated, 'rcm:read'), 'an explicit grant should take effect');
    assert.ok(!can(elevated, 'rcm:write'), 'the grant should not widen beyond what was given');
  });

  it('only ever references known modules and actions', () => {
    const validActions = new Set(['read', 'write', 'delete', 'approve', 'export', '*']);
    for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      for (const permission of permissions) {
        if (permission === '*') continue;
        const [module, action] = permission.split(':');
        assert.ok(
          (MODULES as readonly string[]).includes(module),
          `${role} references unknown module "${module}"`,
        );
        assert.ok(validActions.has(action), `${role} references unknown action "${action}"`);
      }
    }
  });
});
