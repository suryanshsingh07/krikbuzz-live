import crypto from 'node:crypto';
import { moderateChatMessage } from '../../ai/moderation.js';
import { query } from '../../db/client.js';
import type { AuthUser } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';

export interface ChatGroupRecord {
  id: string;
  code: string;
  name: string;
  createdBy: string | null;
  onlyAdminsSend: boolean;
  myRole?: 'admin' | 'member' | null;
  createdAt: string;
}

export interface ChatGroupMemberRecord {
  userId: string;
  userName: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface CommunityMessageRecord {
  id: string;
  roomKey: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: Date;
}

function mapChatRow(row: ChatRow): ChatMessageRecord {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listRecentMessages(matchId: string, limit = 50): Promise<ChatMessageRecord[]> {
  const exists = await query<{ id: string }>('SELECT id FROM matches WHERE id = $1 LIMIT 1', [
    matchId,
  ]);
  if (exists.rows.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const res = await query<ChatRow>(
    `SELECT id, match_id, user_id, user_name, text, created_at
     FROM chat_messages
     WHERE match_id = $1 AND deleted_at IS NULL
     ORDER BY created_at DESC
     LIMIT $2`,
    [matchId, Math.min(100, Math.max(1, limit))]
  );

  return res.rows.reverse().map(mapChatRow);
}

export async function postChatMessage(
  matchId: string,
  user: AuthUser,
  text: string
): Promise<ChatMessageRecord> {
  // Check mute status first.
  if (user.mutedUntil && new Date(user.mutedUntil).getTime() > Date.now()) {
    throw new AppError(403, 'You are currently muted from chat', { code: 'USER_MUTED' });
  }

  // Moderate BEFORE saving or broadcasting.
  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    throw new AppError(422, moderation.reason ?? 'Message blocked by moderation', {
      code: 'ABUSIVE_CHAT',
    });
  }

  const exists = await query<{ id: string }>('SELECT id FROM matches WHERE id = $1 LIMIT 1', [
    matchId,
  ]);
  if (exists.rows.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const res = await query<ChatRow>(
    `INSERT INTO chat_messages (match_id, user_id, user_name, text)
     VALUES ($1, $2, $3, $4)
     RETURNING id, match_id, user_id, user_name, text, created_at`,
    [matchId, user.id, user.name, text]
  );

  return mapChatRow(res.rows[0]!);
}

// --- Global Live Chat & Private Friend Groups ---

function generateGroupCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

export async function createChatGroup(user: AuthUser, rawName: string): Promise<ChatGroupRecord> {
  const name = rawName.trim();
  if (name.length < 2 || name.length > 60) {
    throw new AppError(400, 'Group name must be between 2 and 60 characters.', {
      code: 'INVALID_GROUP_NAME',
    });
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateGroupCode();
    const id = crypto.randomUUID();
    const res = await query<{
      id: string;
      code: string;
      name: string;
      created_by: string | null;
      only_admins_send: boolean;
      created_at: Date;
    }>(
      `INSERT INTO chat_groups (id, code, name, created_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO NOTHING
       RETURNING id, code, name, created_by, only_admins_send, created_at`,
      [id, code, name, user.id]
    );
    const row = res.rows[0];
    if (row) {
      await query(
        `INSERT INTO chat_group_members (group_id, user_id, user_name, role)
         VALUES ($1, $2, $3, 'admin')
         ON CONFLICT (group_id, user_id) DO UPDATE SET role = 'admin', removed_at = NULL`,
        [row.id, user.id, user.name]
      );
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        createdBy: row.created_by,
        onlyAdminsSend: row.only_admins_send,
        myRole: 'admin',
        createdAt: row.created_at.toISOString(),
      };
    }
  }

  throw new AppError(500, 'Could not generate a unique group code. Try again.');
}

async function ensureMemberAndGetRole(
  group: { id: string; created_by: string | null },
  user?: AuthUser | null
): Promise<'admin' | 'member' | null> {
  if (!user) return null;

  const existing = await query<{ role: 'admin' | 'member'; removed_at: Date | null }>(
    `SELECT role, removed_at FROM chat_group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1`,
    [group.id, user.id]
  );
  const row = existing.rows[0];
  if (row) {
    if (row.removed_at) {
      throw new AppError(403, 'You were removed from this group by an admin.', {
        code: 'GROUP_REMOVED',
      });
    }
    return group.created_by === user.id ? 'admin' : row.role;
  }

  const initialRole: 'admin' | 'member' = group.created_by === user.id ? 'admin' : 'member';
  await query(
    `INSERT INTO chat_group_members (group_id, user_id, user_name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (group_id, user_id) DO NOTHING`,
    [group.id, user.id, user.name, initialRole]
  );
  return initialRole;
}

async function requireGroupAdmin(
  code: string,
  user: AuthUser
): Promise<{ id: string; code: string; name: string; created_by: string | null; only_admins_send: boolean; created_at: Date }> {
  const res = await query<{
    id: string;
    code: string;
    name: string;
    created_by: string | null;
    only_admins_send: boolean;
    created_at: Date;
  }>(
    `SELECT id, code, name, created_by, only_admins_send, created_at
     FROM chat_groups WHERE code = $1 LIMIT 1`,
    [code.trim().toUpperCase()]
  );
  const group = res.rows[0];
  if (!group) {
    throw new AppError(404, `Group code '${code.trim().toUpperCase()}' not found.`, {
      code: 'GROUP_NOT_FOUND',
    });
  }

  const role = await ensureMemberAndGetRole(group, user);
  if (role !== 'admin') {
    throw new AppError(403, 'Only group admins can perform this action.', {
      code: 'GROUP_ADMIN_REQUIRED',
    });
  }
  return group;
}

export async function getChatGroupByCode(
  rawCode: string,
  user?: AuthUser | null
): Promise<ChatGroupRecord> {
  const code = rawCode.trim().toUpperCase();
  const res = await query<{
    id: string;
    code: string;
    name: string;
    created_by: string | null;
    only_admins_send: boolean;
    created_at: Date;
  }>(
    `SELECT id, code, name, created_by, only_admins_send, created_at
     FROM chat_groups
     WHERE code = $1
     LIMIT 1`,
    [code]
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, `Group code '${code}' not found.`, { code: 'GROUP_NOT_FOUND' });
  }
  const myRole = await ensureMemberAndGetRole(row, user);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    createdBy: row.created_by,
    onlyAdminsSend: row.only_admins_send,
    myRole,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listUserGroups(userId: string): Promise<ChatGroupRecord[]> {
  const res = await query<{
    id: string;
    code: string;
    name: string;
    created_by: string | null;
    only_admins_send: boolean;
    created_at: Date;
    my_role: 'admin' | 'member' | null;
  }>(
    `SELECT DISTINCT g.id, g.code, g.name, g.created_by, g.only_admins_send, g.created_at,
            CASE WHEN g.created_by = $1 THEN 'admin' ELSE COALESCE(gm.role, 'member') END AS my_role
     FROM chat_groups g
     LEFT JOIN chat_group_members gm ON gm.group_id = g.id AND gm.user_id = $1
     LEFT JOIN community_messages m ON m.room_key = ('group:' || g.code) AND m.user_id = $1
     WHERE (g.created_by = $1 OR (gm.user_id = $1 AND gm.removed_at IS NULL) OR (m.id IS NOT NULL AND gm.removed_at IS NULL))
     ORDER BY g.created_at DESC
     LIMIT 30`,
    [userId]
  );
  return res.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    createdBy: row.created_by,
    onlyAdminsSend: row.only_admins_send,
    myRole: row.my_role,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function listGroupMembers(
  rawCode: string,
  user: AuthUser
): Promise<ChatGroupMemberRecord[]> {
  const group = await getChatGroupByCode(rawCode, user);
  const res = await query<{
    user_id: string;
    user_name: string;
    role: 'admin' | 'member';
    joined_at: Date;
  }>(
    `SELECT user_id, user_name, role, joined_at
     FROM chat_group_members
     WHERE group_id = $1 AND removed_at IS NULL
     ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, joined_at ASC`,
    [group.id]
  );
  return res.rows.map((r) => ({
    userId: r.user_id,
    userName: r.user_name,
    role: r.role,
    joinedAt: r.joined_at.toISOString(),
  }));
}

export async function updateGroupSettings(
  rawCode: string,
  user: AuthUser,
  patch: { onlyAdminsSend?: boolean; name?: string }
): Promise<ChatGroupRecord> {
  const group = await requireGroupAdmin(rawCode, user);
  const nextOnlyAdmins =
    typeof patch.onlyAdminsSend === 'boolean' ? patch.onlyAdminsSend : group.only_admins_send;
  const nextName =
    typeof patch.name === 'string' && patch.name.trim().length >= 2
      ? patch.name.trim()
      : group.name;

  const updated = await query<{
    id: string;
    code: string;
    name: string;
    created_by: string | null;
    only_admins_send: boolean;
    created_at: Date;
  }>(
    `UPDATE chat_groups
     SET only_admins_send = $2, name = $3
     WHERE id = $1
     RETURNING id, code, name, created_by, only_admins_send, created_at`,
    [group.id, nextOnlyAdmins, nextName]
  );
  const row = updated.rows[0]!;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    createdBy: row.created_by,
    onlyAdminsSend: row.only_admins_send,
    myRole: 'admin',
    createdAt: row.created_at.toISOString(),
  };
}

export async function updateGroupMemberRole(
  rawCode: string,
  user: AuthUser,
  targetUserId: string,
  role: 'admin' | 'member'
): Promise<void> {
  const group = await requireGroupAdmin(rawCode, user);
  if (group.created_by === targetUserId && role !== 'admin') {
    throw new AppError(400, 'Group creator must remain an admin.', {
      code: 'CANNOT_DEMOTE_CREATOR',
    });
  }
  const res = await query(
    `UPDATE chat_group_members
     SET role = $3
     WHERE group_id = $1 AND user_id = $2 AND removed_at IS NULL`,
    [group.id, targetUserId, role]
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'Member not found in this group.', { code: 'MEMBER_NOT_FOUND' });
  }
}

export async function removeGroupMember(
  rawCode: string,
  user: AuthUser,
  targetUserId: string
): Promise<void> {
  const group = await requireGroupAdmin(rawCode, user);
  if (group.created_by === targetUserId) {
    throw new AppError(400, 'Group creator cannot be removed.', {
      code: 'CANNOT_REMOVE_CREATOR',
    });
  }
  const res = await query(
    `UPDATE chat_group_members
     SET removed_at = now(), role = 'member'
     WHERE group_id = $1 AND user_id = $2 AND removed_at IS NULL`,
    [group.id, targetUserId]
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'Member not found in this group.', { code: 'MEMBER_NOT_FOUND' });
  }
}

