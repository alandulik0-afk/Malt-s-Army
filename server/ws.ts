import type http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { buildAuthUser, getUserBySessionCookieHeader, hasStaffAccess, type AuthUser } from './auth.ts';
import { db, logAudit } from './db.ts';
import { normalizeUsername, sanitizeText } from './security.ts';

export interface DbChannelRow {
  id: number;
  slug: string;
  name: string;
  type: 'text' | 'voice';
  description: string;
  mod_only: number;
  owner_only_open: number;
  is_open: number;
  is_system: number;
  sort_order: number;
  updated_at: string;
}

interface SocketMeta {
  ws: WebSocket;
  userId: number;
  room: string | null;
  muted: boolean;
  cameraOn: boolean;
  connectedAt: number;
}

const userSockets = new Map<number, Set<SocketMeta>>();
let wss: WebSocketServer | null = null;

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function broadcastToAll(payload: Record<string, unknown>): void {
  for (const set of userSockets.values()) {
    for (const meta of set) {
      sendJson(meta.ws, payload);
    }
  }
}

export function broadcastToUsers(userIds: number[], payload: Record<string, unknown>): void {
  const unique = new Set(userIds);
  for (const uid of unique) {
    const set = userSockets.get(uid);
    if (!set) continue;
    for (const meta of set) {
      sendJson(meta.ws, payload);
    }
  }
}

export function broadcastToModerators(payload: Record<string, unknown>): void {
  for (const [uid, set] of userSockets.entries()) {
    const user = buildAuthUser(uid);
    if (!user || user.status !== 'ACTIVE' || !hasStaffAccess(user)) continue;
    for (const meta of set) {
      sendJson(meta.ws, payload);
    }
  }
}

export function disconnectUserSockets(userId: number, reason: string): void {
  const set = userSockets.get(userId);
  if (!set) return;
  for (const meta of Array.from(set)) {
    sendJson(meta.ws, { type: 'system:kicked', reason });
    try {
      meta.ws.close(4003, reason.slice(0, 120));
    } catch {
      // ignore close errors
    }
  }
  userSockets.delete(userId);
  broadcastPresence();
  broadcastChannels();
}

export function getOnlineUserIds(): number[] {
  return Array.from(userSockets.keys());
}

function getAllChannelRows(): DbChannelRow[] {
  return db
    .prepare(`
      SELECT id, slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order, updated_at
      FROM channels
      ORDER BY sort_order ASC, id ASC
    `)
    .all() as unknown as DbChannelRow[];
}

function getChannelBySlug(type: 'text' | 'voice', slug: string): DbChannelRow | undefined {
  return db
    .prepare(`
      SELECT id, slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order, updated_at
      FROM channels
      WHERE type = ? AND lower(slug) = lower(?)
    `)
    .get(type, slug) as DbChannelRow | undefined;
}

function getRoomParticipants(roomKey: string) {
  const seen = new Set<number>();
  const participants: {
    userId: number;
    username: string;
    displayName: string;
    avatarUrl: string;
    isOwner: boolean;
    canModerate: boolean;
    roleColor: string;
    muted: boolean;
    cameraOn: boolean;
  }[] = [];

  for (const [uid, set] of userSockets.entries()) {
    for (const meta of set) {
      if (meta.room === roomKey && !seen.has(uid)) {
        seen.add(uid);
        const u = buildAuthUser(uid);
        if (!u || u.status !== 'ACTIVE') continue;
        participants.push({
          userId: u.id,
          username: u.username,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          isOwner: u.isOwner,
          canModerate: u.canModerate,
          roleColor: u.roles[0]?.color || '#A855F7',
          muted: meta.muted,
          cameraOn: meta.cameraOn,
        });
      }
    }
  }
  return participants;
}

