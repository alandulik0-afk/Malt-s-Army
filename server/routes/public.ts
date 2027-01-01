import { Router } from 'express';
import { db, getAllSettings, getSetting, hasAnyOwner } from '../db.ts';
import {
  checkRateLimit,
  generateShortCode,
  getClientIp,
  hashPassword,
  isSafeImageUrl,
  isValidDiscordUsername,
  isValidUsername,
  normalizeUsername,
  sanitizeText,
} from '../security.ts';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

publicRouter.get('/site', (_req, res) => {
  const settings = getAllSettings();
  const pages = db
    .prepare('SELECT slug, title, subtitle, body, image_url, updated_at FROM site_pages ORDER BY slug')
    .all() as {
    slug: string;
    title: string;
    subtitle: string;
    body: string;
    image_url: string;
    updated_at: string;
  }[];

  const roles = db
    .prepare('SELECT id, slug, name, color, description, priority FROM roles ORDER BY priority DESC, name ASC')
    .all() as {
    id: number;
    slug: string;
    name: string;
    color: string;
    description: string;
    priority: number;
  }[];

  const announcements = db
    .prepare(`
      SELECT a.id, a.title, a.category, a.body, a.image_url, a.is_pinned, a.created_at,
             COALESCE(u.display_name, 'Leadership') as author_name
      FROM announcements a
      LEFT JOIN users u ON u.id = a.author_id
      ORDER BY a.is_pinned DESC, a.created_at DESC
      LIMIT 6
    `)
    .all();

  const memberCount = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'ACTIVE'").get() as { c: number }
  ).c;
  const pendingCount = (
    db.prepare("SELECT COUNT(*) as c FROM applications WHERE status = 'PENDING'").get() as { c: number }
  ).c;

  const events = db
    .prepare(`
      SELECT e.id, e.title, e.event_date, e.location, e.description, e.image_url, e.is_featured, e.created_at,
             COALESCE(u.display_name, 'Malt') as author_name
      FROM events e
      LEFT JOIN users u ON u.id = e.created_by
      ORDER BY e.is_featured DESC, e.created_at DESC
      LIMIT 12
    `)
    .all();

  const owners = db
    .prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_primary_owner
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      JOIN users u ON u.id = ur.user_id
      WHERE r.slug = 'owner' AND u.status = 'ACTIVE'
      ORDER BY u.is_primary_owner DESC, ur.assigned_at ASC
    `)
    .all() as {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string;
    is_primary_owner: number;
  }[];

  const fanArtRows = db
    .prepare(`
      SELECT f.id, f.user_id, f.title, f.description, f.image_url, f.created_at,
             u.username, u.display_name, u.avatar_url,
             (SELECT COUNT(*) FROM fan_art_likes l WHERE l.fan_art_id = f.id) as like_count
      FROM fan_art f
      JOIN users u ON u.id = f.user_id
      WHERE u.status = 'ACTIVE'
      ORDER BY f.id DESC
      LIMIT 6
    `)
    .all() as {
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
  }[];

  // Return only public-safe settings (never internal TTLs or secrets)
  res.json({
    site: {
      name: settings.site_name || "Malt's Army",
      tagline: settings.site_tagline || 'Minecraft Community',
      logoLabel: settings.logo_label || 'MA',
      themePreset: settings.theme_preset || 'amethyst-rose',
      accentPrimary: settings.accent_primary || '#A855F7',
      accentSecondary: settings.accent_secondary || '#F472B6',
      registrationOpen: settings.registration_open !== 'false',
      maintenanceBanner: settings.maintenance_banner || '',
      sitePaused: settings.site_paused === 'true',
      serverAddress: settings.server_address || 'https://discord.gg/DHyrRgkmUt',
      minecraftVersion: settings.minecraft_version || 'Java & Bedrock · 1.21+',
      heroImage: settings.hero_image || '/src/assets/images/hero_malts_army_1798800960637.jpg',
      communityImage: settings.community_image || '/src/assets/images/community_fortress_1798800961064.jpg',
      eventImage: settings.event_image || '/src/assets/images/event_banner_1798800961915.jpg',
    },
    needsOwnerSetup: !hasAnyOwner(),
    pages: Object.fromEntries(
      pages.map((p) => [
        p.slug,
        {
          slug: p.slug,
          title: p.title,
          subtitle: p.subtitle,
          body: p.body,
          imageUrl: p.image_url,
          updatedAt: p.updated_at,
        },
      ])
    ),
    roles,
    owners: owners.map((o) => ({
      id: o.id,
      username: o.username,
      displayName: o.display_name,
      avatarUrl: o.avatar_url,
      isPrimaryOwner: o.is_primary_owner === 1,
    })),
    events,
    fanArt: fanArtRows.map((f) => ({
      id: f.id,
      userId: f.user_id,
      username: f.username,
      displayName: f.display_name,
      avatarUrl: f.avatar_url,
      title: f.title,
      description: f.description,
      imageUrl: f.image_url,
      likeCount: f.like_count,
      createdAt: f.created_at,
    })),
    support: {
      email: settings.support_email || '',
      discord: settings.support_discord || '',
      hours: settings.support_hours || '',
      note: settings.support_note || '',
    },
    announcements,
    stats: {
      activeMembers: memberCount,
      pendingApplications: pendingCount,
    },
  });
});

publicRouter.post('/applications', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`apply:${ip}`, 8, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many applications submitted recently. Please wait ${limit.retryAfterSec} seconds.`,
    });
    return;
  }

  if (getSetting('registration_open', 'true') === 'false') {
    res.status(403).json({
      error: "Applications for Malt's Army are currently closed. Please check back soon.",
    });
    return;
  }

  const rawUsername = sanitizeText(req.body?.username, 32);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const discordUsername = sanitizeText(req.body?.discordUsername, 40);
  const avatarUrl = sanitizeText(req.body?.avatarUrl, 650_000);
  const introduction = sanitizeText(req.body?.introduction, 1000);
  const reason = sanitizeText(req.body?.reason, 1200);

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
  if (!isValidDiscordUsername(discordUsername)) {
    res.status(400).json({ error: 'A valid Discord username is required.' });
    return;
  }
  if (!isSafeImageUrl(avatarUrl)) {
    res.status(400).json({ error: 'Profile picture must be a valid image URL or uploaded image.' });
    return;
  }
  if (introduction.length < 15) {
    res.status(400).json({ error: 'Please write a short introduction (at least 15 characters).' });
    return;
  }
  if (reason.length < 15) {
    res.status(400).json({
      error: "Please explain why you want to join Malt's Army (at least 15 characters).",
    });
    return;
  }

  const normalized = normalizeUsername(rawUsername);

  const existingUser = db
    .prepare('SELECT id FROM users WHERE lower(username) = ?')
    .get(normalized) as { id: number } | undefined;
  if (existingUser) {
    res.status(409).json({ error: 'That username is already registered.' });
    return;
  }

  const existingPending = db
    .prepare("SELECT id FROM applications WHERE lower(username) = ? AND status = 'PENDING'")
    .get(normalized) as { id: number } | undefined;
  if (existingPending) {
    res.status(409).json({
      error: 'An application with that username is already pending Owner review.',
    });
    return;
  }

  const passwordHash = hashPassword(password);
  const referenceCode = `MA-${generateShortCode()}`;

  const info = db
    .prepare(`
      INSERT INTO applications
        (reference_code, username, display_name, password_hash, discord_username, avatar_url, introduction, reason, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `)
    .run(
      referenceCode,
      rawUsername,
      rawUsername,
      passwordHash,
      discordUsername,
      avatarUrl,
      introduction,
      reason
    );

  res.status(201).json({
    application: {
      id: Number(info.lastInsertRowid),
      referenceCode,
      username: rawUsername,
      discordUsername,
      status: 'PENDING',
    },
    message:
      "Your application has been submitted and is now pending Owner review. You'll gain member access once an Owner approves your account.",
  });
});