export async function deleteChatGroup(rawCode: string, user: AuthUser): Promise<void> {
  const group = await requireGroupAdmin(rawCode, user);
  await query('DELETE FROM community_messages WHERE room_key = $1', [`group:${group.code}`]);
  await query('DELETE FROM chat_groups WHERE id = $1', [group.id]);
}

export async function listCommunityMessages(
  roomKey: string,
  limit = 60
): Promise<CommunityMessageRecord[]> {
  const res = await query<{
    id: string;
    room_key: string;
    user_id: string;
    user_name: string;
    text: string;
    created_at: Date;
  }>(
    `SELECT id, room_key, user_id, user_name, text, created_at
     FROM community_messages
     WHERE room_key = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [roomKey, Math.min(100, Math.max(1, limit))]
  );
  return res.rows.reverse().map((row) => ({
    id: row.id,
    roomKey: row.room_key,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function postCommunityMessage(
  roomKey: string,
  user: AuthUser,
  text: string
): Promise<CommunityMessageRecord> {
  if (user.mutedUntil && new Date(user.mutedUntil).getTime() > Date.now()) {
    throw new AppError(403, 'You are currently muted from chat', { code: 'USER_MUTED' });
  }

  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    throw new AppError(422, moderation.reason ?? 'Message blocked by moderation', {
      code: 'ABUSIVE_CHAT',
    });
  }

  const res = await query<{
    id: string;
    room_key: string;
    user_id: string;
    user_name: string;
    text: string;
    created_at: Date;
  }>(
    `INSERT INTO community_messages (id, room_key, user_id, user_name, text)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, room_key, user_id, user_name, text, created_at`,
    [crypto.randomUUID(), roomKey, user.id, user.name, text]
  );
  const row = res.rows[0]!;
  return {
    id: row.id,
    roomKey: row.room_key,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: row.created_at.toISOString(),
  };
}