export function getChannelsSnapshotForUser(user: AuthUser) {
  const rows = getAllChannelRows();
  const stateRows = db
    .prepare(`
      SELECT rs.room_key, rs.is_open, rs.opened_by, rs.updated_at,
             COALESCE(u.display_name, '') as opened_by_name
      FROM room_state rs
      LEFT JOIN users u ON u.id = rs.opened_by
    `)
    .all() as {
    room_key: string;
    is_open: number;
    opened_by: number | null;
    updated_at: string;
    opened_by_name: string;
  }[];
  const stateMap = new Map(stateRows.map((r) => [r.room_key, r]));

  const textChannels = rows
    .filter((c) => c.type === 'text' && (c.mod_only === 0 || hasStaffAccess(user)))
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      type: 'text' as const,
      description: c.description,
      modOnly: c.mod_only === 1,
      ownerOnlyOpen: c.owner_only_open === 1,
      isOpen: c.is_open === 1,
      isSystem: c.is_system === 1,
      sortOrder: c.sort_order,
    }));

  const rooms = rows
    .filter((c) => c.type === 'voice' && (c.mod_only === 0 || hasStaffAccess(user)))
    .map((c) => {
      const st = stateMap.get(c.slug);
      return {
        id: c.id,
        roomKey: c.slug,
        name: c.name,
        description: c.description,
        isOpen: c.owner_only_open === 1 ? (st ? st.is_open === 1 : c.is_open === 1) : c.is_open === 1,
        modOnly: c.mod_only === 1,
        ownerOnlyOpen: c.owner_only_open === 1,
        isSystem: c.is_system === 1,
        openedBy: st?.opened_by ?? null,
        openedByName: st?.opened_by_name || '',
        updatedAt: st?.updated_at || c.updated_at || '',
        participants: getRoomParticipants(c.slug),
      };
    });

  return { textChannels, rooms };
}

export function broadcastChannels(): void {
  for (const [uid, set] of userSockets.entries()) {
    const u = buildAuthUser(uid);
    if (!u || u.status !== 'ACTIVE') continue;
    const { textChannels, rooms } = getChannelsSnapshotForUser(u);
    for (const meta of set) {
      sendJson(meta.ws, { type: 'channels:update', textChannels, rooms });
      sendJson(meta.ws, { type: 'rooms:state', rooms });
    }
  }
}

export function ejectUsersFromRoom(roomKey: string, reason: string): void {
  for (const set of userSockets.values()) {
    for (const meta of set) {
      if (meta.room === roomKey) {
        meta.room = null;
        sendJson(meta.ws, { type: 'room:stage-closed', by: reason });
      }
    }
  }
  broadcastChannels();
}

export function broadcastRoomStates(): void {
  broadcastChannels();
}

function broadcastPresence(): void {
  const onlineIds = getOnlineUserIds();
  broadcastToAll({ type: 'presence:update', onlineUserIds: onlineIds });
}

function isUserTimedOut(user: AuthUser): { active: boolean; remainingMinutes: number; until: string | null } {
  if (!user.timeoutUntil) return { active: false, remainingMinutes: 0, until: null };
  const ms = new Date(user.timeoutUntil).getTime();
  if (Number.isNaN(ms) || ms <= Date.now()) {
    db.prepare('UPDATE users SET timeout_until = NULL WHERE id = ?').run(user.id);
    return { active: false, remainingMinutes: 0, until: null };
  }
  return {
    active: true,
    remainingMinutes: Math.max(1, Math.ceil((ms - Date.now()) / 60000)),
    until: user.timeoutUntil,
  };
}

function areFriends(userA: number, userB: number): boolean {
  if (userA === userB) return false;
  const row = db
    .prepare(`
      SELECT id FROM friend_requests
      WHERE status = 'ACCEPTED'
        AND ((requester_id = ? AND recipient_id = ?) OR (requester_id = ? AND recipient_id = ?))
      LIMIT 1
    `)
    .get(userA, userB, userB, userA) as { id: number } | undefined;
  return Boolean(row);
}

function insertAndBroadcastChat(
  channelSlug: string,
  user: AuthUser | null,
  content: string,
  messageType: 'text' | 'command' | 'system' = 'text',
  modOnly = false
) {
  const info = db
    .prepare('INSERT INTO chat_messages (channel, user_id, content, message_type) VALUES (?, ?, ?, ?)')
    .run(channelSlug, user?.id ?? null, content, messageType);
  const id = Number(info.lastInsertRowid);
  const row = db.prepare('SELECT created_at FROM chat_messages WHERE id = ?').get(id) as { created_at: string };

  const msg = {
    id,
    channel: channelSlug,
    userId: user?.id ?? null,
    username: user?.username || 'System',
    displayName: user?.displayName || "Malt's Army System",
    avatarUrl: user?.avatarUrl || '',
    roleColor: user?.roles[0]?.color || '#E879F9',
    roleName: user?.roles[0]?.name || (user ? 'Member' : 'System'),
    isOwner: user?.isOwner ?? false,
    canModerate: user?.canModerate ?? false,
    content,
    messageType,
    createdAt: row.created_at,
  };

  if (modOnly || channelSlug === 'mod-chat') {
    broadcastToModerators({ type: 'chat:message', message: msg });
  } else {
    broadcastToAll({ type: 'chat:message', message: msg });
  }
}

