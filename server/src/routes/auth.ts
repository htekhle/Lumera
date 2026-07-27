import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { recordAudit } from '../lib/audit.js';
import {
  hashPassword,
  issueToken,
  requireAuth,
  verifyPassword,
} from '../lib/auth.js';
import { env, isProduction } from '../lib/env.js';
import { ApiError, handler, parse } from '../lib/http.js';
import { effectiveMatrix, ROLE_LABELS, type Role } from '../lib/rbac.js';

export const authRouter = Router();

interface UserRow {
  id: number;
  employee_id: number | null;
  email: string;
  password_hash: string;
  display_name: string;
  role: Role;
  extra_permissions: string;
  status: string;
  must_change_password: number;
  failed_logins: number;
  locked_until: string | null;
}

const MAX_FAILED_LOGINS = 8;
const LOCKOUT_MINUTES = 15;

const credentialsSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

/** Shape returned to the client on sign-in and on session refresh. */
function sessionPayload(user: UserRow) {
  const extra = JSON.parse(user.extra_permissions || '[]') as string[];
  const employee = user.employee_id
    ? (db
        .prepare(
          `SELECT e.id, e.employee_no, e.first_name, e.last_name, e.job_title,
                  e.credentials_suffix, e.location_id, l.name AS location_name
             FROM employees e
             LEFT JOIN locations l ON l.id = e.location_id
            WHERE e.id = ?`,
        )
        .get(user.employee_id) ?? null)
    : null;

  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role] ?? user.role,
      employeeId: user.employee_id,
      mustChangePassword: Boolean(user.must_change_password),
    },
    employee,
    permissions: effectiveMatrix(user.role, extra),
  };
}

authRouter.post(
  '/login',
  handler((req, res) => {
    const { email, password } = parse(credentialsSchema, req.body);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
      | UserRow
      | undefined;

    // A single generic message for "no such user" and "wrong password" so the
    // endpoint cannot be used to enumerate accounts.
    const invalid = ApiError.unauthorized('Email or password is incorrect');
    if (!user) throw invalid;

    if (user.locked_until && user.locked_until > new Date().toISOString()) {
      throw ApiError.forbidden(
        'This account is temporarily locked after repeated failed sign-ins. Try again shortly.',
      );
    }

    if (!verifyPassword(password, user.password_hash)) {
      const failed = user.failed_logins + 1;
      const lockedUntil =
        failed >= MAX_FAILED_LOGINS
          ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString()
          : null;
      db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(
        failed,
        lockedUntil,
        user.id,
      );
      throw invalid;
    }

    if (user.status !== 'active') {
      throw ApiError.forbidden('This account is not active. Contact your administrator.');
    }

    db.prepare(
      `UPDATE users
          SET failed_logins = 0, locked_until = NULL,
              last_login_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE id = ?`,
    ).run(user.id);

    const token = issueToken(user);
    res.cookie('lumera_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: env.accessTokenTtlSeconds * 1000,
    });

    // The request is still anonymous here, so the actor is passed explicitly.
    recordAudit(req, {
      action: 'login',
      entity: 'users',
      entityId: user.id,
      summary: `${user.display_name} signed in`,
      actor: { userId: user.id, displayName: user.display_name },
    });

    res.json({ token, ...sessionPayload(user) });
  }),
);

authRouter.post(
  '/logout',
  handler((req, res) => {
    if (req.auth) {
      recordAudit(req, {
        action: 'logout',
        entity: 'users',
        entityId: req.auth.userId,
        summary: `${req.auth.displayName} signed out`,
      });
    }
    res.clearCookie('lumera_token');
    res.status(204).end();
  }),
);

authRouter.get(
  '/session',
  requireAuth,
  handler((req, res) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
      | UserRow
      | undefined;
    if (!user) throw ApiError.unauthorized('Your account no longer exists');
    res.json(sessionPayload(user));
  }),
);

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(12, 'Use at least 12 characters')
    .regex(/[a-z]/, 'Include a lowercase letter')
    .regex(/[A-Z]/, 'Include an uppercase letter')
    .regex(/[0-9]/, 'Include a number'),
});

authRouter.post(
  '/change-password',
  requireAuth,
  handler((req, res) => {
    const { currentPassword, newPassword } = parse(passwordChangeSchema, req.body);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as UserRow;

    if (!verifyPassword(currentPassword, user.password_hash)) {
      throw ApiError.badRequest('Your current password is incorrect');
    }

    db.prepare(
      `UPDATE users
          SET password_hash = ?, must_change_password = 0,
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE id = ?`,
    ).run(hashPassword(newPassword), user.id);

    recordAudit(req, {
      action: 'update',
      entity: 'users',
      entityId: user.id,
      summary: `${user.display_name} changed their password`,
    });
    res.status(204).end();
  }),
);
