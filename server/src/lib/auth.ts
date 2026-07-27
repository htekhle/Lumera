import bcrypt from 'bcryptjs';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from './env.js';
import { ApiError } from './http.js';
import { can, permissionsFor, type Role } from './rbac.js';

export interface AuthContext {
  userId: number;
  email: string;
  displayName: string;
  role: Role;
  employeeId: number | null;
  permissions: Set<string>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  role: Role;
  emp: number | null;
  extra: string[];
}

export const hashPassword = (plain: string) => bcrypt.hashSync(plain, 11);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compareSync(plain, hash);

export function issueToken(user: {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  employee_id: number | null;
  extra_permissions: string;
}): string {
  const payload: TokenPayload = {
    sub: String(user.id),
    email: user.email,
    name: user.display_name,
    role: user.role,
    emp: user.employee_id,
    extra: safeParseArray(user.extra_permissions),
  };
  return jwt.sign(payload, env.jwtSecret, {
    issuer: env.jwtIssuer,
    expiresIn: env.accessTokenTtlSeconds,
  });
}

function safeParseArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function contextFromToken(token: string): AuthContext {
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { issuer: env.jwtIssuer }) as TokenPayload;
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please sign in again.');
  }
  return {
    userId: Number(payload.sub),
    email: payload.email,
    displayName: payload.name,
    role: payload.role,
    employeeId: payload.emp ?? null,
    permissions: permissionsFor(payload.role, payload.extra),
  };
}

function readToken(req: Request): string | null {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7);
  const cookie = (req as Request & { cookies?: Record<string, string> }).cookies?.lumera_token;
  return cookie ?? null;
}

/** Populates `req.auth` when a valid token is present; never rejects. */
export const attachAuth: RequestHandler = (req, _res, next) => {
  const token = readToken(req);
  if (token) {
    try {
      req.auth = contextFromToken(token);
    } catch {
      /* An invalid token is treated as anonymous; `requireAuth` produces the 401. */
    }
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(ApiError.unauthorized());
  next();
};

/** Guards a route behind one or more `module:action` permissions (all required). */
export function requirePermission(...required: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(ApiError.unauthorized());
    const missing = required.filter((permission) => !can(req.auth!.permissions, permission));
    if (missing.length > 0) {
      return next(
        ApiError.forbidden(
          `Your role (${req.auth.role}) is missing: ${missing.join(', ')}`,
        ),
      );
    }
    next();
  };
}