function sendAnnouncementMentions(channelSlug: string, content: string, actor: AuthUser): void {
  if (channelSlug !== 'announcement') return;

  const recipientIds = new Set<number>();
  if (/@everyone\\b/i.test(content)) {
    const rows = db.prepare("SELECT id FROM users WHERE status = 'ACTIVE' AND id != ?").all(actor.id) as { id: number }[];
    for (const row of rows) recipientIds.add(row.id);
  }

  const roleMentions = Array.from(content.matchAll(/@([a-z0-9_-]+)/gi))
    .map((match) => match[1].toLowerCase())
    .filter((slug) => slug !== 'everyone');

  for (const slug of new Set(roleMentions)) {
    const role = db.prepare('SELECT id, name FROM roles WHERE lower(slug) = ? OR lower(name) = ?').get(slug, slug) as
      | { id: number; name: string }
      | undefined;
    if (!role) continue;
    const rows = db.prepare('SELECT user_id FROM user_roles WHERE role_id = ? AND user_id != ?').all(role.id, actor.id) as
      { user_id: number }[];
    for (const row of rows) recipientIds.add(row.user_id);
  }

  if (recipientIds.size > 0) {
    broadcastToUsers(Array.from(recipientIds), {
      type: 'chat:mention',
      channel: channelSlug,
      from: actor.displayName,
      preview: content.slice(0, 180),
    });
  }
}

