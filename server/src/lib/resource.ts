import { Router } from 'express';
import type { ZodTypeAny } from 'zod';
import { db } from '../db/index.js';
import { recordAudit } from './audit.js';
import { requirePermission } from './auth.js';
import { ApiError, handler, paginate, parse, toCsv } from './http.js';

/**
 * Schemas are held as `ZodTypeAny` rather than `ZodSchema<T>` on purpose.
 * Several fields transform on parse (booleans become 0/1 for SQLite), which
 * makes input and output types diverge; the factory only ever consumes the
 * parsed value as a column bag, so the extra generic bought nothing but
 * variance errors at every call site.
 */
export interface ResourceConfig {
  /** URL segment and audit entity name, e.g. `clients`. */
  name: string;
  /** Physical table the writes land on. */
  table: string;
  /** RBAC module gating this resource. */
  module: string;
  /** Alias used by the read query, e.g. `c`. */
  alias: string;
  /** Extra SELECT expressions joined onto the base row, e.g. `l.name AS location_name`. */
  columns?: string[];
  /** JOIN clauses supporting `columns`. */
  joins?: string;
  /** Columns matched by the `q` search parameter (LIKE, case-insensitive). */
  searchColumns?: string[];
  /** Columns accepted as exact-match query parameters. */
  filterColumns?: string[];
  /** Columns accepted by `sort`; anything else is rejected to stop SQL injection. */
  sortColumns?: string[];
  defaultSort?: string;
  /** Columns accepted as `from`/`to` range bounds via `dateColumn`. */
  dateColumn?: string;
  createSchema: ZodTypeAny;
  updateSchema: ZodTypeAny;
  /** Human-readable label for a row, used in audit summaries. */
  describe?: (row: Record<string, unknown>) => string;
  /** Last chance to derive columns (numbers, totals, defaults) before insert. */
  beforeCreate?: (input: Record<string, unknown>, req: Express.Request) => Record<string, unknown>;
  beforeUpdate?: (
    input: Record<string, unknown>,
    existing: Record<string, unknown>,
    req: Express.Request,
  ) => Record<string, unknown>;
  /** Set to false for records that must never be removed (ledgers, logs). */
  allowDelete?: boolean;
}

const MAX_PAGE_SIZE = 200;

/**
 * Builds a REST router for one table: list (filter/search/sort/paginate), read,
 * create, update, delete and CSV export — each permission-checked and audited.
 *
 * Every value reaching SQL is either a bound parameter or a column name checked
 * against the resource's own whitelist.
 */
