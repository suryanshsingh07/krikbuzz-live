import { query } from '../../db/client.js';
import type { AuthUser, UserRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';
import { getActiveHubMetrics } from '../../realtime/hub.js';
import { getPubSub, matchChannel } from '../../realtime/pubsub.js';
import type {
  CreateMatchInput,
  ModerateUserInput,
  UpdateMatchInput,
} from './admin.schema.js';

export async function writeAuditLog(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  await query(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorId, action, targetType, targetId, JSON.stringify(metadata)]
  );
}

export async function listUsers() {
  const res = await query<{
    id: string;
    email: string;
    name: string;
    role: UserRole;
    muted_until: Date | null;
    banned: boolean;
    created_at: Date;
  }>(
    `SELECT id, email, name, role, muted_until, banned, created_at
     FROM users
     ORDER BY
       CASE role WHEN 'superadmin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
       created_at DESC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    mutedUntil: r.muted_until ? r.muted_until.toISOString() : null,
    banned: r.banned,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function setUserRole(actor: AuthUser, targetUserId: string, nextRole: 'fan' | 'admin') {
  if (actor.role !== 'superadmin') {
    throw new AppError(403, 'Only superadmin can manage user roles', { code: 'FORBIDDEN' });
  }

  const targetRes = await query<{ id: string; email: string; role: UserRole }>(
    `SELECT id, email, role FROM users WHERE id = $1 LIMIT 1`,
    [targetUserId]
  );
  const target = targetRes.rows[0];
  if (!target) {
    throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  }
  if (target.role === 'superadmin') {
    throw new AppError(403, 'Superadmin role cannot be modified', { code: 'SUPERADMIN_PROTECTED' });
  }

  await query(`UPDATE users SET role = $2, updated_at = now() WHERE id = $1`, [
    targetUserId,
    nextRole,
  ]);
  await writeAuditLog(actor.id, 'user.role.updated', 'user', targetUserId, {
    from: target.role,
    to: nextRole,
    email: target.email,
  });

  return { id: target.id, email: target.email, role: nextRole };
}

export async function moderateUser(
  actor: AuthUser,
  targetUserId: string,
  input: ModerateUserInput
) {
  const targetRes = await query<{ id: string; email: string; role: UserRole }>(
    `SELECT id, email, role FROM users WHERE id = $1 LIMIT 1`,
    [targetUserId]
  );
  const target = targetRes.rows[0];
  if (!target) {
    throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  }
  if (target.role === 'superadmin') {
    throw new AppError(403, 'Superadmin cannot be muted or banned', { code: 'SUPERADMIN_PROTECTED' });
  }
  if (actor.role === 'admin' && target.role === 'admin') {
    throw new AppError(403, 'Admins cannot moderate other admins', { code: 'FORBIDDEN' });
  }

  if (input.action === 'mute') {
    const minutes = input.durationMinutes ?? 30;
    await query(
      `UPDATE users SET muted_until = now() + ($2 || ' minutes')::interval, updated_at = now() WHERE id = $1`,
      [targetUserId, String(minutes)]
    );
  } else if (input.action === 'unmute') {
    await query(`UPDATE users SET muted_until = NULL, updated_at = now() WHERE id = $1`, [
      targetUserId,
    ]);
  } else if (input.action === 'ban') {
    await query(`UPDATE users SET banned = true, updated_at = now() WHERE id = $1`, [targetUserId]);
  } else if (input.action === 'unban') {
    await query(`UPDATE users SET banned = false, updated_at = now() WHERE id = $1`, [
      targetUserId,
    ]);
  }

  await writeAuditLog(actor.id, `user.${input.action}`, 'user', targetUserId, {
    email: target.email,
    durationMinutes: input.durationMinutes ?? null,
  });

  return { ok: true, id: targetUserId, action: input.action };
}

export async function createMatch(actor: AuthUser, input: CreateMatchInput) {
  if (input.id === 'demo') {
    throw new AppError(409, 'Match ID demo is reserved', { code: 'DEMO_RESERVED' });
  }
  const seed = Math.floor(Math.random() * 900_000) + 100_000;
  const res = await query(
    `INSERT INTO matches (id, title, team_a, team_b, status, starts_at, overs_limit, is_demo, seed, created_by)
     VALUES ($1, $2, $3, $4, 'scheduled', $5::timestamptz, $6, false, $7, $8)
     RETURNING id, title, team_a AS "teamA", team_b AS "teamB", status, starts_at AS "startsAt", overs_limit AS "oversLimit"`,
    [input.id, input.title, input.teamA, input.teamB, input.startsAt, input.oversLimit, seed, actor.id]
  );

  await writeAuditLog(actor.id, 'match.created', 'match', input.id, {
    title: input.title,
    startsAt: input.startsAt,
  });

  return res.rows[0];
}

export async function updateMatch(actor: AuthUser, matchId: string, input: UpdateMatchInput) {
  const existing = await query<{ id: string; is_demo: boolean; status: string }>(
    `SELECT id, is_demo, status FROM matches WHERE id = $1 LIMIT 1`,
    [matchId]
  );
  const row = existing.rows[0];
  if (!row) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }
  if (row.is_demo) {
    throw new AppError(409, 'The demo match can never be stopped or rescheduled', {
      code: 'DEMO_PROTECTED',
    });
  }

  const updates: string[] = [];
  const params: unknown[] = [matchId];
  if (input.startsAt) {
    params.push(input.startsAt);
    updates.push(`starts_at = $${params.length}::timestamptz`);
  }
  if (input.status) {
    params.push(input.status);
    updates.push(`status = $${params.length}`);
  }
  if (updates.length === 0) {
    throw new AppError(400, 'No valid update fields supplied');
  }

  updates.push('updated_at = now()');
  const res = await query(
    `UPDATE matches SET ${updates.join(', ')} WHERE id = $1
     RETURNING id, title, status, starts_at AS "startsAt"`,
    params
  );

  await writeAuditLog(actor.id, 'match.updated', 'match', matchId, { ...input });
  return res.rows[0];
}

export async function deleteChatMessage(actor: AuthUser, messageId: string) {
  const res = await query<{ id: string; match_id: string }>(
    `UPDATE chat_messages
     SET deleted_at = now(), deleted_by = $2
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, match_id`,
    [messageId, actor.id]
  );
  const deleted = res.rows[0];
  if (!deleted) {
    throw new AppError(404, 'Chat message not found', { code: 'MESSAGE_NOT_FOUND' });
  }

  await writeAuditLog(actor.id, 'chat.deleted', 'chat_message', messageId, {
    matchId: deleted.match_id,
  });

  await getPubSub().publish(
    matchChannel(deleted.match_id),
    JSON.stringify({ type: 'chat_deleted', messageId: deleted.id })
  );

  return { ok: true, id: deleted.id, matchId: deleted.match_id };
}

export async function getSystemMetrics() {
  const hub = getActiveHubMetrics();
  const [ballRateRes, aiRes] = await Promise.all([
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM balls WHERE ts >= now() - interval '1 minute'`
    ),
    query<{ feature: string; status: string; count: string }>(
      `SELECT feature, status, COUNT(*)::text AS count
       FROM ai_usage
       WHERE created_at >= now() - interval '24 hours'
       GROUP BY feature, status
       ORDER BY feature, status`
    ),
  ]);

  return {
    realtime: hub,
    ballsLastMinute: Number(ballRateRes.rows[0]?.count ?? 0),
    aiUsage24h: aiRes.rows.map((r) => ({
      feature: r.feature,
      status: r.status,
      count: Number(r.count),
    })),
  };
}

