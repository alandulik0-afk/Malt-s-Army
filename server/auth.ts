import type { NextFunction, Request, Response } from 'express';
import { db, getSetting } from './db.ts';
import { generateOpaqueToken, getClientIp, hashToken, isRequestCsrfSafe } from './security.ts';

export const SESSION_COOKIE_NAME = 'ma_session';

export interface RoleSummary {
  id: number;
  slug: string;
  name: string;
  color: string;
  description: string;
  priority: number;
  isSystem: boolean;
  isPrivileged: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  discordUsername: string;
  avatarUrl: string;
  bio: string;
  status: 'ACTIVE' | 'SUSPENDED';
  isPrimaryOwner: boolean;
  isVerified: boolean;
  timeoutUntil: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  roles: RoleSummary[];
  permissions: string[];
  isOwner: boolean;
  canModerate: boolean;
}

export function hasStaffAccess(user: AuthUser): boolean {
  return user.isPrimaryOwner || user.isOwner || user.roles.some((role) =>
    ['admin', 'moderator'].includes(role.slug.toLowerCase())
  );
}

export interface AuthSession {
  id: number;
  userId: number;
  csrfToken: string;
  ownerVerifiedAt: string | null;
  expiresAt: string;
  isOwnerUnlocked: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      authSession?: AuthSession;
    }
  }
}

export function getUserRolesAndPermissions(userId: number): {
  roles: RoleSummary[];
  permissions: string[];
  isOwner: boolean;
} {
  const roleRows = db
    .prepare(`
      SELECT r.id, r.slug, r.name, r.color, r.description, r.priority, r.is_system, r.is_privileged
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
      ORDER BY r.priority DESC, r.name ASC
    `)
    .all(userId) as {
    id: number;
    slug: string;
    name: string;
    color: string;
    description: string;
    priority: number;
    is_system: number;
    is_privileged: number;
  }[];

  const roles: RoleSummary[] = roleRows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    color: r.color,
    description: r.description,
    priority: r.priority,
    isSystem: r.is_system === 1,
    isPrivileged: r.is_privileged === 1,
  }));

  const isOwner = roles.some((r) => r.slug === 'owner');

  const permSet = new Set<string>();
  const rolePermRows = db
    .prepare(`
      SELECT DISTINCT rp.permission_key
      FROM role_permissions rp
      JOIN user_roles ur ON ur.role_id = rp.role_id
      WHERE ur.user_id = ?
    `)
    .all(userId) as { permission_key: string }[];

  for (const rp of rolePermRows) {
    permSet.add(rp.permission_key);
  }

  const userPermRows = db
    .prepare('SELECT permission_key, granted FROM user_permissions WHERE user_id = ?')
    .all(userId) as { permission_key: string; granted: number }[];

  for (const up of userPermRows) {
    if (up.granted === 1) {
      permSet.add(up.permission_key);
    } else {
      permSet.delete(up.permission_key);
    }
  }

  return {
    roles,
    permissions: Array.from(permSet).sort(),
    isOwner,
  };
}

export function buildAuthUser(userId: number): AuthUser | null {
  const row = db
    .prepare(`
      SELECT id, username, display_name, discord_username, avatar_url, bio, status,
             is_primary_owner, is_verified, timeout_until, created_at, last_login_at
      FROM users
      WHERE id = ?
    `)
    .get(userId) as
    | {
        id: number;
        username: string;
        display_name: string;
        discord_username: string;
        avatar_url: string;
        bio: string;
        status: 'ACTIVE' | 'SUSPENDED';
        is_primary_owner: number;
        is_verified: number;
        timeout_until: string | null;
        created_at: string;
        last_login_at: string | null;
      }
    | undefined;

  if (!row) return null;

  const { roles, permissions, isOwner } = getUserRolesAndPermissions(row.id);
  const canModerate =
    isOwner ||
    roles.some((r) => ['admin', 'moderator'].includes(r.slug.toLowerCase())) ||
    permissions.some((p) =>
      ['manage_members', 'manage_applications', 'manage_roles', 'view_security_logs'].includes(p)
    );

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    discordUsername: row.discord_username,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    status: row.status,
    isPrimaryOwner: row.is_primary_owner === 1,
    isVerified: row.is_verified === 1 || isOwner,
    timeoutUntil: row.timeout_until,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    roles,
    permissions,
    isOwner,
    canModerate,
  };
}

