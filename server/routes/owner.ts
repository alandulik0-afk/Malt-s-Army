import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { buildAuthUser, createSession, getUserRolesAndPermissions, requireOwnerUnlocked } from '../auth.ts';
import {
  ALL_PERMISSIONS,
  BACKUPS_DIR,
  createDatabaseBackup,
  db,
  getAllSettings,
  getSetting,
  hasAnyOwner,
  listDatabaseBackups,
  logAudit,
} from '../db.ts';
import {
  checkRateLimit,
  generateOpaqueToken,
  getClientIp,
  hashPassword,
  hashToken,
  isSafeColor,
  isSafeImageUrl,
  isValidDiscordUsername,
  isValidUsername,
  maskIp,
  normalizeUsername,
  resetRateLimit,
  sanitizeText,
  verifyOwnerSecurityCode,
} from '../security.ts';
import { broadcastChannels, disconnectUserSockets, ejectUsersFromRoom } from '../ws.ts';

export const ownerRouter = Router();

// Public-safe check so the UI knows whether to show Alan's initial setup or the login+code gate
ownerRouter.get('/bootstrap-status', (req, res) => {
  res.json({
    needsSetup: !hasAnyOwner(),
    isAuthenticated: Boolean(req.authUser),
    isOwner: Boolean(req.authUser?.isOwner),
    isUnlocked: Boolean(req.authSession?.isOwnerUnlocked),
    unlockExpiresInMinutes: Math.max(
      5,
      Math.min(720, Number(getSetting('owner_unlock_ttl_minutes', '120')) || 120)
    ),
  });
});

// One-time first-run Owner setup for Alan (permanently locked once any active Owner exists)
ownerRouter.post('/setup', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`owner-setup:${ip}`, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many setup attempts. Please wait ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  if (hasAnyOwner()) {
    res.status(409).json({
      error: 'Initial Owner setup has already been completed.',
    });
    return;
  }

  const securityCode = typeof req.body?.securityCode === 'string' ? req.body.securityCode : '';
  if (!verifyOwnerSecurityCode(securityCode)) {
    res.status(403).json({ error: 'Invalid Owner security code.' });
    return;
  }

  const rawUsername = sanitizeText(req.body?.username, 32);
  const displayName = sanitizeText(req.body?.displayName, 40) || rawUsername;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const avatarUrl =
    sanitizeText(req.body?.avatarUrl, 650_000) ||
    '/src/assets/images/avatar_alan_1798800961537.jpg';

  if (!isValidUsername(rawUsername)) {
    res.status(400).json({
      error: 'Username must be 3–24 characters using letters, numbers, underscores, dots, or hyphens.',
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  if (discordUsername && !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Invalid Discord username format.' });
    return;
  }
  if (!isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Profile picture must be a valid image URL or uploaded image.' });
    return;
  }

  const ownerRole = db.prepare("SELECT id FROM roles WHERE slug = 'owner'").get() as
    | { id: number }
    | undefined;
  if (!ownerRole) {
    res.status(500).json({ error: 'Owner role configuration missing.' });
    return;
  }

  const passwordHash = hashPassword(password);
  let createdUserId = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (hasAnyOwner()) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Initial Owner setup has already been completed.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE lower(username) = ?')
      .get(normalizeUsername(rawUsername)) as { id: number } | undefined;
    if (existing) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'That username is already in use.' });
      return;
    }

    const info = db
      .prepare(`
        INSERT INTO users (username, display_name, password_hash, discord_username, avatar_url, bio, status, is_primary_owner)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 1)
      `)
      .run(
        rawUsername,
        displayName,
        passwordHash,
        discordUsername,
        avatarUrl,
        "Primary Owner of Malt's Army."
      );
    createdUserId = Number(info.lastInsertRowid);

    db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(
      createdUserId,
      ownerRole.id,
      createdUserId
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  resetRateLimit(`owner-setup:${ip}`);
  logAudit(
    { id: createdUserId, username: rawUsername },
    'PRIMARY_OWNER_CREATED',
    'user',
    createdUserId,
    `${displayName} completed initial Primary Owner setup.`
  );

  const session = createSession(req, res, createdUserId, true);
  const authUser = buildAuthUser(createdUserId);

  res.status(201).json({
    authenticated: true,
    user: authUser,
    csrfToken: session.csrfToken,
    isOwnerUnlocked: true,
  });
});

// Unlock Owner Panel for an authenticated Owner using the server-validated security code
ownerRouter.post('/unlock', (req, res) => {
  if (!req.authUser || !req.authSession) {
    res.status(401).json({ error: 'Please sign in with an Owner account first.' });
    return;
  }
  if (!req.authUser.isOwner) {
    res.status(403).json({ error: 'Only accounts with the Owner role can access the Owner Panel.' });
    return;
  }

  const rateKey = `owner-unlock:${req.authUser.id}:${getClientIp(req)}`;
  const limit = checkRateLimit(rateKey, 8, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many failed security code attempts. Wait ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  const securityCode = typeof req.body?.securityCode === 'string' ? req.body.securityCode : '';
  if (!verifyOwnerSecurityCode(securityCode)) {
    logAudit(
      { id: req.authUser.id, username: req.authUser.username },
      'OWNER_UNLOCK_FAILED',
      'session',
      req.authSession.id,
      'Invalid security code entered for Owner Panel.'
    );
    res.status(403).json({ error: 'Incorrect security code.' });
    return;
  }

  resetRateLimit(rateKey);
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE sessions SET owner_verified_at = ? WHERE id = ?').run(
    nowIso,
    req.authSession.id
  );

  logAudit(
    { id: req.authUser.id, username: req.authUser.username },
    'OWNER_PANEL_UNLOCKED',
    'session',
    req.authSession.id,
    'Owner Panel unlocked via verified security code.'
  );

  res.json({ ok: true, isUnlocked: true, ownerVerifiedAt: nowIso });
});

ownerRouter.post('/lock', (req, res) => {
  if (req.authSession) {
    db.prepare('UPDATE sessions SET owner_verified_at = NULL WHERE id = ?').run(req.authSession.id);
  }
  res.json({ ok: true, isUnlocked: false });
});

// Everything below requires BOTH an active Owner account AND verified security code session
ownerRouter.use(requireOwnerUnlocked);