export async function getAuditLogs(limit = 50) {
  const res = await query<{
    id: string;
    actor_id: string | null;
    actor_email: string | null;
    action: string;
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT a.id, a.actor_id, u.email AS actor_email, a.action, a.target_type, a.target_id, a.metadata, a.created_at
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.created_at DESC
     LIMIT $1`,
    [Math.min(200, Math.max(1, limit))]
  );

  return res.rows.map((r) => ({
    id: r.id,
    actorId: r.actor_id,
    actorEmail: r.actor_email ?? 'system',
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    metadata: r.metadata,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function createBugReport(
  actor: AuthUser | undefined,
  input: { pageUrl: string; deviceInfo: string; description: string; screenshotData?: string }
) {
  const res = await query<{
    id: string;
    reporter_name: string;
    status: string;
    created_at: Date;
  }>(
    `INSERT INTO bug_reports (user_id, reporter_name, reporter_email, page_url, device_info, description, screenshot_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, reporter_name, status, created_at`,
    [
      actor?.id ?? null,
      actor?.name ?? 'Guest Fan',
      actor?.email ?? null,
      input.pageUrl,
      input.deviceInfo,
      input.description,
      input.screenshotData ?? null,
    ]
  );
  const row = res.rows[0]!;
  return {
    id: row.id,
    reporterName: row.reporter_name,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listBugReports(limit = 50) {
  const res = await query<{
    id: string;
    reporter_name: string;
    reporter_email: string | null;
    page_url: string;
    device_info: string;
    description: string;
    screenshot_data: string | null;
    status: 'open' | 'resolved';
    created_at: Date;
  }>(
    `SELECT id, reporter_name, reporter_email, page_url, device_info, description, screenshot_data, status, created_at
     FROM bug_reports
     ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created_at DESC
     LIMIT $1`,
    [Math.min(100, Math.max(1, limit))]
  );
  return res.rows.map((r) => ({
    id: r.id,
    reporterName: r.reporter_name,
    reporterEmail: r.reporter_email,
    pageUrl: r.page_url,
    deviceInfo: r.device_info,
    description: r.description,
    screenshotData: r.screenshot_data,
    status: r.status,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function updateBugReportStatus(
  actor: AuthUser,
  bugId: string,
  status: 'open' | 'resolved'
) {
  const res = await query<{ id: string; status: string }>(
    `UPDATE bug_reports SET status = $2 WHERE id = $1 RETURNING id, status`,
    [bugId, status]
  );
  if (!res.rows[0]) {
    throw new AppError(404, 'Bug report not found', { code: 'BUG_NOT_FOUND' });
  }
  await writeAuditLog(actor.id, 'bug.status.updated', 'bug_report', bugId, { status });
  return res.rows[0];
}
