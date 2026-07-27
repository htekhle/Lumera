import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { env, SERVER_ROOT } from '../lib/env.js';

/**
 * Process-wide SQLite handle.
 *
 * better-sqlite3 is synchronous, which suits an ERP workload: every request
 * handler runs its queries inside a single tick with no connection pool to
 * starve, and multi-table writes get real transactions for free.
 */
function open(): Database.Database {
  fs.mkdirSync(path.dirname(env.databasePath), { recursive: true });
  const database = new Database(env.databasePath);

  // WAL lets readers proceed during writes — essential once the dashboard is
  // running aggregate queries while clinicians save reports.
  database.pragma('journal_mode = WAL');
  database.pragma('synchronous = NORMAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  return database;
}

export const db = open();

/** Applies schema.sql. Every statement is idempotent, so this is safe on boot. */
export function migrate(): void {
  const schemaPath = path.join(SERVER_ROOT, 'src', 'db', 'schema.sql');
  const compiledPath = path.join(SERVER_ROOT, 'dist', 'db', 'schema.sql');
  const file = fs.existsSync(schemaPath) ? schemaPath : compiledPath;
  db.exec(fs.readFileSync(file, 'utf8'));
}

/** Wraps a function in a transaction; nested calls join the outer transaction. */
export function transact<T>(fn: () => T): T {
  return db.transaction(fn)();
}

export function tableIsEmpty(table: string): boolean {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
  return row.n === 0;
}

/** Next sequential document number, e.g. nextNumber('ib_service_reports', 'report_no', 'IBSR-2026-'). */
export function nextNumber(table: string, column: string, prefix: string, width = 6): string {
  const row = db
    .prepare(
      `SELECT ${column} AS value FROM ${table}
        WHERE ${column} LIKE ? ORDER BY ${column} DESC LIMIT 1`,
    )
    .get(`${prefix}%`) as { value: string } | undefined;

  const previous = row ? Number.parseInt(row.value.slice(prefix.length), 10) : 0;
  const next = (Number.isFinite(previous) ? previous : 0) + 1;
  return `${prefix}${String(next).padStart(width, '0')}`;
}