export function defineResource(config: ResourceConfig): Router {
  const router = Router();
  const {
    name,
    table,
    module,
    alias,
    columns = [],
    joins = '',
    searchColumns = [],
    filterColumns = [],
    sortColumns = [],
    defaultSort = `${alias}.id DESC`,
    dateColumn,
    allowDelete = true,
  } = config;

  const selectList = [`${alias}.*`, ...columns].join(', ');
  const fromClause = `FROM ${table} ${alias} ${joins}`;
  const describe = config.describe ?? ((row) => String(row.name ?? row.id));

  /** Translates query parameters into a parameterised WHERE clause. */
  function buildWhere(query: Record<string, unknown>) {
    const clauses: string[] = [];
    const params: unknown[] = [];

    for (const column of filterColumns) {
      const raw = query[column];
      if (raw === undefined || raw === '' || raw === 'all') continue;
      const values = String(raw)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      if (values.length === 0) continue;
      if (values.length === 1) {
        clauses.push(`${alias}.${column} = ?`);
        params.push(values[0]);
      } else {
        clauses.push(`${alias}.${column} IN (${values.map(() => '?').join(', ')})`);
        params.push(...values);
      }
    }

    const search = typeof query.q === 'string' ? query.q.trim() : '';
    if (search && searchColumns.length > 0) {
      const like = `%${search}%`;
      clauses.push(`(${searchColumns.map((column) => `${column} LIKE ?`).join(' OR ')})`);
      params.push(...searchColumns.map(() => like));
    }

    if (dateColumn) {
      if (typeof query.from === 'string' && query.from) {
        clauses.push(`${alias}.${dateColumn} >= ?`);
        params.push(query.from);
      }
      if (typeof query.to === 'string' && query.to) {
        clauses.push(`${alias}.${dateColumn} <= ?`);
        params.push(query.to);
      }
    }

    return {
      sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
      params,
    };
  }

  /** Only whitelisted columns may reach ORDER BY — the string is interpolated. */
  function buildOrderBy(sort: unknown): string {
    if (typeof sort !== 'string' || !sort) return defaultSort;
    const [column, direction = 'asc'] = sort.split(':');
    if (!sortColumns.includes(column)) return defaultSort;
    return `${alias}.${column} ${direction.toLowerCase() === 'desc' ? 'DESC' : 'ASC'}`;
  }

  function listRows(query: Record<string, unknown>, limit: number, offset: number) {
    const where = buildWhere(query);
    const rows = db
      .prepare(
        `SELECT ${selectList} ${fromClause} ${where.sql}
         ORDER BY ${buildOrderBy(query.sort)} LIMIT ? OFFSET ?`,
      )
      .all(...where.params, limit, offset) as Record<string, unknown>[];
    const { total } = db
      .prepare(`SELECT COUNT(*) AS total ${fromClause} ${where.sql}`)
      .get(...where.params) as { total: number };
    return { rows, total };
  }

  router.get(
    '/',
    requirePermission(`${module}:read`),
    handler((req, res) => {
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const pageSize = Math.min(
        MAX_PAGE_SIZE,
        Math.max(1, Number.parseInt(String(req.query.pageSize ?? '25'), 10) || 25),
      );
      const { rows, total } = listRows(
        req.query as Record<string, unknown>,
        pageSize,
        (page - 1) * pageSize,
      );
      res.json(paginate(rows, total, page, pageSize));
    }),
  );

  router.get(
    '/export.csv',
    requirePermission(`${module}:read`),
    handler((req, res) => {
      const { rows } = listRows(req.query as Record<string, unknown>, 10_000, 0);
      recordAudit(req, {
        action: 'export',
        entity: name,
        summary: `Exported ${rows.length} ${name} rows to CSV`,
      });
      res.type('text/csv').attachment(`${name}-${new Date().toISOString().slice(0, 10)}.csv`);
      res.send(toCsv(rows));
    }),
  );

  router.get(
    '/:id',
    requirePermission(`${module}:read`),
    handler((req, res) => {
      const row = db
        .prepare(`SELECT ${selectList} ${fromClause} WHERE ${alias}.id = ?`)
        .get(req.params.id);
      if (!row) throw ApiError.notFound(`No ${name} record with id ${req.params.id}`);
      res.json(row);
    }),
  );

  router.post(
    '/',
    requirePermission(`${module}:write`),
    handler((req, res) => {
      const input = parse(config.createSchema, req.body) as Record<string, unknown>;
      const payload = config.beforeCreate ? config.beforeCreate(input, req) : input;
      const fields = Object.keys(payload).filter((key) => payload[key] !== undefined);
      if (fields.length === 0) throw ApiError.badRequest('No fields supplied');

      const info = db
        .prepare(
          `INSERT INTO ${table} (${fields.join(', ')})
           VALUES (${fields.map((field) => `@${field}`).join(', ')})`,
        )
        .run(payload);

      const row = db
        .prepare(`SELECT ${selectList} ${fromClause} WHERE ${alias}.id = ?`)
        .get(info.lastInsertRowid) as Record<string, unknown>;

      recordAudit(req, {
        action: 'create',
        entity: name,
        entityId: Number(info.lastInsertRowid),
        summary: `Created ${name} ${describe(row)}`,
        after: row,
      });
      res.status(201).json(row);
    }),
  );

  router.patch(
    '/:id',
    requirePermission(`${module}:write`),
    handler((req, res) => {
      const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) throw ApiError.notFound(`No ${name} record with id ${req.params.id}`);

      const input = parse(config.updateSchema, req.body) as Record<string, unknown>;
      const payload = config.beforeUpdate ? config.beforeUpdate(input, existing, req) : input;
      const fields = Object.keys(payload).filter((key) => payload[key] !== undefined);
      if (fields.length === 0) throw ApiError.badRequest('No fields supplied');

      const hasUpdatedAt = 'updated_at' in existing;
      db.prepare(
        `UPDATE ${table}
            SET ${fields.map((field) => `${field} = @${field}`).join(', ')}
                ${hasUpdatedAt ? `, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')` : ''}
          WHERE id = @id`,
      ).run({ ...payload, id: req.params.id });

      const row = db
        .prepare(`SELECT ${selectList} ${fromClause} WHERE ${alias}.id = ?`)
        .get(req.params.id) as Record<string, unknown>;

      recordAudit(req, {
        action: 'update',
        entity: name,
        entityId: req.params.id,
        summary: `Updated ${name} ${describe(row)}`,
        before: existing,
        after: row,
      });
      res.json(row);
    }),
  );

  if (allowDelete) {
    router.delete(
      '/:id',
      requirePermission(`${module}:delete`),
      handler((req, res) => {
        const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id) as
          | Record<string, unknown>
          | undefined;
        if (!existing) throw ApiError.notFound(`No ${name} record with id ${req.params.id}`);

        db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(req.params.id);
        recordAudit(req, {
          action: 'delete',
          entity: name,
          entityId: req.params.id,
          summary: `Deleted ${name} ${describe(existing)}`,
          before: existing,
        });
        res.status(204).end();
      }),
    );
  }

  return router;
}
