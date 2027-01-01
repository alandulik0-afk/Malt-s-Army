import crypto from 'node:crypto';
import type { Request } from 'express';

// Fallback salted scrypt hash for the configured Owner security gate.
// Set process.env.OWNER_SECURITY_CODE to override this value at runtime.
const FALLBACK_OWNER_GATE_SALT = 'malts-army-owner-gate-v1';
const FALLBACK_OWNER_GATE_HASH =
  '3eac05424e81b11a5ca12a2cb31021aa58d483a535d200be5cd727ef3a0dd7d7086d5e881af63e5d189d76c144c559e3b7d7f95022d31b560160be7f81db584e';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateShortCode(): string {
  return crypto.randomBytes(6).toString('hex').toUpperCase();
}

export function verifyOwnerSecurityCode(input: string): boolean {
  if (typeof input !== 'string') return false;
  const candidate = input.trim();
  if (!candidate) return false;

  const envCode = process.env.OWNER_SECURITY_CODE?.trim();
  if (envCode) {
    const a = Buffer.from(candidate);
    const b = Buffer.from(envCode);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  try {
    const derived = crypto.scryptSync(candidate, FALLBACK_OWNER_GATE_SALT, 64);
    const expected = Buffer.from(FALLBACK_OWNER_GATE_HASH, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  const trimmed = username.trim();
  return /^[a-zA-Z0-9_.-]{3,24}$/.test(trimmed);
}

export function isValidDiscordUsername(discord: string): boolean {
  const trimmed = discord.trim();
  // Supports modern Discord handles (2-32 chars) and legacy name#1234 format
  return trimmed.length >= 2 && trimmed.length <= 40 && !/[\r\n<>]/.test(trimmed);
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 650_000) return false; // Allow modest resized base64 data URLs
  if (trimmed.startsWith('/src/assets/images/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

export function maskIp(ip: string): string {
  if (!ip || ip === 'unknown') return 'Unknown';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.x.x`;
  }
  if (ip.includes(':')) {
    return ip.split(':').slice(0, 3).join(':') + '::*';
  }
  return ip;
}

// Simple in-memory rate limiter for auth & passcode endpoints
interface RateEntry {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateEntry>();

export function checkRateLimit(
  bucketKey: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const current = rateBuckets.get(bucketKey);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (current.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }
  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function resetRateLimit(bucketKey: string): void {
  rateBuckets.delete(bucketKey);
}

export function isRequestCsrfSafe(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;

  // Custom non-simple header blocks cross-site HTML form submissions
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader === 'MaltsArmy') {
    return true;
  }

  // Fallback Origin / Host check for same-origin requests
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        return true;
      }
    } catch {
      return false;
    }
  }

  // Non-cookie Authorization Bearer API requests are not vulnerable to CSRF
  if (
    typeof req.headers.authorization === 'string' &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    return true;
  }

  return false;
}
