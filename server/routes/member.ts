import { Router } from 'express';
import { buildAuthUser, getUserRolesAndPermissions, hasStaffAccess, requireAuth, requireOwner } from '../auth.ts';
import { db, getSetting, logAudit } from '../db.ts';
import { isSafeImageUrl, isValidDiscordUsername, normalizeUsername, sanitizeText } from '../security.ts';
import {
  broadcastChannels,
  broadcastRoomStates,
  broadcastToUsers,
  getChannelsSnapshotForUser,
  getOnlineUserIds,
} from '../ws.ts';

export const memberRouter = Router();

memberRouter.get('/members', requireAuth, (req, res) => {
  const search = sanitizeText(req.query.q, 60).toLowerCase();
  const roleFilter = sanitizeText(req.query.role, 40).toLowerCase();
  const showDiscord = getSetting('require_discord_visibility_in_directory', 'true') === 'true';
  const canSeeDiscord = showDiscord || req.authUser!.isOwner || req.authUser!.permissions.includes('view_discord_directory');

  const rows = db
    .prepare(`
      SELECT id, username, display_name, discord_username, avatar_url, bio, status,
             is_primary_owner, created_at, last_login_at
      FROM users
      WHERE status = 'ACTIVE'
      ORDER BY is_primary_owner DESC, created_at ASC
    `)
    .all() as {
    id: number;
    username: string;
    display_name: string;
    discord_username: string;
    avatar_url: string;
    bio: string;
    status: 'ACTIVE' | 'SUSPENDED';
    is_primary_owner: number;
    created_at: string;
    last_login_at: string | null;
  }[];

  const members = rows
    .map((u) => {
      const { roles } = getUserRolesAndPermissions(u.id);
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        discordUsername: canSeeDiscord ? u.discord_username : '',
        avatarUrl: u.avatar_url,
        bio: u.bio,
        status: u.status,
        isPrimaryOwner: u.is_primary_owner === 1,
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at,
        roles,
      };
    })
    .filter((m) => {
      if (roleFilter && roleFilter !== 'all') {
        if (!m.roles.some((r) => r.slug.toLowerCase() === roleFilter)) return false;
      }
      if (search) {
        return (
          m.username.toLowerCase().includes(search) ||
          m.displayName.toLowerCase().includes(search) ||
          (canSeeDiscord && m.discordUsername.toLowerCase().includes(search)) ||
          m.roles.some((r) => r.name.toLowerCase().includes(search))
        );
      }
      return true;
    });

  res.json({ members, discordVisible: canSeeDiscord });
});

memberRouter.get('/members/:username', requireAuth, (req, res) => {
  const normalized = normalizeUsername(req.params.username || '');
  const row = db
    .prepare('SELECT id FROM users WHERE lower(username) = ? AND status = ?')
    .get(normalized, 'ACTIVE') as { id: number } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const profile = buildAuthUser(row.id);
  if (!profile) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const showDiscord = getSetting('require_discord_visibility_in_directory', 'true') === 'true';
  const canSeeDiscord =
    showDiscord ||
    req.authUser!.id === profile.id ||
    req.authUser!.isOwner ||
    req.authUser!.permissions.includes('view_discord_directory');

  res.json({
    member: {
      id: profile.id,
      username: profile.username,
      displayName: profile.displayName,
      discordUsername: canSeeDiscord ? profile.discordUsername : '',
      avatarUrl: profile.avatarUrl,
      bio: profile.bio,
      status: profile.status,
      isPrimaryOwner: profile.isPrimaryOwner,
      createdAt: profile.createdAt,
      roles: profile.roles,
    },
  });
});

