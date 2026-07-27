import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import morgan from 'morgan';
import { db, migrate } from './db/index.js';
import { attachAuth, requireAuth } from './lib/auth.js';
import { env, isProduction, REPO_ROOT } from './lib/env.js';
import { ApiError } from './lib/http.js';
import { adminRouter } from './routes/admin.js';
import { analyticsRouter } from './routes/analytics.js';
import { authRouter } from './routes/auth.js';
import { ibReportsRouter } from './routes/ibReports.js';
import { resourcesRouter } from './routes/resources.js';

migrate();

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(cors({ origin: env.corsOrigins, credentials: true }));
if (!isProduction) app.use(morgan('dev'));

// Conservative headers. There is no CDN or third-party script in this app, so a
// strict same-origin default costs nothing.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

app.get('/api/health', (_req, res) => {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  res.json({ status: 'ok', users: n, time: new Date().toISOString() });
});

app.use('/api/auth', attachAuth, authRouter);
app.use('/api/analytics', attachAuth, requireAuth, analyticsRouter);
app.use('/api/ib-reports', attachAuth, requireAuth, ibReportsRouter);
app.use('/api/admin', attachAuth, requireAuth, adminRouter);
app.use('/api', attachAuth, requireAuth, resourcesRouter);

app.use('/api', (_req, _res, next) => next(ApiError.notFound('No such endpoint')));

// Serve the built client, letting the SPA router own every non-API path.
const webDist = path.join(REPO_ROOT, 'web', 'dist');
if (env.serveWebDist && fs.existsSync(webDist)) {
  app.use(express.static(webDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      error: error.message,
      details: error.details ?? undefined,
    });
  }
  console.error('[api] unhandled error', error);
  res.status(500).json({
    error: isProduction ? 'Something went wrong on our end.' : String(error?.message ?? error),
  });
};
app.use(onError);

app.listen(env.port, () => {
  console.log(`  Lumera ERP API  →  http://localhost:${env.port}`);
  console.log(`  Database        →  ${env.databasePath}`);
});