function handleModCommand(actor: AuthUser, channelSlug: string, rawContent: string): void {
  const trimmed = rawContent.trim();
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === '/help') {
    insertAndBroadcastChat(
      channelSlug,
      null,
      'Available moderation commands: /warn @user <reason> · /timeout @user <minutes> <reason> · /kick @user <reason> (or /spark) · /ban @user <reason> · /unban @user',
      'command',
      true
    );
    return;
  }

  const rawTarget = (parts[1] || '').replace(/^@/, '');
  if (!rawTarget) {
    insertAndBroadcastChat(
      channelSlug,
      null,
      `Usage error for ${cmd}. Specify a target member, e.g. ${cmd} @username reason. Type /help for details.`,
      'command',
      true
    );
    return;
  }

  const targetRow = db
    .prepare('SELECT id, username, display_name, status FROM users WHERE lower(username) = ?')
    .get(normalizeUsername(rawTarget)) as
    | { id: number; username: string; display_name: string; status: string }
    | undefined;

  if (!targetRow) {
    insertAndBroadcastChat(channelSlug, null, `Member @${rawTarget} was not found.`, 'command', true);
    return;
  }

  const target = buildAuthUser(targetRow.id);
  if (!target) {
    insertAndBroadcastChat(channelSlug, null, `Member @${rawTarget} could not be loaded.`, 'command', true);
    return;
  }

  if (cmd !== '/unban' && target.id === actor.id) {
    insertAndBroadcastChat(channelSlug, null, 'You cannot run moderation actions against yourself.', 'command', true);
    return;
  }

  if (target.isOwner && !actor.isOwner) {
    insertAndBroadcastChat(channelSlug, null, 'Only Owners can moderate another Owner account.', 'command', true);
    return;
  }

  if (cmd === '/warn') {
    const reason = sanitizeText(parts.slice(2).join(' '), 300) || 'No reason provided';
    db.prepare(`
      INSERT INTO moderation_actions (actor_id, actor_username, target_user_id, target_username, action, reason)
      VALUES (?, ?, ?, ?, 'WARN', ?)
    `).run(actor.id, actor.username, target.id, target.username, reason);

    logAudit(
      { id: actor.id, username: actor.username },
      'MOD_WARN',
      'user',
      target.id,
      `Warned @${target.username}: ${reason}`
    );

    insertAndBroadcastChat(
      channelSlug,
      null,
      `[WARN] @${actor.username} warned @${target.username}: ${reason}`,
      'command',
      true
    );
    broadcastToUsers([target.id], {
      type: 'moderation:notice',
      action: 'WARN',
      reason,
      by: actor.displayName,
    });
    return;
  }

  if (cmd === '/timeout') {
    const mins = Math.max(1, Math.min(10080, Number(parts[2]) || 10));
    const hasExplicitNum = /^\d+$/.test(parts[2] || '');
    const reason =
      sanitizeText(parts.slice(hasExplicitNum ? 3 : 2).join(' '), 300) || 'Cooldown timeout';
    const until = new Date(Date.now() + mins * 60 * 1000).toISOString();

    db.prepare("UPDATE users SET timeout_until = ?, updated_at = datetime('now') WHERE id = ?").run(
      until,
      target.id
    );
    db.prepare(`
      INSERT INTO moderation_actions (actor_id, actor_username, target_user_id, target_username, action, duration_minutes, reason)
      VALUES (?, ?, ?, ?, 'TIMEOUT', ?, ?)
    `).run(actor.id, actor.username, target.id, target.username, mins, reason);

    logAudit(
      { id: actor.id, username: actor.username },
      'MOD_TIMEOUT',
      'user',
      target.id,
      `Timed out @${target.username} for ${mins}m: ${reason}`
    );

    const targetSockets = userSockets.get(target.id);
    if (targetSockets) {
      for (const meta of targetSockets) {
        meta.room = null;
      }
      broadcastChannels();
    }

    insertAndBroadcastChat(
      channelSlug,
      null,
      `[TIMEOUT] @${actor.username} timed out @${target.username} for ${mins} min: ${reason}`,
      'command',
      true
    );
    broadcastToUsers([target.id], {
      type: 'moderation:notice',
      action: 'TIMEOUT',
      reason: `You are timed out for ${mins} minute(s). Reason: ${reason}`,
      timeoutUntil: until,
      by: actor.displayName,
    });
    return;
  }

  if (cmd === '/kick' || cmd === '/spark') {
    const reason = sanitizeText(parts.slice(2).join(' '), 300) || 'Removed by moderator';
    db.prepare(`
      INSERT INTO moderation_actions (actor_id, actor_username, target_user_id, target_username, action, reason)
      VALUES (?, ?, ?, ?, 'KICK', ?)
    `).run(actor.id, actor.username, target.id, target.username, reason);

    logAudit(
      { id: actor.id, username: actor.username },
      'MOD_KICK',
      'user',
      target.id,
      `Kicked @${target.username}: ${reason}`
    );

    disconnectUserSockets(target.id, `Removed from chat/voice by @${actor.username}: ${reason}`);
    insertAndBroadcastChat(
      channelSlug,
      null,
      `[KICK] @${actor.username} kicked @${target.username}: ${reason}`,
      'command',
      true
    );
    return;
  }

  if (cmd === '/ban') {
    const reason = sanitizeText(parts.slice(2).join(' '), 300) || 'Banned by moderator';
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE users SET status = 'SUSPENDED', updated_at = datetime('now') WHERE id = ?").run(
        target.id
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
      db.prepare(`
        INSERT INTO moderation_actions (actor_id, actor_username, target_user_id, target_username, action, reason)
        VALUES (?, ?, ?, ?, 'BAN', ?)
      `).run(actor.id, actor.username, target.id, target.username, reason);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    logAudit(
      { id: actor.id, username: actor.username },
      'MOD_BAN',
      'user',
      target.id,
      `Banned @${target.username}: ${reason}`
    );

    disconnectUserSockets(target.id, `Your account was banned by @${actor.username}: ${reason}`);
    insertAndBroadcastChat(
      channelSlug,
      null,
      `[BAN] @${actor.username} banned @${target.username} and revoked active sessions: ${reason}`,
      'command',
      true
    );
    return;
  }

  if (cmd === '/unban') {
    db.prepare(
      "UPDATE users SET status = 'ACTIVE', timeout_until = NULL, updated_at = datetime('now') WHERE id = ?"
    ).run(target.id);
    db.prepare(`
      INSERT INTO moderation_actions (actor_id, actor_username, target_user_id, target_username, action, reason)
      VALUES (?, ?, ?, ?, 'UNBAN', 'Account restored')
    `).run(actor.id, actor.username, target.id, target.username);

    logAudit(
      { id: actor.id, username: actor.username },
      'MOD_UNBAN',
      'user',
      target.id,
      `Unbanned @${target.username}.`
    );

    insertAndBroadcastChat(
      channelSlug,
      null,
      `[UNBAN] @${actor.username} unbanned @${target.username}.`,
      'command',
      true
    );
    return;
  }

  insertAndBroadcastChat(
    channelSlug,
    null,
    `Unknown command "${cmd}". Type /help to see all moderation commands.`,
    'command',
    true
  );
}