memberRouter.get('/announcements', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT a.id, a.title, a.category, a.body, a.image_url, a.is_pinned, a.created_at, a.updated_at,
             COALESCE(u.display_name, 'Leadership') as author_name,
             COALESCE(u.avatar_url, '') as author_avatar
      FROM announcements a
      LEFT JOIN users u ON u.id = a.author_id
      ORDER BY a.is_pinned DESC, a.created_at DESC
    `)
    .all();

  res.json({ announcements: rows });
});

memberRouter.get('/roles', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT r.id, r.slug, r.name, r.color, r.description, r.priority, r.is_privileged,
             (SELECT COUNT(*) FROM user_roles ur JOIN users u ON u.id = ur.user_id WHERE ur.role_id = r.id AND u.status = 'ACTIVE') as member_count
      FROM roles r
      ORDER BY r.priority DESC, r.name ASC
    `)
    .all();

  res.json({ roles: rows });
});

memberRouter.get('/activity', requireAuth, (_req, res) => {
  const recentMembers = db
    .prepare(`
      SELECT id, username, display_name, avatar_url, created_at
      FROM users
      WHERE status = 'ACTIVE'
      ORDER BY created_at DESC
      LIMIT 10
    `)
    .all() as { id: number; username: string; display_name: string; avatar_url: string; created_at: string }[];

  const recentAnnouncements = db
    .prepare(`
      SELECT a.id, a.title, a.category, a.created_at, COALESCE(u.display_name, 'Leadership') as author_name
      FROM announcements a
      LEFT JOIN users u ON u.id = a.author_id
      ORDER BY a.created_at DESC
      LIMIT 10
    `)
    .all() as { id: number; title: string; category: string; created_at: string; author_name: string }[];

  const feed = [
    ...recentMembers.map((m) => ({
      id: `member-${m.id}`,
      type: 'member_joined',
      title: `${m.display_name} joined Malt's Army`,
      subtitle: `@${m.username}`,
      avatarUrl: m.avatar_url,
      createdAt: m.created_at,
    })),
    ...recentAnnouncements.map((a) => ({
      id: `ann-${a.id}`,
      type: 'announcement',
      title: a.title,
      subtitle: `${a.category} · Posted by ${a.author_name}`,
      avatarUrl: '',
      createdAt: a.created_at,
    })),
  ]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 16);

  res.json({ feed });
});

// ---- Real-time Community Chat & Dynamic Channels ----

memberRouter.get('/channels', requireAuth, (req, res) => {
  const { textChannels, rooms } = getChannelsSnapshotForUser(req.authUser!);
  res.json({ textChannels, rooms, onlineUserIds: getOnlineUserIds() });
});

// Quick Owner-only channel creation directly from Community Hub
memberRouter.post('/channels', requireOwner, (req, res) => {
  const rawName = sanitizeText(req.body?.name, 40);
  const type = req.body?.type === 'voice' ? 'voice' : 'text';
  const description = sanitizeText(req.body?.description, 200);
  const modOnly = Boolean(req.body?.modOnly);
  const ownerOnlyOpen = type === 'voice' && Boolean(req.body?.ownerOnlyOpen);

  if (!rawName || rawName.length < 2) {
    res.status(400).json({ error: 'Channel name must be at least 2 characters.' });
    return;
  }

  const slug = rawName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, type === 'voice' ? '_' : '-')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 36);

  if (!slug) {
    res.status(400).json({ error: 'Channel name must include letters or numbers.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM channels WHERE type = ? AND lower(slug) = lower(?)')
    .get(type, slug) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: `A ${type} channel with that name already exists.` });
    return;
  }

  const maxSort = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 20) as m FROM channels WHERE type = ?').get(type) as {
      m: number;
    }
  ).m;

  const isOpen = ownerOnlyOpen ? 0 : 1;
  const info = db
    .prepare(`
      INSERT INTO channels (slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `)
    .run(slug, rawName, type, description, modOnly ? 1 : 0, ownerOnlyOpen ? 1 : 0, isOpen, Math.min(80, maxSort + 5), req.authUser!.id);

  if (type === 'voice') {
    db.prepare(`
      INSERT INTO room_state (room_key, is_open, opened_by, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(room_key) DO UPDATE SET is_open = excluded.is_open, opened_by = excluded.opened_by, updated_at = datetime('now')
    `).run(slug, isOpen, req.authUser!.id);
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'CHANNEL_CREATED',
    'channel',
    Number(info.lastInsertRowid),
    `Created ${type} channel "${rawName}" (${slug})${modOnly ? ' [Staff Only]' : ''}.`
  );

  broadcastChannels();
  res.status(201).json({
    ok: true,
    channel: {
      id: Number(info.lastInsertRowid),
      slug,
      name: rawName,
      type,
      description,
      modOnly,
      ownerOnlyOpen,
      isOpen: isOpen === 1,
    },
  });
});

