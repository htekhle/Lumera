import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Repo-relative root of the server package, valid from both `src/` and `dist/`. */
export const SERVER_ROOT = path.resolve(here, '..', '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

const int = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: int(process.env.PORT, 4000),
  databasePath: process.env.DATABASE_PATH ?? path.join(REPO_ROOT, 'data', 'lumera.db'),

  /**
   * Signing secret for access tokens. A fixed development default keeps local
   * setup to a single command; production refuses to boot without a real one.
   */
  jwtSecret: process.env.JWT_SECRET ?? 'lumera-dev-secret-do-not-use-in-production',
  jwtIssuer: 'lumera-erp',
  accessTokenTtlSeconds: int(process.env.ACCESS_TOKEN_TTL, 60 * 60 * 12),

  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  /** Serve the built web client from the API process (single-service deploys). */
  serveWebDist: process.env.SERVE_WEB_DIST !== 'false',
} as const;

export const isProduction = env.nodeEnv === 'production';

if (isProduction && env.jwtSecret.startsWith('lumera-dev-secret')) {
  throw new Error('JWT_SECRET must be set to a unique value in production.');
}