// 1. Dashboard Overview
ownerRouter.get('/dashboard', (_req, res) => {
  const totalMembers = (
    db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }
  ).c;
  const activeMembers = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'ACTIVE'").get() as { c: number }
  ).c;
  const pendingApps = (
    db.prepare("SELECT COUNT(*) as c FROM applications WHERE status = 'PENDING'").get() as { c: number }
  ).c;
  const approvedApps = (
    db.prepare("SELECT COUNT(*) as c FROM applications WHERE status = 'APPROVED'").get() as { c: number }
  ).c;
  const rejectedApps = (
    db.prepare("SELECT COUNT(*) as c FROM applications WHERE status = 'REJECTED'").get() as { c: number }
  ).c;
  const pendingResets = (
    db.prepare("SELECT COUNT(*) as c FROM password_resets WHERE status = 'REQUESTED'").get() as {
      c: number;
    }
  ).c;

  const recentAccounts = db
    .prepare(`
      SELECT id, username, display_name, discord_username, avatar_url, status, is_primary_owner, created_at
      FROM users
      ORDER BY created_at DESC
      LIMIT 6
    `)
    .all() as {
    id: number;
    username: string;
    display_name: string;
    discord_username: string;
    avatar_url: string;
    status: string;
    is_primary_owner: number;
    created_at: string;
  }[];

  const recentLogs = db
    .prepare(`
      SELECT id, actor_username, action, target_type, target_id, details, created_at
      FROM audit_logs
      ORDER BY id DESC
      LIMIT 10
    `)
    .all();

  const recentApps = db
    .prepare(`
      SELECT id, reference_code, username, discord_username, avatar_url, status, created_at
      FROM applications
      WHERE status = 'PENDING'
      ORDER BY created_at ASC
      LIMIT 5
    `)
    .all();

  res.json({
    metrics: {
      totalMembers,
      activeMembers,
      pendingApps,
      approvedApps,
      rejectedApps,
      pendingResets,
    },
    recentAccounts: recentAccounts.map((u) => ({
      ...u,
      roles: getUserRolesAndPermissions(u.id).roles,
    })),
    recentLogs,
    recentApps,
  });
});

// 2. Applications Management
ownerRouter.get('/applications', (req, res) => {
  const status = sanitizeText(req.query.status, 20).toUpperCase();
  let rows;
  if (['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
    rows = db
      .prepare(`
        SELECT a.id, a.reference_code, a.username, a.display_name, a.discord_username, a.avatar_url,
               a.introduction, a.reason, a.status, a.review_note, a.reviewed_at, a.created_user_id, a.created_at,
               COALESCE(u.display_name, '') as reviewer_name
        FROM applications a
        LEFT JOIN users u ON u.id = a.reviewed_by
        WHERE a.status = ?
        ORDER BY a.created_at DESC
      `)
      .all(status);
  } else {
    rows = db
      .prepare(`
        SELECT a.id, a.reference_code, a.username, a.display_name, a.discord_username, a.avatar_url,
               a.introduction, a.reason, a.status, a.review_note, a.reviewed_at, a.created_user_id, a.created_at,
               COALESCE(u.display_name, '') as reviewer_name
        FROM applications a
        LEFT JOIN users u ON u.id = a.reviewed_by
        ORDER BY CASE a.status WHEN 'PENDING' THEN 0 ELSE 1 END, a.created_at DESC
      `)
      .all();
  }
  res.json({ applications: rows });
});

ownerRouter.post('/applications/:id/approve', (req, res) => {
  const appId = Number(req.params.id);
  if (!Number.isInteger(appId) || appId <= 0) {
    res.status(400).json({ error: 'Invalid application ID.' });
    return;
  }

  const roleIdsRaw = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];
  const roleIds: number[] = roleIdsRaw
    .map((x: unknown) => Number(x))
    .filter((n: number) => Number.isInteger(n) && n > 0);
  const reviewNote = sanitizeText(req.body?.reviewNote, 500);

  const appRow = db
    .prepare('SELECT * FROM applications WHERE id = ?')
    .get(appId) as
    | {
        id: number;
        reference_code: string;
        username: string;
        display_name: string;
        password_hash: string;
        discord_username: string;
        avatar_url: string;
        introduction: string;
        status: string;
      }
    | undefined;

  if (!appRow) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  if (appRow.status !== 'PENDING') {
    res.status(409).json({ error: `Application has already been ${appRow.status.toLowerCase()}.` });
    return;
  }

  // Fallback to Member role if no roles were specified
  let finalRoleIds = roleIds;
  if (finalRoleIds.length === 0) {
    const memberRole = db.prepare("SELECT id FROM roles WHERE slug = 'member'").get() as
      | { id: number }
      | undefined;
    if (memberRole) finalRoleIds = [memberRole.id];
  }

  let newUserId = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT id FROM users WHERE lower(username) = ?')
      .get(normalizeUsername(appRow.username)) as { id: number } | undefined;
    if (existing) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'An account with this username already exists.' });
      return;
    }

    const userInfo = db
      .prepare(`
        INSERT INTO users (username, display_name, password_hash, discord_username, avatar_url, bio, status)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
      `)
      .run(
        appRow.username,
        appRow.display_name || appRow.username,
        appRow.password_hash,
        appRow.discord_username,
        appRow.avatar_url,
        appRow.introduction
      );
    newUserId = Number(userInfo.lastInsertRowid);

    const insertRole = db.prepare(
      'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)'
    );
    const validRoleCheck = db.prepare('SELECT id, name FROM roles WHERE id = ?');
    const assignedNames: string[] = [];

    for (const rid of finalRoleIds) {
      const r = validRoleCheck.get(rid) as { id: number; name: string } | undefined;
      if (r) {
        insertRole.run(newUserId, r.id, req.authUser!.id);
        assignedNames.push(r.name);
      }
    }

    db.prepare(`
      UPDATE applications
      SET status = 'APPROVED', review_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), created_user_id = ?
      WHERE id = ?
    `).run(reviewNote, req.authUser!.id, newUserId, appId);

    logAudit(
      { id: req.authUser!.id, username: req.authUser!.username },
      'APPLICATION_APPROVED',
      'application',
      appRow.reference_code,
      `Approved ${appRow.username} (Discord: ${appRow.discord_username}) with roles: ${assignedNames.join(', ') || 'None'}.`
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, userId: newUserId, message: `${appRow.username} has been approved.` });
});

ownerRouter.post('/applications/:id/reject', (req, res) => {
  const appId = Number(req.params.id);
  if (!Number.isInteger(appId) || appId <= 0) {
    res.status(400).json({ error: 'Invalid application ID.' });
    return;
  }
  const reviewNote = sanitizeText(req.body?.reviewNote, 500);

  const appRow = db
    .prepare('SELECT id, reference_code, username, discord_username, status FROM applications WHERE id = ?')
    .get(appId) as
    | { id: number; reference_code: string; username: string; discord_username: string; status: string }
    | undefined;

  if (!appRow) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  if (appRow.status !== 'PENDING') {
    res.status(409).json({ error: `Application has already been ${appRow.status.toLowerCase()}.` });
    return;
  }

  db.prepare(`
    UPDATE applications
    SET status = 'REJECTED', review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
    WHERE id = ?
  `).run(reviewNote, req.authUser!.id, appId);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'APPLICATION_REJECTED',
    'application',
    appRow.reference_code,
    `Rejected application for ${appRow.username} (Discord: ${appRow.discord_username}). ${reviewNote}`
  );

  res.json({ ok: true, message: `Application for ${appRow.username} was rejected.` });
});