memberRouter.get('/chat/:channel/messages', requireAuth, (req, res) => {
  const user = req.authUser!;
  const channel = sanitizeText(req.params.channel, 48).toLowerCase();
  const ch = db
    .prepare("SELECT id, slug, name, mod_only FROM channels WHERE type = 'text' AND lower(slug) = lower(?)")
    .get(channel) as { id: number; slug: string; name: string; mod_only: number } | undefined;

  if (!ch) {
    res.status(404).json({ error: 'Chat channel not found.' });
    return;
  }
  if (!user.isVerified) {
    res.status(403).json({ error: 'Complete verification before reading community chat.', code: 'UNVERIFIED' });
    return;
  }
  if (ch.mod_only === 1 && !hasStaffAccess(user)) {
    res.status(403).json({ error: `Moderator permissions required for #${ch.name}.` });
    return;
  }

  const rows = db
    .prepare(`
      SELECT m.id, m.channel, m.user_id, m.content, m.message_type, m.created_at,
             COALESCE(u.username, 'System') as username,
             COALESCE(u.display_name, 'Malt''s Army System') as display_name,
             COALESCE(u.avatar_url, '') as avatar_url
      FROM chat_messages m
      LEFT JOIN users u ON u.id = m.user_id
      WHERE lower(m.channel) = lower(?)
      ORDER BY m.id DESC
      LIMIT 100
    `)
    .all(ch.slug) as {
    id: number;
    channel: string;
    user_id: number | null;
    content: string;
    message_type: string;
    created_at: string;
    username: string;
    display_name: string;
    avatar_url: string;
  }[];

  const messages = rows.reverse().map((r) => {
    const profile = r.user_id ? getUserRolesAndPermissions(r.user_id) : null;
    return {
      id: r.id,
      channel: r.channel,
      userId: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      roleColor: profile?.roles[0]?.color || '#E879F9',
      roleName: profile?.roles[0]?.name || (r.user_id ? 'Member' : 'System'),
      isOwner: profile?.isOwner ?? false,
      canModerate: Boolean(
        profile?.isOwner ||
          profile?.roles.some((x) => ['admin', 'moderator'].includes(x.slug.toLowerCase()))
      ),
      content: r.content,
      messageType: r.message_type,
      createdAt: r.created_at,
    };
  });

  res.json({ messages });
});

memberRouter.get('/rooms', requireAuth, (req, res) => {
  const { rooms } = getChannelsSnapshotForUser(req.authUser!);
  res.json({ rooms, onlineUserIds: getOnlineUserIds() });
});

memberRouter.post('/rooms/event-stage', requireOwner, (req, res) => {
  const isOpen = Boolean(req.body?.isOpen);
  db.prepare(`
    INSERT INTO room_state (room_key, is_open, opened_by, updated_at)
    VALUES ('event_stage', ?, ?, datetime('now'))
    ON CONFLICT(room_key) DO UPDATE SET is_open = excluded.is_open, opened_by = excluded.opened_by, updated_at = datetime('now')
  `).run(isOpen ? 1 : 0, req.authUser!.id);
  db.prepare("UPDATE channels SET is_open = ?, updated_at = datetime('now') WHERE type = 'voice' AND slug = 'event_stage'").run(
    isOpen ? 1 : 0
  );

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    isOpen ? 'EVENT_STAGE_OPENED' : 'EVENT_STAGE_CLOSED',
    'room',
    'event_stage',
    `${req.authUser!.displayName} ${isOpen ? 'opened' : 'closed'} the Event Stage.`
  );

  broadcastRoomStates();
  res.json({ ok: true, isOpen });
});

