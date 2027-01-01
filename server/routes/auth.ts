import { Router } from 'express';
import { buildAuthUser as _buildAuthUser, clearSessionCookie, createSession, requireAuth } from '../auth.ts';
import { db, getSetting, logAudit, logLogin } from '../db.ts';
import {
  checkRateLimit,
  getClientIp,
  hashPassword,
  hashToken,
  isSafeImageUrl,
  isValidDiscordUsername,
  isValidUsername,
  maskIp,
  normalizeUsername,
  resetRateLimit,
  sanitizeText,
  verifyPassword,
} from '../security.ts';

export const authRouter = Router();

authRouter.get('/me', (req, res) => {
  if (!req.authUser || !req.authSession) {
    res.json({ authenticated: false, user: null, csrfToken: null, isOwnerUnlocked: false });
    return;
  }
  res.json({
    authenticated: true,
    user: req.authUser,
    csrfToken: req.authSession.csrfToken,
    isOwnerUnlocked: req.authSession.isOwnerUnlocked,
    ownerVerifiedAt: req.authSession.ownerVerifiedAt,
  });
});

authRouter.post('/login', (req, res) => {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const rawUsername = sanitizeText(req.body?.username, 32);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const rateKey = `login:${ip}`;
  const limit = checkRateLimit(rateKey, 12, 10 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many login attempts. Try again in ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  if (!rawUsername || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const normalized = normalizeUsername(rawUsername);
  const userRow = db
    .prepare('SELECT id, username, password_hash, status FROM users WHERE lower(username) = ?')
    .get(normalized) as
    | { id: number; username: string; password_hash: string; status: string }
    | undefined;

  if (!userRow) {
    const pendingApp = db
      .prepare("SELECT status FROM applications WHERE lower(username) = ? ORDER BY id DESC LIMIT 1")
      .get(normalized) as { status: string } | undefined;

    logLogin(rawUsername, null, false, 'Account not found', ip, ua);
    if (pendingApp?.status === 'PENDING') {
      res.status(403).json({
        error: 'Your application is still pending review by an Owner. Please wait for approval.',
      });
      return;
    }
    if (pendingApp?.status === 'REJECTED') {
      res.status(403).json({
        error: 'This application was rejected and does not have member access.',
      });
      return;
    }
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (!verifyPassword(password, userRow.password_hash)) {
    logLogin(userRow.username, userRow.id, false, 'Invalid password', ip, ua);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (userRow.status !== 'ACTIVE') {
    logLogin(userRow.username, userRow.id, false, 'Account suspended', ip, ua);
    res.status(403).json({
      error: 'Your account is currently suspended. Contact an Owner for assistance.',
    });
    return;
  }

  resetRateLimit(rateKey);
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userRow.id);
  logLogin(userRow.username, userRow.id, true, 'Login successful', ip, ua);

  const session = createSession(req, res, userRow.id, false);
  const { buildAuthUser } = requireAuthUserHelper();
  const authUser = buildAuthUser(userRow.id);

  res.json({
    authenticated: true,
    user: authUser,
    csrfToken: session.csrfToken,
    isOwnerUnlocked: false,
  });
});

// Direct member account creation — no Apply-to-Join gate; immediately receives Member role.
// Users verify inside the Member Area before accessing chats or voice rooms.
authRouter.post('/register', (req, res) => {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const limit = checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many registration attempts. Please try again in ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  if (getSetting('registration_open', 'true') !== 'true') {
    res.status(403).json({ error: 'New account registration is currently paused by the Owners.' });
    return;
  }

  const rawUsername = sanitizeText(req.body?.username, 32);
  const displayName = sanitizeText(req.body?.displayName, 40) || rawUsername;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const avatarUrl = sanitizeText(req.body?.avatarUrl, 650_000);
  const bio = sanitizeText(req.body?.bio, 400);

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
  if (!discordUsername || !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Your Discord username is required.' });
    return;
  }
  if (avatarUrl && !isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Discord profile picture must be a valid image URL (https://...).' });
    return;
  }

  const normalized = normalizeUsername(rawUsername);
  const existing = db
    .prepare('SELECT id FROM users WHERE lower(username) = ?')
    .get(normalized) as { id: number } | undefined;

  if (existing) {
    res.status(409).json({ error: 'That username is already taken. Please pick another.' });
    return;
  }

  const memberRole = db.prepare("SELECT id FROM roles WHERE slug = 'member'").get() as
    | { id: number }
    | undefined;
  if (!memberRole) {
    res.status(500).json({ error: 'Default Member role is missing.' });
    return;
  }

  const passwordHash = hashPassword(password);
  let userId = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    const info = db
      .prepare(`
        INSERT INTO users (username, display_name, password_hash, discord_username, avatar_url, bio, status, is_primary_owner, is_verified)
        VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 0, 0)
      `)
      .run(rawUsername, displayName, passwordHash, discordUsername, avatarUrl, bio);
    userId = Number(info.lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(
      userId,
      memberRole.id
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userId);
  logLogin(rawUsername, userId, true, 'Direct account registration', ip, ua);
  logAudit(
    { id: userId, username: rawUsername },
    'MEMBER_REGISTERED',
    'user',
    userId,
    `New member @${rawUsername} (Discord: ${discordUsername}) created an account with Member role.`
  );

  const session = createSession(req, res, userId, false);
  const authUser = _buildAuthUser(userId);

  res.status(201).json({
    authenticated: true,
    user: authUser,
    csrfToken: session.csrfToken,
    isOwnerUnlocked: false,
  });
});

// Member verification step required before chatting or joining voice rooms
authRouter.post('/verify', requireAuth, (req, res) => {
  const user = req.authUser!;
  if (user.isVerified) {
    res.json({ ok: true, user });
    return;
  }

  const acceptedRules = req.body?.acceptedRules === true;
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const expectedCode = sanitizeText(req.body?.expectedCode, 16).toUpperCase();
  const enteredCode = sanitizeText(req.body?.enteredCode, 16).toUpperCase();

  if (!acceptedRules) {
    res.status(400).json({ error: 'You must accept the community rules to verify your account.' });
    return;
  }
  if (!discordUsername || !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Please confirm your Discord username.' });
    return;
  }
  if (!expectedCode || expectedCode.length < 4 || enteredCode !== expectedCode) {
    res.status(400).json({ error: 'The verification code does not match. Please try again.' });
    return;
  }

  db.prepare(`
    UPDATE users
    SET is_verified = 1, verified_at = datetime('now'), discord_username = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(discordUsername, user.id);

  logAudit(
    { id: user.id, username: user.username },
    'MEMBER_VERIFIED',
    'user',
    user.id,
    `Member @${user.username} completed verification (Discord: ${discordUsername}).`
  );

  res.json({ ok: true, user: _buildAuthUser(user.id) });
});

function requireAuthUserHelper() {
  return { buildAuthUser: _buildAuthUser };
}

authRouter.post('/logout', (req, res) => {
  if (req.authSession) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.authSession.id);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

authRouter.post('/recovery/request', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`recovery:${ip}`, 6, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many recovery requests. Try again in ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  const rawUsername = sanitizeText(req.body?.username, 32);
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const note = sanitizeText(req.body?.note, 400);

  if (!rawUsername || !discordUsername) {
    res.status(400).json({ error: 'Username and Discord username are required.' });
    return;
  }

  const normalized = normalizeUsername(rawUsername);
  const userRow = db
    .prepare('SELECT id, username, discord_username FROM users WHERE lower(username) = ?')
    .get(normalized) as { id: number; username: string; discord_username: string } | undefined;

  // Always return a neutral success message to avoid username enumeration
  if (userRow) {
    db.prepare(`
      INSERT INTO password_resets (user_id, requested_discord, request_note, status)
      VALUES (?, ?, ?, 'REQUESTED')
    `).run(userRow.id, discordUsername, note);
    logAudit(
      { id: userRow.id, username: userRow.username },
      'PASSWORD_RESET_REQUESTED',
      'user',
      userRow.id,
      `Password recovery requested (Discord supplied: ${discordUsername}).`
    );
  }

  res.json({
    ok: true,
    message:
      'If an active account matches that information, a recovery request has been logged for an Owner to issue a one-time reset code.',
  });
});

authRouter.post('/recovery/reset', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`reset:${ip}`, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many attempts. Please wait ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  const rawUsername = sanitizeText(req.body?.username, 32);
  const resetToken = sanitizeText(req.body?.token, 128);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!rawUsername || !resetToken) {
    res.status(400).json({ error: 'Username and reset code are required.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }

  const normalized = normalizeUsername(rawUsername);
  const userRow = db
    .prepare('SELECT id, username FROM users WHERE lower(username) = ?')
    .get(normalized) as { id: number; username: string } | undefined;

  if (!userRow) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const tokenHash = hashToken(resetToken);
  const resetRow = db
    .prepare(`
      SELECT id, expires_at
      FROM password_resets
      WHERE user_id = ? AND token_hash = ? AND status = 'ISSUED'
      ORDER BY id DESC
      LIMIT 1
    `)
    .get(userRow.id, tokenHash) as { id: number; expires_at: string | null } | undefined;

  if (!resetRow || (resetRow.expires_at && new Date(resetRow.expires_at).getTime() <= Date.now())) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const passwordHash = hashPassword(newPassword);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      passwordHash,
      userRow.id
    );
    db.prepare(
      "UPDATE password_resets SET status = 'USED', used_at = datetime('now') WHERE id = ?"
    ).run(resetRow.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit(
    { id: userRow.id, username: userRow.username },
    'PASSWORD_RESET_COMPLETED',
    'user',
    userRow.id,
    'Account password reset using Owner-issued one-time code.'
  );

  res.json({ ok: true, message: 'Your password has been updated. You can now sign in.' });
});

authRouter.patch('/profile', requireAuth, (req, res) => {
  const user = req.authUser!;
  const displayName = sanitizeText(req.body?.displayName, 40) || user.displayName;
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const bio = sanitizeText(req.body?.bio, 800);
  const avatarUrl =
    req.body?.avatarUrl !== undefined ? sanitizeText(req.body.avatarUrl, 650_000) : user.avatarUrl;

  if (discordUsername && !isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'Please provide a valid Discord username.' });
    return;
  }
  if (!isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Profile picture must be a valid image URL or uploaded image.' });
    return;
  }

  // Members can NEVER change their own roles, status, or permissions here
  db.prepare(`
    UPDATE users
    SET display_name = ?, discord_username = ?, bio = ?, avatar_url = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(displayName, discordUsername || user.discordUsername, bio, avatarUrl, user.id);

  res.json({ user: _buildAuthUser(user.id) });
});

authRouter.post('/password', requireAuth, (req, res) => {
  const user = req.authUser!;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as {
    password_hash: string;
  };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(newPassword),
    user.id
  );
  // Revoke other active sessions after password change
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(user.id, req.authSession!.id);

  logAudit(
    { id: user.id, username: user.username },
    'PASSWORD_CHANGED',
    'user',
    user.id,
    'User changed their password and revoked other sessions.'
  );

  res.json({ ok: true, message: 'Password updated successfully.' });
});

authRouter.get('/sessions', requireAuth, (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, ip_address, user_agent, created_at, last_seen_at, expires_at, owner_verified_at
      FROM sessions
      WHERE user_id = ?
      ORDER BY last_seen_at DESC
    `)
    .all(req.authUser!.id) as {
    id: number;
    ip_address: string;
    user_agent: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
    owner_verified_at: string | null;
  }[];

  res.json({
    sessions: rows.map((r) => ({
      id: r.id,
      ipAddress: maskIp(r.ip_address),
      userAgent: r.user_agent,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === req.authSession!.id,
    })),
  });
});

authRouter.delete('/sessions/:id', requireAuth, (req, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }
  const result = db
    .prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?')
    .run(sessionId, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  if (sessionId === req.authSession!.id) {
    clearSessionCookie(req, res);
  }
  res.json({ ok: true });
});