// 3. Accounts & Members Management
ownerRouter.get('/accounts', (req, res) => {
  const search = sanitizeText(req.query.q, 60).toLowerCase();
  const statusFilter = sanitizeText(req.query.status, 20).toUpperCase();

  const rows = db
    .prepare(`
      SELECT id, username, display_name, discord_username, avatar_url, bio, status,
             is_primary_owner, created_at, updated_at, last_login_at
      FROM users
      ORDER BY is_primary_owner DESC, created_at DESC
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
    updated_at: string;
    last_login_at: string | null;
  }[];

  const accounts = rows
    .map((u) => {
      const rp = getUserRolesAndPermissions(u.id);
      const customPerms = db
        .prepare('SELECT permission_key, granted FROM user_permissions WHERE user_id = ?')
        .all(u.id) as { permission_key: string; granted: number }[];
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        discordUsername: u.discord_username,
        avatarUrl: u.avatar_url,
        bio: u.bio,
        status: u.status,
        isPrimaryOwner: u.is_primary_owner === 1,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
        lastLoginAt: u.last_login_at,
        roles: rp.roles,
        permissions: rp.permissions,
        customPermissions: customPerms,
        isOwner: rp.isOwner,
      };
    })
    .filter((a) => {
      if (statusFilter && ['ACTIVE', 'SUSPENDED'].includes(statusFilter) && a.status !== statusFilter) {
        return false;
      }
      if (search) {
        return (
          a.username.toLowerCase().includes(search) ||
          a.displayName.toLowerCase().includes(search) ||
          a.discordUsername.toLowerCase().includes(search)
        );
      }
      return true;
    });

  res.json({ accounts });
});

ownerRouter.post('/accounts', (req, res) => {
  const rawUsername = sanitizeText(req.body?.username, 32);
  const displayName = sanitizeText(req.body?.displayName, 40) || rawUsername;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const avatarUrl = sanitizeText(req.body?.avatarUrl, 650_000);
  const bio = sanitizeText(req.body?.bio, 800);
  const roleIds: number[] = Array.isArray(req.body?.roleIds)
    ? req.body.roleIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
    : [];

  if (!isValidUsername(rawUsername)) {
    res.status(400).json({ error: 'Username must be 3–24 valid characters.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  if (discordUsername && !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Invalid Discord username.' });
    return;
  }
  if (!isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Invalid profile picture URL.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(username) = ?')
    .get(normalizeUsername(rawUsername)) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'That username is already registered.' });
    return;
  }

  let newUserId = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    const info = db
      .prepare(`
        INSERT INTO users (username, display_name, password_hash, discord_username, avatar_url, bio, status)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
      `)
      .run(rawUsername, displayName, hashPassword(password), discordUsername, avatarUrl, bio);
    newUserId = Number(info.lastInsertRowid);

    const assignedRoleIds = [...roleIds];
    if (assignedRoleIds.length === 0) {
      const memberRole = db.prepare("SELECT id FROM roles WHERE slug = 'member'").get() as
        | { id: number }
        | undefined;
      if (memberRole) assignedRoleIds.push(memberRole.id);
    }

    const checkRole = db.prepare('SELECT id FROM roles WHERE id = ?');
    const insertRole = db.prepare(
      'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)'
    );
    for (const rid of assignedRoleIds) {
      if (checkRole.get(rid)) {
        insertRole.run(newUserId, rid, req.authUser!.id);
      }
    }

    logAudit(
      { id: req.authUser!.id, username: req.authUser!.username },
      'ACCOUNT_CREATED',
      'user',
      newUserId,
      `Created account @${rawUsername} (${displayName}).`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ account: buildAuthUser(newUserId) });
});

ownerRouter.patch('/accounts/:id', (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid account ID.' });
    return;
  }
  const target = db
    .prepare('SELECT id, username, display_name, discord_username, avatar_url, bio, status, is_primary_owner FROM users WHERE id = ?')
    .get(targetId) as
    | {
        id: number;
        username: string;
        display_name: string;
        discord_username: string;
        avatar_url: string;
        bio: string;
        status: 'ACTIVE' | 'SUSPENDED';
        is_primary_owner: number;
      }
    | undefined;

  if (!target) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const displayName =
    req.body?.displayName !== undefined
      ? sanitizeText(req.body.displayName, 40) || target.display_name
      : target.display_name;
  const discordUsername =
    req.body?.discordUsername !== undefined
      ? sanitizeText(req.body.discordUsername, 40)
      : target.discord_username;
  const bio =
    req.body?.bio !== undefined ? sanitizeText(req.body.bio, 800) : target.bio;
  const avatarUrl =
    req.body?.avatarUrl !== undefined
      ? sanitizeText(req.body.avatarUrl, 650_000)
      : target.avatar_url;
  const status =
    req.body?.status === 'SUSPENDED' || req.body?.status === 'ACTIVE'
      ? req.body.status
      : target.status;

  if (discordUsername && !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Invalid Discord username.' });
    return;
  }
  if (!isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Invalid profile picture URL.' });
    return;
  }
  if (target.is_primary_owner === 1 && status === 'SUSPENDED') {
    res.status(403).json({ error: 'The Primary Owner account cannot be suspended.' });
    return;
  }

  db.prepare(`
    UPDATE users
    SET display_name = ?, discord_username = ?, bio = ?, avatar_url = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(displayName, discordUsername, bio, avatarUrl, status, targetId);

  if (status === 'SUSPENDED') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    disconnectUserSockets(targetId, 'Your account was suspended by an Owner.');
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    status !== target.status ? `ACCOUNT_${status}` : 'ACCOUNT_UPDATED',
    'user',
    targetId,
    `Updated account @${target.username} (status: ${status}).`
  );

  res.json({ account: buildAuthUser(targetId) });
});

ownerRouter.delete('/accounts/:id', (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid account ID.' });
    return;
  }
  const target = db
    .prepare('SELECT id, username, is_primary_owner FROM users WHERE id = ?')
    .get(targetId) as { id: number; username: string; is_primary_owner: number } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  if (target.is_primary_owner === 1) {
    res.status(403).json({ error: 'The Primary Owner account cannot be deleted.' });
    return;
  }
  if (target.id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot delete the account you are currently signed in with.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  disconnectUserSockets(targetId, 'Your account was removed by an Owner.');
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ACCOUNT_DELETED',
    'user',
    targetId,
    `Permanently deleted account @${target.username}.`
  );

  res.json({ ok: true });
});

ownerRouter.post('/accounts/:id/reset-token', (req, res) => {
  const targetId = Number(req.params.id);
  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId) as
    | { id: number; username: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const rawCode = generateOpaqueToken(12).toUpperCase();
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

  // Revoke prior unused codes for this user
  db.prepare("UPDATE password_resets SET status = 'REVOKED' WHERE user_id = ? AND status IN ('REQUESTED', 'ISSUED')").run(
    targetId
  );
  db.prepare(`
    INSERT INTO password_resets (user_id, token_hash, status, issued_by, expires_at)
    VALUES (?, ?, 'ISSUED', ?, ?)
  `).run(targetId, hashToken(rawCode), req.authUser!.id, expiresAt);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'PASSWORD_RESET_ISSUED',
    'user',
    targetId,
    `Generated one-time password reset code for @${target.username}.`
  );

  res.json({
    resetCode: rawCode,
    expiresAt,
    username: target.username,
  });
});