// ---- Friends & Private Direct Messages ----

memberRouter.get('/friends', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const rows = db
    .prepare(`
      SELECT f.id, f.requester_id, f.recipient_id, f.status, f.created_at, f.updated_at,
             CASE WHEN f.requester_id = ? THEN f.recipient_id ELSE f.requester_id END as other_id
      FROM friend_requests f
      WHERE (f.requester_id = ? OR f.recipient_id = ?) AND f.status IN ('PENDING', 'ACCEPTED')
      ORDER BY f.updated_at DESC
    `)
    .all(uid, uid, uid) as {
    id: number;
    requester_id: number;
    recipient_id: number;
    status: 'PENDING' | 'ACCEPTED';
    created_at: string;
    updated_at: string;
    other_id: number;
  }[];

  const onlineSet = new Set(getOnlineUserIds());
  const accepted: unknown[] = [];
  const incoming: unknown[] = [];
  const outgoing: unknown[] = [];

  for (const r of rows) {
    const other = buildAuthUser(r.other_id);
    if (!other || other.status !== 'ACTIVE') continue;
    const item = {
      id: r.id,
      status: r.status,
      createdAt: r.created_at,
      user: {
        id: other.id,
        username: other.username,
        displayName: other.displayName,
        discordUsername: other.discordUsername,
        avatarUrl: other.avatarUrl,
        roles: other.roles,
        isOwner: other.isOwner,
        online: onlineSet.has(other.id),
      },
    };
    if (r.status === 'ACCEPTED') {
      accepted.push(item);
    } else if (r.recipient_id === uid) {
      incoming.push(item);
    } else {
      outgoing.push(item);
    }
  }

  res.json({ accepted, incoming, outgoing });
});

memberRouter.post('/friends/request', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const targetUserId = Number(req.body?.targetUserId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === uid) {
    res.status(400).json({ error: 'Invalid target member.' });
    return;
  }

  const target = db
    .prepare("SELECT id, username, display_name FROM users WHERE id = ? AND status = 'ACTIVE'")
    .get(targetUserId) as { id: number; username: string; display_name: string } | undefined;
  if (!target) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const existing = db
    .prepare(`
      SELECT id, requester_id, recipient_id, status
      FROM friend_requests
      WHERE (requester_id = ? AND recipient_id = ?) OR (requester_id = ? AND recipient_id = ?)
    `)
    .get(uid, targetUserId, targetUserId, uid) as
    | { id: number; requester_id: number; recipient_id: number; status: string }
    | undefined;

  if (existing) {
    if (existing.status === 'ACCEPTED') {
      res.status(409).json({ error: 'You are already friends with this member.' });
      return;
    }
    if (existing.status === 'PENDING' && existing.requester_id === uid) {
      res.status(409).json({ error: 'Friend request already sent.' });
      return;
    }
    if (existing.status === 'PENDING' && existing.recipient_id === uid) {
      db.prepare("UPDATE friend_requests SET status = 'ACCEPTED', updated_at = datetime('now') WHERE id = ?").run(
        existing.id
      );
      broadcastToUsers([uid, targetUserId], { type: 'friends:update' });
      res.json({ ok: true, status: 'ACCEPTED', id: existing.id });
      return;
    }
    // Re-send after declined
    db.prepare(`
      UPDATE friend_requests
      SET requester_id = ?, recipient_id = ?, status = 'PENDING', updated_at = datetime('now')
      WHERE id = ?
    `).run(uid, targetUserId, existing.id);
    broadcastToUsers([uid, targetUserId], { type: 'friends:update' });
    res.json({ ok: true, status: 'PENDING', id: existing.id });
    return;
  }

  const info = db
    .prepare("INSERT INTO friend_requests (requester_id, recipient_id, status) VALUES (?, ?, 'PENDING')")
    .run(uid, targetUserId);
  broadcastToUsers([uid, targetUserId], { type: 'friends:update' });
  res.status(201).json({ ok: true, status: 'PENDING', id: Number(info.lastInsertRowid) });
});

