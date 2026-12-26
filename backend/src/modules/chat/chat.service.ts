import { moderateChatMessage } from '../../ai/moderation.js';
import { query } from '../../db/client.js';
import type { AuthUser } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';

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