// 4. Role Management & Separate Permissions Matrix
ownerRouter.get('/roles', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT r.id, r.slug, r.name, r.color, r.description, r.priority, r.is_system, r.is_privileged,
             (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) as member_count
      FROM roles r
      ORDER BY r.priority DESC, r.name ASC
    `)
    .all() as {
    id: number;
    slug: string;
    name: string;
    color: string;
    description: string;
    priority: number;
    is_system: number;
    is_privileged: number;
    member_count: number;
  }[];

  const getPerms = db.prepare('SELECT permission_key FROM role_permissions WHERE role_id = ?');

  res.json({
    roles: rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      color: r.color,
      description: r.description,
      priority: r.priority,
      isSystem: r.is_system === 1,
      isPrivileged: r.is_privileged === 1,
      memberCount: r.member_count,
      permissions: (getPerms.all(r.id) as { permission_key: string }[]).map((p) => p.permission_key),
    })),
    allPermissions: ALL_PERMISSIONS,
  });
});

ownerRouter.post('/roles', (req, res) => {
  const name = sanitizeText(req.body?.name, 32);
  const color = sanitizeText(req.body?.color, 10) || '#A855F7';
  const description = sanitizeText(req.body?.description, 240);
  const priority = Math.max(1, Math.min(99, Number(req.body?.priority) || 25));
  const isPrivileged = Boolean(req.body?.isPrivileged);
  const permissions: string[] = Array.isArray(req.body?.permissions) ? req.body.permissions : [];

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Role name must be at least 2 characters.' });
    return;
  }
  if (!isSafeColor(color)) {
    res.status(400).json({ error: 'Role color must be a valid hex color (e.g. #A855F7).' });
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `role-${Date.now()}`;

  const existing = db
    .prepare('SELECT id FROM roles WHERE lower(name) = ? OR lower(slug) = ?')
    .get(name.toLowerCase(), slug) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'A role with that name already exists.' });
    return;
  }

  const validPermSet = new Set(ALL_PERMISSIONS.map((p) => p.key));
  const info = db
    .prepare(`
      INSERT INTO roles (slug, name, color, description, priority, is_system, is_privileged)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `)
    .run(slug, name, color, description, priority, isPrivileged ? 1 : 0);
  const roleId = Number(info.lastInsertRowid);

  const insertPerm = db.prepare(
    'INSERT OR IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)'
  );
  for (const p of permissions) {
    if (validPermSet.has(p)) {
      insertPerm.run(roleId, p);
    }
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ROLE_CREATED',
    'role',
    roleId,
    `Created custom role "${name}" (${color}).`
  );

  res.status(201).json({ id: roleId, name, slug, color });
});

ownerRouter.patch('/roles/:id', (req, res) => {
  const roleId = Number(req.params.id);
  const role = db
    .prepare('SELECT id, slug, name, color, description, priority, is_system, is_privileged FROM roles WHERE id = ?')
    .get(roleId) as
    | {
        id: number;
        slug: string;
        name: string;
        color: string;
        description: string;
        priority: number;
        is_system: number;
        is_privileged: number;
      }
    | undefined;

  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }

  const name =
    role.slug === 'owner'
      ? role.name
      : sanitizeText(req.body?.name, 32) || role.name;
  const color = req.body?.color !== undefined ? sanitizeText(req.body.color, 10) : role.color;
  const description =
    req.body?.description !== undefined
      ? sanitizeText(req.body.description, 240)
      : role.description;
  const priority =
    role.slug === 'owner'
      ? 100
      : req.body?.priority !== undefined
        ? Math.max(1, Math.min(99, Number(req.body.priority) || role.priority))
        : role.priority;
  const isPrivileged =
    role.slug === 'owner'
      ? 1
      : req.body?.isPrivileged !== undefined
        ? req.body.isPrivileged
          ? 1
          : 0
        : role.is_privileged;

  if (!isSafeColor(color)) {
    res.status(400).json({ error: 'Invalid hex color format.' });
    return;
  }

  db.prepare(`
    UPDATE roles
    SET name = ?, color = ?, description = ?, priority = ?, is_privileged = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(name, color, description, priority, isPrivileged, roleId);

  if (Array.isArray(req.body?.permissions) && role.slug !== 'owner') {
    const validPermSet = new Set(ALL_PERMISSIONS.map((p) => p.key));
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
    const insertPerm = db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)'
    );
    for (const p of req.body.permissions) {
      if (typeof p === 'string' && validPermSet.has(p)) {
        insertPerm.run(roleId, p);
      }
    }
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ROLE_UPDATED',
    'role',
    roleId,
    `Updated role "${name}" (${color}).`
  );

  res.json({ ok: true });
});

ownerRouter.delete('/roles/:id', (req, res) => {
  const roleId = Number(req.params.id);
  const role = db
    .prepare('SELECT id, name, is_system FROM roles WHERE id = ?')
    .get(roleId) as { id: number; name: string; is_system: number } | undefined;

  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (role.is_system === 1) {
    res.status(403).json({ error: 'Built-in system roles cannot be deleted.' });
    return;
  }

  db.prepare('DELETE FROM roles WHERE id = ?').run(roleId);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ROLE_DELETED',
    'role',
    roleId,
    `Deleted custom role "${role.name}".`
  );

  res.json({ ok: true });
});