memberRouter.post('/friends/:id/respond', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const id = Number(req.params.id);
  const action = req.body?.action === 'accept' ? 'ACCEPTED' : 'DECLINED';
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid friend request ID.' });
    return;
  }

  const row = db
    .prepare("SELECT id, requester_id, recipient_id, status FROM friend_requests WHERE id = ?")
    .get(id) as
    | { id: number; requester_id: number; recipient_id: number; status: string }
    | undefined;
  if (!row || row.recipient_id !== uid || row.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending friend request not found.' });
    return;
  }

  db.prepare("UPDATE friend_requests SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    action,
    id
  );
  broadcastToUsers([row.requester_id, row.recipient_id], { type: 'friends:update' });
  res.json({ ok: true, status: action });
});

memberRouter.delete('/friends/:id', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const id = Number(req.params.id);
  const row = db
    .prepare('SELECT id, requester_id, recipient_id FROM friend_requests WHERE id = ?')
    .get(id) as { id: number; requester_id: number; recipient_id: number } | undefined;
  if (!row || (row.requester_id !== uid && row.recipient_id !== uid)) {
    res.status(404).json({ error: 'Friend record not found.' });
    return;
  }
  db.prepare('DELETE FROM friend_requests WHERE id = ?').run(id);
  broadcastToUsers([row.requester_id, row.recipient_id], { type: 'friends:update' });
  res.json({ ok: true });
});