export function setupWebSocket(server: http.Server): void {
  wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      pathname = url.pathname;
    } catch {
      return;
    }

    if (pathname !== '/ws') {
      return;
    }

    const user = getUserBySessionCookieHeader(req.headers.cookie);
    if (!user || user.status !== 'ACTIVE') {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss!.handleUpgrade(req, socket, head, (ws) => {
      wss!.emit('connection', ws, req, user);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, initialUser: AuthUser) => {
    const meta: SocketMeta = {
      ws,
      userId: initialUser.id,
      room: null,
      muted: false,
      cameraOn: false,
      connectedAt: Date.now(),
    };

    if (!userSockets.has(initialUser.id)) {
      userSockets.set(initialUser.id, new Set());
    }
    userSockets.get(initialUser.id)!.add(meta);

    const { textChannels, rooms } = getChannelsSnapshotForUser(initialUser);
    sendJson(ws, {
      type: 'connected',
      userId: initialUser.id,
      onlineUserIds: getOnlineUserIds(),
      textChannels,
      rooms,
    });
    broadcastPresence();

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }

      const freshUser = buildAuthUser(meta.userId);
      if (!freshUser || freshUser.status !== 'ACTIVE') {
        sendJson(ws, { type: 'system:kicked', reason: 'Your account is no longer active.' });
        ws.close(4003, 'Account suspended');
        return;
      }

      if (meta.room) {
        const joinedRoomRecord = getChannelBySlug('voice', meta.room);
        if (!joinedRoomRecord || (joinedRoomRecord.mod_only === 1 && !hasStaffAccess(freshUser))) {
          notifyRoomLeave(meta.room, freshUser.id);
          meta.room = null;
          meta.cameraOn = false;
          sendJson(ws, { type: 'room:access-revoked' });
          broadcastChannels();
        }
      }

      const type = typeof data.type === 'string' ? data.type : '';

      if (type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (type === 'chat:send') {
        const channelSlug = sanitizeText(data.channel, 48).toLowerCase();
        const content = sanitizeText(data.content, 1500);
        if (!channelSlug || !content) return;

        const ch = getChannelBySlug('text', channelSlug);
        if (!ch) {
          sendJson(ws, { type: 'error', error: 'That text channel no longer exists.' });
          return;
        }
        if (!freshUser.isVerified) {
          sendJson(ws, { type: 'error', error: 'Complete verification before sending messages.' });
          return;
        }
        if (ch.mod_only === 1 && !hasStaffAccess(freshUser)) {
          sendJson(ws, { type: 'error', error: `Moderator permissions required for #${ch.name}.` });
          return;
        }
        if (channelSlug === 'announcement' && !hasStaffAccess(freshUser)) {
          sendJson(ws, { type: 'error', error: 'Only Malt, Owners, Admins, and Moderators can post announcements.' });
          return;
        }
        const timeout = isUserTimedOut(freshUser);
        if (timeout.active) {
          sendJson(ws, {
            type: 'error',
            error: `You are timed out for ~${timeout.remainingMinutes} more minute(s).`,
          });
          return;
        }

        if (ch.mod_only === 1 && content.startsWith('/') && freshUser.canModerate) {
          insertAndBroadcastChat(ch.slug, freshUser, content, 'text', true);
          handleModCommand(freshUser, ch.slug, content);
          return;
        }

        insertAndBroadcastChat(ch.slug, freshUser, content, 'text', ch.mod_only === 1);
        sendAnnouncementMentions(channelSlug, content, freshUser);
        return;
      }

      if (type === 'room:join') {
        const roomKey = sanitizeText(data.roomKey, 48).toLowerCase();
        if (!roomKey) return;

        const room = getChannelBySlug('voice', roomKey);
        if (!room) {
          sendJson(ws, { type: 'error', error: 'That voice channel no longer exists.' });
          return;
        }
        if (!freshUser.isVerified) {
          sendJson(ws, { type: 'error', error: 'Complete verification before joining voice rooms.' });
          return;
        }
        const timeout = isUserTimedOut(freshUser);
        if (timeout.active) {
          sendJson(ws, {
            type: 'error',
            error: `You are timed out for ~${timeout.remainingMinutes} more minute(s) and cannot join voice.`,
          });
          return;
        }
        if (room.mod_only === 1 && !hasStaffAccess(freshUser)) {
          sendJson(ws, { type: 'error', error: `Moderator permissions required for ${room.name}.` });
          return;
        }
        if (room.owner_only_open === 1) {
          const rs = db
            .prepare('SELECT is_open FROM room_state WHERE room_key = ?')
            .get(room.slug) as { is_open: number } | undefined;
          const isOpen = rs ? rs.is_open === 1 : room.is_open === 1;
          if (!isOpen && !freshUser.isOwner) {
            sendJson(ws, {
              type: 'error',
              error: `${room.name} is currently closed. Alan or Malt must open it first.`,
            });
            return;
          }
        }

        const prevRoom = meta.room;
        if (prevRoom && prevRoom !== room.slug) {
          notifyRoomLeave(prevRoom, freshUser.id);
        }
        meta.room = room.slug;
        meta.muted = Boolean(data.muted);
        meta.cameraOn = Boolean(data.cameraOn);

        const peerIds: number[] = [];
        for (const [uid, set] of userSockets.entries()) {
          if (uid === freshUser.id) continue;
          for (const other of set) {
            if (other.room === room.slug) {
              peerIds.push(uid);
              sendJson(other.ws, {
                type: 'room:peer-joined',
                roomKey: room.slug,
                userId: freshUser.id,
                username: freshUser.username,
                displayName: freshUser.displayName,
              });
            }
          }
        }
        sendJson(ws, { type: 'room:joined', roomKey: room.slug, peerIds: Array.from(new Set(peerIds)) });
        broadcastChannels();
        return;
      }

      if (type === 'room:leave') {
        if (meta.room) {
          notifyRoomLeave(meta.room, freshUser.id);
          meta.room = null;
          meta.cameraOn = false;
          broadcastChannels();
        }
        return;
      }

      if (type === 'room:media-state') {
        if (typeof data.muted === 'boolean') meta.muted = data.muted;
        if (typeof data.cameraOn === 'boolean') meta.cameraOn = data.cameraOn;
        if (meta.room) {
          broadcastChannels();
        }
        return;
      }

      if (type === 'room:toggle-stage' || type === 'room:toggle-open') {
        if (!freshUser.isOwner) {
          sendJson(ws, { type: 'error', error: 'Only Alan or Malt (Owners) can open or close stage rooms.' });
          return;
        }
        const roomKey = sanitizeText(data.roomKey, 48).toLowerCase() || 'event_stage';
        const room = getChannelBySlug('voice', roomKey);
        if (!room) return;
        const nextOpen = Boolean(data.isOpen);

        db.prepare(`
          INSERT INTO room_state (room_key, is_open, opened_by, updated_at)
          VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(room_key) DO UPDATE SET is_open = excluded.is_open, opened_by = excluded.opened_by, updated_at = datetime('now')
        `).run(room.slug, nextOpen ? 1 : 0, freshUser.id);
        db.prepare("UPDATE channels SET is_open = ?, updated_at = datetime('now') WHERE id = ?").run(
          nextOpen ? 1 : 0,
          room.id
        );

        if (!nextOpen) {
          for (const set of userSockets.values()) {
            for (const m of set) {
              if (m.room === room.slug) {
                m.room = null;
                sendJson(m.ws, { type: 'room:stage-closed', by: freshUser.displayName });
              }
            }
          }
        }
        insertAndBroadcastChat(
          'general',
          null,
          nextOpen
            ? `${room.name} has been opened by ${freshUser.displayName}! Join the voice room to participate.`
            : `${room.name} was closed by ${freshUser.displayName}.`,
          'system',
          false
        );
        broadcastChannels();
        return;
      }

      if (type === 'room:rtc-offer' || type === 'room:rtc-answer' || type === 'room:rtc-ice') {
        const targetUserId = Number(data.targetUserId);
        if (!meta.room || !Number.isInteger(targetUserId) || targetUserId === freshUser.id) return;
        const targetSet = userSockets.get(targetUserId);
        if (!targetSet) return;
        for (const other of targetSet) {
          if (other.room === meta.room) {
            sendJson(other.ws, {
              type,
              roomKey: meta.room,
              fromUserId: freshUser.id,
              payload: data.payload,
            });
          }
        }
        return;
      }

      if (type === 'dm:send') {
        const targetUserId = Number(data.recipientId);
        const content = sanitizeText(data.content, 1500);
        if (!Number.isInteger(targetUserId) || !content) return;

        if (!freshUser.isVerified) {
          sendJson(ws, { type: 'error', error: 'Complete verification before sending direct messages.' });
          return;
        }
        const timeout = isUserTimedOut(freshUser);
        if (timeout.active) {
          sendJson(ws, { type: 'error', error: `You are timed out for ~${timeout.remainingMinutes} more minute(s).` });
          return;
        }
        if (!areFriends(freshUser.id, targetUserId)) {
          sendJson(ws, {
            type: 'error',
            error: 'You must be accepted friends to send private messages.',
          });
          return;
        }

        const info = db
          .prepare('INSERT INTO direct_messages (sender_id, recipient_id, content) VALUES (?, ?, ?)')
          .run(freshUser.id, targetUserId, content);
        const id = Number(info.lastInsertRowid);
        const row = db.prepare('SELECT created_at FROM direct_messages WHERE id = ?').get(id) as {
          created_at: string;
        };

        broadcastToUsers([freshUser.id, targetUserId], {
          type: 'dm:message',
          message: {
            id,
            senderId: freshUser.id,
            recipientId: targetUserId,
            senderUsername: freshUser.username,
            senderDisplayName: freshUser.displayName,
            senderAvatarUrl: freshUser.avatarUrl,
            content,
            createdAt: row.created_at,
          },
        });
        return;
      }

      if (
        type === 'call:invite' ||
        type === 'call:accept' ||
        type === 'call:decline' ||
        type === 'call:hangup' ||
        type === 'call:rtc-offer' ||
        type === 'call:rtc-answer' ||
        type === 'call:rtc-ice'
      ) {
        const targetUserId = Number(data.targetUserId);
        if (!Number.isInteger(targetUserId) || targetUserId === freshUser.id) return;
        if (!areFriends(freshUser.id, targetUserId)) {
          sendJson(ws, {
            type: 'error',
            error: 'You must be accepted friends to place voice or video calls.',
          });
          return;
        }
        if (type === 'call:invite') {
          const timeout = isUserTimedOut(freshUser);
          if (timeout.active) {
            sendJson(ws, { type: 'error', error: 'You cannot place calls while timed out.' });
            return;
          }
          const online = userSockets.has(targetUserId);
          if (!online) {
            sendJson(ws, { type: 'call:offline', targetUserId });
            return;
          }
        }
        broadcastToUsers([targetUserId], {
          type,
          fromUserId: freshUser.id,
          fromUsername: freshUser.username,
          fromDisplayName: freshUser.displayName,
          fromAvatarUrl: freshUser.avatarUrl,
          mode: data.mode === 'video' ? 'video' : 'audio',
          payload: data.payload,
        });
      }
    });

    ws.on('close', () => {
      const prevRoom = meta.room;
      const set = userSockets.get(meta.userId);
      if (set) {
        set.delete(meta);
        if (set.size === 0) {
          userSockets.delete(meta.userId);
        }
      }
      if (prevRoom) {
        notifyRoomLeave(prevRoom, meta.userId);
        broadcastChannels();
      }
      broadcastPresence();
    });
  });
}

function notifyRoomLeave(roomKey: string, leavingUserId: number): void {
  for (const [uid, set] of userSockets.entries()) {
    if (uid === leavingUserId) continue;
    for (const other of set) {
      if (other.room === roomKey) {
        sendJson(other.ws, {
          type: 'room:peer-left',
          roomKey,
          userId: leavingUserId,
        });
      }
    }
  }
}