ownerRouter.put('/users/:id/roles', (req, res) => {
  const targetId = Number(req.params.id);
  const roleIdsRaw = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];
  const roleIds: number[] = roleIdsRaw
    .map((x: unknown) => Number(x))
    .filter((n: number) => Number.isInteger(n) && n > 0);

  const target = db
    .prepare('SELECT id, username, is_primary_owner FROM users WHERE id = ?')
    .get(targetId) as { id: number; username: string; is_primary_owner: number } | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const ownerRole = db.prepare("SELECT id FROM roles WHERE slug = 'owner'").get() as { id: number };
  if (target.is_primary_owner === 1 && !roleIds.includes(ownerRole.id)) {
    res.status(403).json({ error: 'The Owner role cannot be removed from the Primary Owner.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(targetId);
    const insertRole = db.prepare(
      'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)'
    );
    const roleCheck = db.prepare('SELECT id, name FROM roles WHERE id = ?');
    const names: string[] = [];
    for (const rid of roleIds) {
      const r = roleCheck.get(rid) as { id: number; name: string } | undefined;
      if (r) {
        insertRole.run(targetId, r.id, req.authUser!.id);
        names.push(r.name);
      }
    }
    logAudit(
      { id: req.authUser!.id, username: req.authUser!.username },
      'USER_ROLES_UPDATED',
      'user',
      targetId,
      `Set roles for @${target.username}: ${names.join(', ') || 'None'}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, user: buildAuthUser(targetId) });
});

ownerRouter.put('/users/:id/permissions', (req, res) => {
  const targetId = Number(req.params.id);
  const overrides = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
  const validPermSet = new Set(ALL_PERMISSIONS.map((p) => p.key));

  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId) as
    | { id: number; username: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM user_permissions WHERE user_id = ?').run(targetId);
    const insert = db.prepare(
      'INSERT INTO user_permissions (user_id, permission_key, granted) VALUES (?, ?, ?)'
    );
    for (const item of overrides) {
      if (item && typeof item.key === 'string' && validPermSet.has(item.key)) {
        insert.run(targetId, item.key, item.granted ? 1 : 0);
      }
    }
    logAudit(
      { id: req.authUser!.id, username: req.authUser!.username },
      'USER_PERMISSIONS_UPDATED',
      'user',
      targetId,
      `Updated individual moderation permission overrides for @${target.username}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, user: buildAuthUser(targetId) });
});

// 5. Owner Management
ownerRouter.get('/owners', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT u.id, u.username, u.display_name, u.discord_username, u.avatar_url, u.status,
             u.is_primary_owner, u.created_at, u.last_login_at, ur.assigned_at
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      JOIN users u ON u.id = ur.user_id
      WHERE r.slug = 'owner'
      ORDER BY u.is_primary_owner DESC, ur.assigned_at ASC
    `)
    .all();

  res.json({ owners: rows });
});

ownerRouter.post('/owners/:id/promote', (req, res) => {
  const targetId = Number(req.params.id);
  const target = db.prepare('SELECT id, username, status FROM users WHERE id = ?').get(targetId) as
    | { id: number; username: string; status: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  if (target.status !== 'ACTIVE') {
    res.status(400).json({ error: 'Only active accounts can be promoted to Owner.' });
    return;
  }
  const ownerRole = db.prepare("SELECT id FROM roles WHERE slug = 'owner'").get() as { id: number };
  db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(
    targetId,
    ownerRole.id,
    req.authUser!.id
  );
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'OWNER_PROMOTED',
    'user',
    targetId,
    `Manually assigned Owner role to @${target.username}.`
  );
  res.json({ ok: true, message: `@${target.username} has been promoted to Owner.` });
});

ownerRouter.post('/owners/:id/revoke', (req, res) => {
  const targetId = Number(req.params.id);
  const securityCode = typeof req.body?.securityCode === 'string' ? req.body.securityCode : '';

  if (!verifyOwnerSecurityCode(securityCode)) {
    res.status(403).json({
      error: 'Re-enter the Owner security code to confirm revoking Owner access.',
    });
    return;
  }

  const target = db
    .prepare('SELECT id, username, is_primary_owner FROM users WHERE id = ?')
    .get(targetId) as { id: number; username: string; is_primary_owner: number } | undefined;
  if (!target) {
    res.status(404).json({ error: 'Owner account not found.' });
    return;
  }
  if (target.is_primary_owner === 1) {
    res.status(403).json({ error: 'The Primary Owner cannot be revoked.' });
    return;
  }
  if (target.id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot revoke your own Owner access.' });
    return;
  }

  const ownerRole = db.prepare("SELECT id FROM roles WHERE slug = 'owner'").get() as { id: number };
  db.prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?').run(
    targetId,
    ownerRole.id
  );
  db.prepare('UPDATE sessions SET owner_verified_at = NULL WHERE user_id = ?').run(targetId);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'OWNER_REVOKED',
    'user',
    targetId,
    `Revoked Owner role from @${target.username} via protected procedure.`
  );

  res.json({ ok: true, message: `Owner access revoked from @${target.username}.` });
});

// 6. Discord Directory
ownerRouter.get('/discord', (req, res) => {
  const search = sanitizeText(req.query.q, 60).toLowerCase();

  const members = db
    .prepare(`
      SELECT id, username, display_name, discord_username, avatar_url, status, created_at
      FROM users
      ORDER BY created_at DESC
    `)
    .all() as {
    id: number;
    username: string;
    display_name: string;
    discord_username: string;
    avatar_url: string;
    status: string;
    created_at: string;
  }[];

  const applicants = db
    .prepare(`
      SELECT id, reference_code, username, discord_username, avatar_url, status, created_at
      FROM applications
      ORDER BY created_at DESC
    `)
    .all() as {
    id: number;
    reference_code: string;
    username: string;
    discord_username: string;
    avatar_url: string;
    status: string;
    created_at: string;
  }[];

  res.json({
    members: members
      .map((m) => ({
        ...m,
        roles: getUserRolesAndPermissions(m.id).roles,
      }))
      .filter(
        (m) =>
          !search ||
          m.discord_username.toLowerCase().includes(search) ||
          m.username.toLowerCase().includes(search) ||
          m.display_name.toLowerCase().includes(search)
      ),
    applications: applicants.filter(
      (a) =>
        !search ||
        a.discord_username.toLowerCase().includes(search) ||
        a.username.toLowerCase().includes(search) ||
        a.reference_code.toLowerCase().includes(search)
    ),
  });
});

// 7. Statistics
ownerRouter.get('/statistics', (_req, res) => {
  const appStats = db
    .prepare(`
      SELECT status, COUNT(*) as count
      FROM applications
      GROUP BY status
    `)
    .all() as { status: string; count: number }[];

  const roleStats = db
    .prepare(`
      SELECT r.name, r.color, COUNT(ur.user_id) as count
      FROM roles r
      LEFT JOIN user_roles ur ON ur.role_id = r.id
      GROUP BY r.id
      ORDER BY r.priority DESC
    `)
    .all() as { name: string; color: string; count: number }[];

  const regByDay = db
    .prepare(`
      SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
      FROM users
      WHERE created_at >= datetime('now', '-14 days')
      GROUP BY day
      ORDER BY day ASC
    `)
    .all() as { day: string; count: number }[];

  const appsByDay = db
    .prepare(`
      SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
      FROM applications
      WHERE created_at >= datetime('now', '-14 days')
      GROUP BY day
      ORDER BY day ASC
    `)
    .all() as { day: string; count: number }[];

  const activityByDay = db
    .prepare(`
      SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
      FROM audit_logs
      WHERE created_at >= datetime('now', '-14 days')
      GROUP BY day
      ORDER BY day ASC
    `)
    .all() as { day: string; count: number }[];

  const activeCount = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'ACTIVE'").get() as { c: number }
  ).c;
  const suspendedCount = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'SUSPENDED'").get() as { c: number }
  ).c;
  const totalLogins = (
    db.prepare('SELECT COUNT(*) as c FROM login_logs WHERE success = 1').get() as { c: number }
  ).c;
  const failedLogins = (
    db.prepare('SELECT COUNT(*) as c FROM login_logs WHERE success = 0').get() as { c: number }
  ).c;

  res.json({
    applicationsByStatus: {
      PENDING: appStats.find((s) => s.status === 'PENDING')?.count || 0,
      APPROVED: appStats.find((s) => s.status === 'APPROVED')?.count || 0,
      REJECTED: appStats.find((s) => s.status === 'REJECTED')?.count || 0,
    },
    membersByStatus: {
      ACTIVE: activeCount,
      SUSPENDED: suspendedCount,
    },
    roleDistribution: roleStats,
    registrationsTimeline: regByDay,
    applicationsTimeline: appsByDay,
    activityTimeline: activityByDay,
    logins: {
      successful: totalLogins,
      failed: failedLogins,
    },
  });
});

// 8. Security Center
ownerRouter.get('/security', (req, res) => {
  const sessions = db
    .prepare(`
      SELECT s.id, s.user_id, s.ip_address, s.user_agent, s.owner_verified_at, s.created_at, s.last_seen_at, s.expires_at,
             u.username, u.display_name
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      ORDER BY s.last_seen_at DESC
    `)
    .all() as {
    id: number;
    user_id: number;
    ip_address: string;
    user_agent: string;
    owner_verified_at: string | null;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
    username: string;
    display_name: string;
  }[];

  const loginLogs = db
    .prepare(`
      SELECT id, username_attempt, success, reason, ip_address, user_agent, created_at
      FROM login_logs
      ORDER BY id DESC
      LIMIT 60
    `)
    .all() as {
    id: number;
    username_attempt: string;
    success: number;
    reason: string;
    ip_address: string;
    user_agent: string;
    created_at: string;
  }[];

  const resetRequests = db
    .prepare(`
      SELECT pr.id, pr.user_id, pr.requested_discord, pr.request_note, pr.status, pr.expires_at, pr.created_at, pr.used_at,
             u.username, u.display_name, u.discord_username
      FROM password_resets pr
      JOIN users u ON u.id = pr.user_id
      ORDER BY pr.id DESC
      LIMIT 40
    `)
    .all();

  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      userId: s.user_id,
      username: s.username,
      displayName: s.display_name,
      ipAddress: maskIp(s.ip_address),
      userAgent: s.user_agent,
      ownerVerified: Boolean(s.owner_verified_at),
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      expiresAt: s.expires_at,
      isCurrent: s.id === req.authSession!.id,
    })),
    loginLogs: loginLogs.map((l) => ({
      ...l,
      success: l.success === 1,
      ip_address: maskIp(l.ip_address),
    })),
    resetRequests,
  });
});

ownerRouter.delete('/security/sessions/:id', (req, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'SESSION_REVOKED',
    'session',
    sessionId,
    `Revoked active session #${sessionId}.`
  );
  res.json({ ok: true });
});