memberRouter.get('/dm/:userId', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const otherId = Number(req.params.userId);
  if (!Number.isInteger(otherId) || otherId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const friendship = db
    .prepare(`
      SELECT id FROM friend_requests
      WHERE status = 'ACCEPTED'
        AND ((requester_id = ? AND recipient_id = ?) OR (requester_id = ? AND recipient_id = ?))
    `)
    .get(uid, otherId, otherId, uid);
  if (!friendship) {
    res.status(403).json({ error: 'Accept a friend request first to view private messages.' });
    return;
  }

  const rows = db
    .prepare(`
      SELECT d.id, d.sender_id, d.recipient_id, d.content, d.created_at,
             u.username as sender_username, u.display_name as sender_display_name, u.avatar_url as sender_avatar_url
      FROM direct_messages d
      JOIN users u ON u.id = d.sender_id
      WHERE (d.sender_id = ? AND d.recipient_id = ?) OR (d.sender_id = ? AND d.recipient_id = ?)
      ORDER BY d.id DESC
      LIMIT 100
    `)
    .all(uid, otherId, otherId, uid) as {
    id: number;
    sender_id: number;
    recipient_id: number;
    content: string;
    created_at: string;
    sender_username: string;
    sender_display_name: string;
    sender_avatar_url: string;
  }[];

  res.json({
    messages: rows.reverse().map((r) => ({
      id: r.id,
      senderId: r.sender_id,
      recipientId: r.recipient_id,
      senderUsername: r.sender_username,
      senderDisplayName: r.sender_display_name,
      senderAvatarUrl: r.sender_avatar_url,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

// ---- Mod / Role Claim Requests (reviewed & approved by Malt / Alan) ----

memberRouter.get('/role-requests/mine', requireAuth, (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, discord_username, requested_role_ids, reason, status, review_note, reviewed_at, created_at
      FROM role_requests
      WHERE user_id = ?
      ORDER BY id DESC
    `)
    .all(req.authUser!.id) as {
    id: number;
    discord_username: string;
    requested_role_ids: string;
    reason: string;
    status: string;
    review_note: string;
    reviewed_at: string | null;
    created_at: string;
  }[];

  const allRoles = db.prepare('SELECT id, name, color, slug FROM roles').all() as {
    id: number;
    name: string;
    color: string;
    slug: string;
  }[];
  const roleMap = new Map(allRoles.map((r) => [r.id, r]));

  res.json({
    requests: rows.map((r) => {
      let ids: number[] = [];
      try {
        ids = JSON.parse(r.requested_role_ids);
      } catch {
        ids = [];
      }
      return {
        id: r.id,
        discordUsername: r.discord_username,
        requestedRoles: ids.map((id) => roleMap.get(id)).filter(Boolean),
        reason: r.reason,
        status: r.status,
        reviewNote: r.review_note,
        reviewedAt: r.reviewed_at,
        createdAt: r.created_at,
      };
    }),
  });
});

memberRouter.post('/role-requests', requireAuth, (req, res) => {
  const user = req.authUser!;
  const discordUsername = sanitizeText(req.body?.discordUsername, 40) || user.discordUsername;
  const reason = sanitizeText(req.body?.reason, 1200);
  const rawRoleIds = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];

  if (!discordUsername || !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Please provide your valid Discord username.' });
    return;
  }
  if (!reason || reason.length < 5) {
    res.status(400).json({ error: 'Please briefly explain why you are requesting these role(s).' });
    return;
  }

  const validRoleIds = rawRoleIds
    .map((x: unknown) => Number(x))
    .filter((n: number) => Number.isInteger(n) && n > 0);
  if (validRoleIds.length === 0) {
    res.status(400).json({ error: 'Select at least one role to request.' });
    return;
  }

  // Strictly block requesting the Owner role via self-service
  const placeholders = validRoleIds.map(() => '?').join(',');
  const matchingRoles = db
    .prepare(`SELECT id, slug FROM roles WHERE id IN (${placeholders}) AND lower(slug) != 'owner'`)
    .all(...validRoleIds) as { id: number; slug: string }[];

  if (matchingRoles.length === 0) {
    res.status(400).json({ error: 'Selected roles are not eligible for self-application.' });
    return;
  }

  const pendingCount = db
    .prepare("SELECT COUNT(*) as c FROM role_requests WHERE user_id = ? AND status = 'PENDING'")
    .get(user.id) as { c: number };
  if (pendingCount.c >= 3) {
    res.status(429).json({
      error: 'You already have 3 pending role requests. Please wait for Malt or Alan to review them.',
    });
    return;
  }

  const roleIdsClean = matchingRoles.map((r) => r.id);
  const info = db
    .prepare(`
      INSERT INTO role_requests (user_id, discord_username, requested_role_ids, reason, status)
      VALUES (?, ?, ?, ?, 'PENDING')
    `)
    .run(user.id, discordUsername, JSON.stringify(roleIdsClean), reason);

  logAudit(
    { id: user.id, username: user.username },
    'ROLE_REQUEST_SUBMITTED',
    'role_request',
    Number(info.lastInsertRowid),
    `@${user.username} requested role(s) [${roleIdsClean.join(', ')}] (Discord: ${discordUsername}).`
  );

  res.status(201).json({
    ok: true,
    id: Number(info.lastInsertRowid),
    message: 'Your role/mod request has been submitted and is waiting for Malt or Alan to approve.',
  });
});

memberRouter.get('/moderation-actions/mine', requireAuth, (req, res) => {
  const actions = db
    .prepare(`
      SELECT id, actor_username, action, duration_minutes, reason, created_at
      FROM moderation_actions
      WHERE target_user_id = ?
      ORDER BY id DESC
      LIMIT 25
    `)
    .all(req.authUser!.id);
  res.json({ actions });
});

// ---- Fan Art Gallery ----

memberRouter.get('/fan-art', requireAuth, (req, res) => {
  const uid = req.authUser!.id;
  const rows = db
    .prepare(`
      SELECT f.id, f.user_id, f.title, f.description, f.image_url, f.created_at,
             u.username, u.display_name, u.avatar_url,
             (SELECT COUNT(*) FROM fan_art_likes l WHERE l.fan_art_id = f.id) as like_count,
             (SELECT COUNT(*) FROM fan_art_likes l WHERE l.fan_art_id = f.id AND l.user_id = ?) as liked_by_me
      FROM fan_art f
      JOIN users u ON u.id = f.user_id
      WHERE u.status = 'ACTIVE'
      ORDER BY f.id DESC
      LIMIT 100
    `)
    .all(uid) as {
    id: number;
    user_id: number;
    title: string;
    description: string;
    image_url: string;
    created_at: string;
    username: string;
    display_name: string;
    avatar_url: string;
    like_count: number;
    liked_by_me: number;
  }[];

  res.json({
    artworks: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      title: r.title,
      description: r.description,
      imageUrl: r.image_url,
      likeCount: r.like_count,
      likedByMe: r.liked_by_me > 0,
      createdAt: r.created_at,
    })),
  });
});

memberRouter.post('/fan-art', requireAuth, (req, res) => {
  const user = req.authUser!;
  if (!user.isVerified) {
    res.status(403).json({ error: 'Complete verification before posting Fan Art.', code: 'UNVERIFIED' });
    return;
  }

  const title = sanitizeText(req.body?.title, 100);
  const description = sanitizeText(req.body?.description, 800);
  const imageUrl = sanitizeText(req.body?.imageUrl, 650_000);

  if (!title || title.length < 2) {
    res.status(400).json({ error: 'Please add a title for your Fan Art.' });
    return;
  }
  if (!imageUrl || !isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Please upload a valid image or paste a valid HTTPS image URL.' });
    return;
  }

  const info = db
    .prepare('INSERT INTO fan_art (user_id, title, description, image_url) VALUES (?, ?, ?, ?)')
    .run(user.id, title, description, imageUrl);

  logAudit(
    { id: user.id, username: user.username },
    'FAN_ART_POSTED',
    'fan_art',
    Number(info.lastInsertRowid),
    `@${user.username} posted Fan Art "${title}".`
  );

  res.status(201).json({
    ok: true,
    id: Number(info.lastInsertRowid),
  });
});

memberRouter.post('/fan-art/:id/like', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const uid = req.authUser!.id;
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid artwork ID.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM fan_art WHERE id = ?').get(id);
  if (!exists) {
    res.status(404).json({ error: 'Fan Art not found.' });
    return;
  }

  const liked = db
    .prepare('SELECT 1 FROM fan_art_likes WHERE fan_art_id = ? AND user_id = ?')
    .get(id, uid);

  if (liked) {
    db.prepare('DELETE FROM fan_art_likes WHERE fan_art_id = ? AND user_id = ?').run(id, uid);
  } else {
    db.prepare('INSERT INTO fan_art_likes (fan_art_id, user_id) VALUES (?, ?)').run(id, uid);
  }

  const count = (
    db.prepare('SELECT COUNT(*) as c FROM fan_art_likes WHERE fan_art_id = ?').get(id) as { c: number }
  ).c;

  res.json({ ok: true, likedByMe: !liked, likeCount: count });
});

memberRouter.delete('/fan-art/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const user = req.authUser!;
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid artwork ID.' });
    return;
  }

  const row = db
    .prepare('SELECT id, user_id, title FROM fan_art WHERE id = ?')
    .get(id) as { id: number; user_id: number; title: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Fan Art not found.' });
    return;
  }
  if (row.user_id !== user.id && !user.canModerate && !user.isOwner) {
    res.status(403).json({ error: 'You can only delete your own Fan Art.' });
    return;
  }

  db.prepare('DELETE FROM fan_art WHERE id = ?').run(id);
  logAudit(
    { id: user.id, username: user.username },
    'FAN_ART_DELETED',
    'fan_art',
    id,
    `Deleted Fan Art "${row.title}".`
  );
  res.json({ ok: true });
});