export function getUserBySessionCookieHeader(cookieHeader: string | undefined): AuthUser | null {
  const cookies = parseCookieHeader(cookieHeader);
  const rawToken = cookies[SESSION_COOKIE_NAME] || '';
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare('SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { id: number; user_id: number; expires_at: string } | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  const user = buildAuthUser(row.user_id);
  if (!user || user.status !== 'ACTIVE') return null;
  return user;
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, rawToken: string, maxAgeSeconds: number): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function createSession(
  req: Request,
  res: Response,
  userId: number,
  ownerVerified = false
): { rawToken: string; csrfToken: string; expiresAt: string; sessionId: number } {
  const ttlHours = Math.max(1, Math.min(720, Number(getSetting('session_ttl_hours', '720')) || 720));
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const csrfToken = generateOpaqueToken(24);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlHours * 3600 * 1000);
  const ownerVerifiedAt = ownerVerified ? now.toISOString() : null;
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '').slice(0, 240);

  const info = db
    .prepare(`
      INSERT INTO sessions (user_id, token_hash, csrf_token, owner_verified_at, ip_address, user_agent, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(userId, tokenHash, csrfToken, ownerVerifiedAt, ip, ua, expires.toISOString());

  setSessionCookie(req, res, rawToken, ttlHours * 3600);

  return {
    rawToken,
    csrfToken,
    expiresAt: expires.toISOString(),
    sessionId: Number(info.lastInsertRowid),
  };
}

export function attachAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let rawToken = '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  }
  if (!rawToken) {
    const cookies = parseCookieHeader(req.headers.cookie);
    rawToken = cookies[SESSION_COOKIE_NAME] || '';
  }

  if (!rawToken) return next();

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(`
      SELECT id, user_id, csrf_token, owner_verified_at, expires_at
      FROM sessions
      WHERE token_hash = ?
    `)
    .get(tokenHash) as
    | {
        id: number;
        user_id: number;
        csrf_token: string;
        owner_verified_at: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) return next();

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
    return next();
  }

  const user = buildAuthUser(row.user_id);
  if (!user || user.status !== 'ACTIVE') {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
    return next();
  }

  const unlockMinutes = Math.max(
    5,
    Math.min(720, Number(getSetting('owner_unlock_ttl_minutes', '120')) || 120)
  );
  let isOwnerUnlocked = false;
  if (user.isOwner && row.owner_verified_at) {
    const verifiedMs = new Date(row.owner_verified_at).getTime();
    if (Date.now() - verifiedMs < unlockMinutes * 60 * 1000) {
      isOwnerUnlocked = true;
    }
  }

  // Sliding session renewal so active members stay signed in without re-creating accounts
  const ttlHours = Math.max(1, Math.min(720, Number(getSetting('session_ttl_hours', '720')) || 720));
  const ttlMs = ttlHours * 3600 * 1000;
  const remainingMs = new Date(row.expires_at).getTime() - Date.now();
  let effectiveExpiresAt = row.expires_at;
  if (remainingMs < ttlMs * 0.5) {
    effectiveExpiresAt = new Date(Date.now() + ttlMs).toISOString();
    db.prepare(
      "UPDATE sessions SET last_seen_at = datetime('now'), expires_at = ? WHERE id = ?"
    ).run(effectiveExpiresAt, row.id);
  } else {
    db.prepare("UPDATE sessions SET last_seen_at = datetime('now') WHERE id = ?").run(row.id);
  }

  req.authUser = user;
  req.authSession = {
    id: row.id,
    userId: row.user_id,
    csrfToken: row.csrf_token,
    ownerVerifiedAt: row.owner_verified_at,
    expiresAt: effectiveExpiresAt,
    isOwnerUnlocked,
  };

  next();
}

export function enforceCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!isRequestCsrfSafe(req)) {
    res.status(403).json({ error: 'Cross-site request blocked for security.' });
    return;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser || !req.authSession) {
    res.status(401).json({ error: 'Please sign in to access this feature.' });
    return;
  }
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser || !req.authSession) {
    res.status(401).json({ error: 'Owner sign-in required.' });
    return;
  }
  if (!req.authUser.isOwner) {
    res.status(403).json({ error: 'Owner account privileges are required.' });
    return;
  }
  next();
}

export function requireOwnerUnlocked(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser || !req.authSession) {
    res.status(401).json({ error: 'Owner sign-in required.' });
    return;
  }
  if (!req.authUser.isOwner) {
    res.status(403).json({ error: 'Owner account privileges are required.' });
    return;
  }
  if (!req.authSession.isOwnerUnlocked) {
    res.status(403).json({
      error: 'Owner Panel verification required. Enter the security code to continue.',
      code: 'OWNER_LOCKED',
    });
    return;
  }
  next();
}

export function hasPermission(user: AuthUser, permission: string): boolean {
  if (user.isOwner) return true;
  return user.permissions.includes(permission);
}
