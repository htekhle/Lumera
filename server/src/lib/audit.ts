import type { Request } from 'express';
import { db } from '../db/index.js';

export interface AuditInput {
  action: 'create' | 'update' | 'delete' | 'login' | 'logout' | 'export' | 'transition' | 'view';
  entity: string;
  entityId?: string | number | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
  /**
   * Overrides the actor taken from `req.auth`. Needed on sign-in, where the
   * request is still anonymous but the entry must name the user who logged in.
   */
  actor?: { userId: number; displayName: string };
}

const insert = db.prepare(`
  INSERT INTO audit_log
    (actor_user_id, actor_name, action, entity, entity_id, summary, before_json, after_json, ip, user_agent)
  VALUES
    (@actor_user_id, @actor_name, @action, @entity, @entity_id, @summary, @before_json, @after_json, @ip, @user_agent)
`);

/**
 * Records one entry in the append-only audit log.
 *
 * Auditing must never take down the request that triggered it, so failures are
 * logged and swallowed rather than propagated.
 */
export function recordAudit(req: Request, input: AuditInput): void {
  try {
    const actor = input.actor ?? req.auth;
    insert.run({
      actor_user_id: actor?.userId ?? null,
      actor_name: actor?.displayName ?? null,
      action: input.action,
      entity: input.entity,
      entity_id: input.entityId == null ? null : String(input.entityId),
      summary: input.summary ?? null,
      before_json: input.before === undefined ? null : JSON.stringify(input.before),
      after_json: input.after === undefined ? null : JSON.stringify(input.after),
      ip: req.ip ?? null,
      user_agent: req.get('user-agent') ?? null,
    });
  } catch (error) {
    console.error('[audit] failed to record entry', error);
  }
}

/** Field-level diff between two rows, used to keep audit summaries readable. */
export function diff(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, value] of Object.entries(after)) {
    const previous = before?.[key];
    if (previous !== value) changes[key] = { from: previous ?? null, to: value };
  }
  return changes;
}