ownerRouter.post('/security/sessions/revoke-others', (req, res) => {
  const result = db
    .prepare('DELETE FROM sessions WHERE id != ?')
    .run(req.authSession!.id);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ALL_OTHER_SESSIONS_REVOKED',
    'session',
    'all',
    `Revoked ${result.changes} other active session(s).`
  );
  res.json({ ok: true, revoked: result.changes });
});

// 9. Audit Logs
ownerRouter.get('/audit-logs', (req, res) => {
  const search = sanitizeText(req.query.q, 60).toLowerCase();
  const rows = db
    .prepare(`
      SELECT id, actor_id, actor_username, action, target_type, target_id, details, created_at
      FROM audit_logs
      ORDER BY id DESC
      LIMIT 200
    `)
    .all() as {
    id: number;
    actor_id: number | null;
    actor_username: string;
    action: string;
    target_type: string;
    target_id: string;
    details: string;
    created_at: string;
  }[];

  const logs = search
    ? rows.filter(
        (l) =>
          l.actor_username.toLowerCase().includes(search) ||
          l.action.toLowerCase().includes(search) ||
          l.details.toLowerCase().includes(search)
      )
    : rows;

  res.json({ logs });
});

// 10. Website Editor: Pages & Announcements
ownerRouter.get('/pages', (_req, res) => {
  const pages = db
    .prepare('SELECT slug, title, subtitle, body, image_url, updated_at FROM site_pages ORDER BY slug')
    .all();
  res.json({ pages });
});

ownerRouter.patch('/pages/:slug', (req, res) => {
  const slug = sanitizeText(req.params.slug, 32).toLowerCase();
  const existing = db.prepare('SELECT slug FROM site_pages WHERE slug = ?').get(slug) as
    | { slug: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Page not found.' });
    return;
  }

  const title = sanitizeText(req.body?.title, 160);
  const subtitle = sanitizeText(req.body?.subtitle, 320);
  const body = sanitizeText(req.body?.body, 4000);
  const imageUrl = sanitizeText(req.body?.imageUrl, 650_000);

  if (!title) {
    res.status(400).json({ error: 'Page title is required.' });
    return;
  }
  if (!isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  db.prepare(`
    UPDATE site_pages
    SET title = ?, subtitle = ?, body = ?, image_url = ?, updated_at = datetime('now')
    WHERE slug = ?
  `).run(title, subtitle, body, imageUrl, slug);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'PAGE_UPDATED',
    'page',
    slug,
    `Updated website content for "${slug}".`
  );

  res.json({ ok: true });
});

ownerRouter.post('/announcements', (req, res) => {
  const title = sanitizeText(req.body?.title, 160);
  const category = sanitizeText(req.body?.category, 32) || 'Community';
  const body = sanitizeText(req.body?.body, 4000);
  const imageUrl = sanitizeText(req.body?.imageUrl, 650_000);
  const isPinned = Boolean(req.body?.isPinned);

  if (!title || !body) {
    res.status(400).json({ error: 'Announcement title and content are required.' });
    return;
  }
  if (!isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  const info = db
    .prepare(`
      INSERT INTO announcements (title, category, body, image_url, is_pinned, author_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(title, category, body, imageUrl, isPinned ? 1 : 0, req.authUser!.id);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ANNOUNCEMENT_CREATED',
    'announcement',
    Number(info.lastInsertRowid),
    `Published announcement "${title}".`
  );

  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

ownerRouter.patch('/announcements/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, title, category, body, image_url, is_pinned FROM announcements WHERE id = ?').get(id) as
    | { id: number; title: string; category: string; body: string; image_url: string; is_pinned: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }

  const title = req.body?.title !== undefined ? sanitizeText(req.body.title, 160) : existing.title;
  const category =
    req.body?.category !== undefined ? sanitizeText(req.body.category, 32) : existing.category;
  const body = req.body?.body !== undefined ? sanitizeText(req.body.body, 4000) : existing.body;
  const imageUrl =
    req.body?.imageUrl !== undefined ? sanitizeText(req.body.imageUrl, 650_000) : existing.image_url;
  const isPinned =
    req.body?.isPinned !== undefined ? (req.body.isPinned ? 1 : 0) : existing.is_pinned;

  if (!isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  db.prepare(`
    UPDATE announcements
    SET title = ?, category = ?, body = ?, image_url = ?, is_pinned = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(title, category, body, imageUrl, isPinned, id);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ANNOUNCEMENT_UPDATED',
    'announcement',
    id,
    `Updated announcement "${title}".`
  );

  res.json({ ok: true });
});

ownerRouter.delete('/announcements/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, title FROM announcements WHERE id = ?').get(id) as
    | { id: number; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ANNOUNCEMENT_DELETED',
    'announcement',
    id,
    `Deleted announcement "${existing.title}".`
  );
  res.json({ ok: true });
});

// 10b. Events Management (managed by Malt / Owners)
ownerRouter.get('/events', (_req, res) => {
  const events = db
    .prepare(`
      SELECT e.id, e.title, e.event_date, e.location, e.description, e.image_url, e.is_featured, e.created_at, e.updated_at,
             COALESCE(u.display_name, 'Leadership') as author_name
      FROM events e
      LEFT JOIN users u ON u.id = e.created_by
      ORDER BY e.is_featured DESC, e.created_at DESC
    `)
    .all();
  res.json({ events });
});

ownerRouter.post('/events', (req, res) => {
  const title = sanitizeText(req.body?.title, 160);
  const eventDate = sanitizeText(req.body?.eventDate, 80);
  const location = sanitizeText(req.body?.location, 120);
  const description = sanitizeText(req.body?.description, 2000);
  const imageUrl = sanitizeText(req.body?.imageUrl, 650_000);
  const isFeatured = Boolean(req.body?.isFeatured);

  if (!title) {
    res.status(400).json({ error: 'Event title is required.' });
    return;
  }
  if (!isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid event image URL.' });
    return;
  }

  const info = db
    .prepare(`
      INSERT INTO events (title, event_date, location, description, image_url, is_featured, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(title, eventDate, location, description, imageUrl, isFeatured ? 1 : 0, req.authUser!.id);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'EVENT_CREATED',
    'event',
    Number(info.lastInsertRowid),
    `Created event "${title}".`
  );

  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

ownerRouter.patch('/events/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, title, event_date, location, description, image_url, is_featured FROM events WHERE id = ?')
    .get(id) as
    | {
        id: number;
        title: string;
        event_date: string;
        location: string;
        description: string;
        image_url: string;
        is_featured: number;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const title = req.body?.title !== undefined ? sanitizeText(req.body.title, 160) : existing.title;
  const eventDate =
    req.body?.eventDate !== undefined ? sanitizeText(req.body.eventDate, 80) : existing.event_date;
  const location =
    req.body?.location !== undefined ? sanitizeText(req.body.location, 120) : existing.location;
  const description =
    req.body?.description !== undefined
      ? sanitizeText(req.body.description, 2000)
      : existing.description;
  const imageUrl =
    req.body?.imageUrl !== undefined ? sanitizeText(req.body.imageUrl, 650_000) : existing.image_url;
  const isFeatured =
    req.body?.isFeatured !== undefined ? (req.body.isFeatured ? 1 : 0) : existing.is_featured;

  if (!title) {
    res.status(400).json({ error: 'Event title is required.' });
    return;
  }
  if (!isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid event image URL.' });
    return;
  }

  db.prepare(`
    UPDATE events
    SET title = ?, event_date = ?, location = ?, description = ?, image_url = ?, is_featured = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(title, eventDate, location, description, imageUrl, isFeatured, id);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'EVENT_UPDATED',
    'event',
    id,
    `Updated event "${title}".`
  );

  res.json({ ok: true });
});

ownerRouter.delete('/events/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, title FROM events WHERE id = ?').get(id) as
    | { id: number; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }
  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'EVENT_DELETED',
    'event',
    id,
    `Deleted event "${existing.title}".`
  );
  res.json({ ok: true });
});

// 11. Website Settings
ownerRouter.get('/settings', (_req, res) => {
  res.json({ settings: getAllSettings() });
});

ownerRouter.patch('/settings', (req, res) => {
  const allowedKeys = new Set([
    'site_name',
    'site_tagline',
    'logo_label',
    'theme_preset',
    'accent_primary',
    'accent_secondary',
    'registration_open',
    'require_discord_visibility_in_directory',
    'maintenance_banner',
    'site_paused',
    'session_ttl_hours',
    'owner_unlock_ttl_minutes',
    'server_address',
    'minecraft_version',
    'support_email',
    'support_discord',
    'support_hours',
    'support_note',
    'hero_image',
    'community_image',
    'event_image',
  ]);

  const incoming = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : {};
  const upsert = db.prepare(`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  const updatedKeys: string[] = [];
  for (const [k, v] of Object.entries(incoming)) {
    if (!allowedKeys.has(k) || typeof v !== 'string') continue;
    if ((k === 'accent_primary' || k === 'accent_secondary') && !isSafeColor(v)) {
      res.status(400).json({ error: `Invalid color value for ${k}.` });
      return;
    }
    if ((k === 'hero_image' || k === 'community_image' || k === 'event_image') && !isSafeImageUrl(v)) {
      res.status(400).json({ error: `Invalid image URL for ${k}.` });
      return;
    }
    upsert.run(k, v.trim().slice(0, 650_000));
    updatedKeys.push(k);
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'SETTINGS_UPDATED',
    'settings',
    'site',
    `Updated website settings: ${updatedKeys.join(', ') || 'none'}.`
  );

  res.json({ ok: true, settings: getAllSettings() });
});

// 12. Database Backups
ownerRouter.get('/backups', (_req, res) => {
  res.json({ backups: listDatabaseBackups() });
});

ownerRouter.post('/backups', (req, res) => {
  const backup = createDatabaseBackup(req.authUser!.username);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'BACKUP_CREATED',
    'backup',
    backup.filename,
    `Created database backup (${backup.sizeBytes} bytes).`
  );
  res.status(201).json({ backup });
});

ownerRouter.get('/backups/:filename/download', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  if (!filename.endsWith('.json') || !filename.startsWith('malts_army_backup_')) {
    res.status(400).json({ error: 'Invalid backup filename.' });
    return;
  }
  const fullPath = path.resolve(BACKUPS_DIR, filename);
  if (!fullPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Backup file not found.' });
    return;
  }
  res.download(fullPath, filename);
});

ownerRouter.delete('/backups/:filename', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  if (!filename.endsWith('.json') || !filename.startsWith('malts_army_backup_')) {
    res.status(400).json({ error: 'Invalid backup filename.' });
    return;
  }
  const fullPath = path.resolve(BACKUPS_DIR, filename);
  if (!fullPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Backup file not found.' });
    return;
  }
  fs.unlinkSync(fullPath);
  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'BACKUP_DELETED',
    'backup',
    filename,
    `Deleted database backup ${filename}.`
  );
  res.json({ ok: true });
});

// 13. Mod / Role Claim Requests (reviewed & approved by Malt / Alan)
ownerRouter.get('/role-requests', (req, res) => {
  const statusFilter = sanitizeText(req.query.status, 20).toUpperCase();
  const where = ['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter) ? 'WHERE rr.status = ?' : '';
  const stmt = db.prepare(`
    SELECT rr.id, rr.user_id, rr.discord_username, rr.requested_role_ids, rr.reason, rr.status,
           rr.review_note, rr.reviewed_by, rr.reviewed_at, rr.created_at,
           u.username, u.display_name, u.avatar_url,
           COALESCE(rev.display_name, '') as reviewer_name
    FROM role_requests rr
    JOIN users u ON u.id = rr.user_id
    LEFT JOIN users rev ON rev.id = rr.reviewed_by
    ${where}
    ORDER BY CASE rr.status WHEN 'PENDING' THEN 0 ELSE 1 END, rr.id DESC
  `);
  const rows = (where ? stmt.all(statusFilter) : stmt.all()) as {
    id: number;
    user_id: number;
    discord_username: string;
    requested_role_ids: string;
    reason: string;
    status: string;
    review_note: string;
    reviewed_by: number | null;
    reviewed_at: string | null;
    created_at: string;
    username: string;
    display_name: string;
    avatar_url: string;
    reviewer_name: string;
  }[];

  const allRoles = db.prepare('SELECT id, name, slug, color FROM roles').all() as {
    id: number;
    name: string;
    slug: string;
    color: string;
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
        userId: r.user_id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        discordUsername: r.discord_username,
        requestedRoleIds: ids,
        requestedRoles: ids.map((id) => roleMap.get(id)).filter(Boolean),
        reason: r.reason,
        status: r.status,
        reviewNote: r.review_note,
        reviewerName: r.reviewer_name,
        reviewedAt: r.reviewed_at,
        createdAt: r.created_at,
      };
    }),
  });
});

ownerRouter.post('/role-requests/:id/approve', (req, res) => {
  const id = Number(req.params.id);
  const reviewNote = sanitizeText(req.body?.reviewNote, 500);
  const overrideRoleIds = Array.isArray(req.body?.roleIds)
    ? req.body.roleIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
    : null;

  const row = db
    .prepare('SELECT id, user_id, requested_role_ids, status FROM role_requests WHERE id = ?')
    .get(id) as
    | { id: number; user_id: number; requested_role_ids: string; status: string }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Role request not found.' });
    return;
  }
  if (row.status !== 'PENDING') {
    res.status(409).json({ error: 'This role request has already been reviewed.' });
    return;
  }

  let requestedIds: number[] = [];
  try {
    requestedIds = JSON.parse(row.requested_role_ids);
  } catch {
    requestedIds = [];
  }
  const grantIds = overrideRoleIds && overrideRoleIds.length > 0 ? overrideRoleIds : requestedIds;
  if (grantIds.length === 0) {
    res.status(400).json({ error: 'Select at least one role to grant.' });
    return;
  }

  const placeholders = grantIds.map(() => '?').join(',');
  const validRoles = db
    .prepare(`SELECT id, slug, name FROM roles WHERE id IN (${placeholders})`)
    .all(...grantIds) as { id: number; slug: string; name: string }[];

  if (validRoles.some((r) => r.slug.toLowerCase() === 'owner') && !req.authUser!.isOwner) {
    res.status(403).json({ error: 'Only Owners can assign the Owner role.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const r of validRoles) {
      db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(
        row.user_id,
        r.id,
        req.authUser!.id
      );
    }
    db.prepare(`
      UPDATE role_requests
      SET status = 'APPROVED', review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
      WHERE id = ?
    `).run(reviewNote, req.authUser!.id, id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ROLE_REQUEST_APPROVED',
    'role_request',
    id,
    `Approved role request #${id} and granted: ${validRoles.map((r) => r.name).join(', ')}.`
  );

  res.json({ ok: true, grantedRoles: validRoles.map((r) => r.name) });
});

ownerRouter.post('/role-requests/:id/reject', (req, res) => {
  const id = Number(req.params.id);
  const reviewNote = sanitizeText(req.body?.reviewNote, 500);
  const row = db.prepare('SELECT id, status FROM role_requests WHERE id = ?').get(id) as
    | { id: number; status: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Role request not found.' });
    return;
  }
  if (row.status !== 'PENDING') {
    res.status(409).json({ error: 'This role request has already been reviewed.' });
    return;
  }

  db.prepare(`
    UPDATE role_requests
    SET status = 'REJECTED', review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
    WHERE id = ?
  `).run(reviewNote, req.authUser!.id, id);

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'ROLE_REQUEST_REJECTED',
    'role_request',
    id,
    `Rejected role request #${id}.`
  );

  res.json({ ok: true });
});

// 14. Moderation Actions Log
ownerRouter.get('/moderation-actions', (_req, res) => {
  const actions = db
    .prepare(`
      SELECT id, actor_username, target_user_id, target_username, action, duration_minutes, reason, created_at
      FROM moderation_actions
      ORDER BY id DESC
      LIMIT 150
    `)
    .all();
  res.json({ actions });
});

// 15. Channel Management (Malt & Alan can add, edit, toggle, reorder, and delete channels)
ownerRouter.get('/channels', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT id, slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order, created_at
      FROM channels
      ORDER BY type ASC, sort_order ASC, id ASC
    `)
    .all() as {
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
    created_at: string;
  }[];

  res.json({
    channels: rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      type: c.type,
      description: c.description,
      modOnly: c.mod_only === 1,
      ownerOnlyOpen: c.owner_only_open === 1,
      isOpen: c.is_open === 1,
      isSystem: c.is_system === 1,
      sortOrder: c.sort_order,
      createdAt: c.created_at,
    })),
  });
});

ownerRouter.post('/channels', (req, res) => {
  const rawName = sanitizeText(req.body?.name, 40);
  const type = req.body?.type === 'voice' ? 'voice' : 'text';
  const description = sanitizeText(req.body?.description, 200);
  const modOnly = Boolean(req.body?.modOnly);
  const ownerOnlyOpen = type === 'voice' && Boolean(req.body?.ownerOnlyOpen);
  const sortOrder = Math.max(0, Math.min(999, Number(req.body?.sortOrder) || 50));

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
    res.status(400).json({ error: 'Channel name must contain letters or numbers.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM channels WHERE type = ? AND lower(slug) = lower(?)')
    .get(type, slug);
  if (existing) {
    res.status(409).json({ error: `A ${type} channel named "${rawName}" already exists.` });
    return;
  }

  const isOpen = ownerOnlyOpen ? 0 : 1;
  const info = db
    .prepare(`
      INSERT INTO channels (slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `)
    .run(slug, rawName, type, description, modOnly ? 1 : 0, ownerOnlyOpen ? 1 : 0, isOpen, sortOrder, req.authUser!.id);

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
    `Created ${type} channel "${rawName}" (${slug}).`
  );

  broadcastChannels();
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), slug });
});

ownerRouter.patch('/channels/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order FROM channels WHERE id = ?')
    .get(id) as
    | {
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
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Channel not found.' });
    return;
  }

  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 40) || existing.name : existing.name;
  const description =
    req.body?.description !== undefined ? sanitizeText(req.body.description, 200) : existing.description;
  const modOnly =
    existing.is_system === 1 && existing.slug === 'mod-chat'
      ? 1
      : req.body?.modOnly !== undefined
        ? req.body.modOnly
          ? 1
          : 0
        : existing.mod_only;
  const ownerOnlyOpen =
    existing.type === 'voice' && req.body?.ownerOnlyOpen !== undefined
      ? req.body.ownerOnlyOpen
        ? 1
        : 0
      : existing.owner_only_open;
  const isOpen =
    req.body?.isOpen !== undefined ? (req.body.isOpen ? 1 : 0) : existing.is_open;
  const sortOrder =
    req.body?.sortOrder !== undefined
      ? Math.max(0, Math.min(999, Number(req.body.sortOrder) || 0))
      : existing.sort_order;

  db.prepare(`
    UPDATE channels
    SET name = ?, description = ?, mod_only = ?, owner_only_open = ?, is_open = ?, sort_order = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(name, description, modOnly, ownerOnlyOpen, isOpen, sortOrder, id);

  if (existing.type === 'voice') {
    db.prepare(`
      INSERT INTO room_state (room_key, is_open, opened_by, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(room_key) DO UPDATE SET is_open = excluded.is_open, opened_by = excluded.opened_by, updated_at = datetime('now')
    `).run(existing.slug, isOpen, req.authUser!.id);
    if (isOpen === 0 && existing.is_open === 1) {
      ejectUsersFromRoom(existing.slug, req.authUser!.displayName);
    }
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'CHANNEL_UPDATED',
    'channel',
    id,
    `Updated ${existing.type} channel "${name}".`
  );

  broadcastChannels();
  res.json({ ok: true });
});

ownerRouter.delete('/channels/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, slug, name, type, is_system FROM channels WHERE id = ?')
    .get(id) as { id: number; slug: string; name: string; type: 'text' | 'voice'; is_system: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Channel not found.' });
    return;
  }
  if (existing.is_system === 1) {
    res.status(403).json({ error: 'Default system channels cannot be deleted.' });
    return;
  }

  db.prepare('DELETE FROM channels WHERE id = ?').run(id);
  if (existing.type === 'text') {
    db.prepare('DELETE FROM chat_messages WHERE lower(channel) = lower(?)').run(existing.slug);
  } else {
    db.prepare('DELETE FROM room_state WHERE room_key = ?').run(existing.slug);
    ejectUsersFromRoom(existing.slug, `Channel "${existing.name}" was removed`);
  }

  logAudit(
    { id: req.authUser!.id, username: req.authUser!.username },
    'CHANNEL_DELETED',
    'channel',
    id,
    `Deleted ${existing.type} channel "${existing.name}".`
  );

  broadcastChannels();
  res.json({ ok: true });
});
