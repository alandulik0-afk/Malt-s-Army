import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = path.resolve(DATA_DIR, 'malts_army.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

export interface PermissionDef {
  key: string;
  label: string;
  description: string;
  category: string;
}

export const ALL_PERMISSIONS: PermissionDef[] = [
  {
    key: 'manage_applications',
    label: 'Manage Applications',
    description: 'Review, approve, and reject membership applications.',
    category: 'Membership',
  },
  {
    key: 'manage_members',
    label: 'Manage Members',
    description: 'Edit member profiles, suspend, and reactivate accounts.',
    category: 'Membership',
  },
  {
    key: 'view_discord_directory',
    label: 'View Discord Directory',
    description: 'Access submitted Discord usernames for members and applicants.',
    category: 'Membership',
  },
  {
    key: 'create_announcements',
    label: 'Create Announcements',
    description: 'Publish new community announcements and event updates.',
    category: 'Community',
  },
  {
    key: 'pin_announcements',
    label: 'Pin Announcements',
    description: 'Pin or remove featured announcements from the top of feeds.',
    category: 'Community',
  },
  {
    key: 'manage_roles',
    label: 'Manage Roles',
    description: 'Create, edit, delete custom roles and configure permissions.',
    category: 'Administration',
  },
  {
    key: 'manage_content',
    label: 'Edit Website Content',
    description: 'Modify homepage copy, images, and community information.',
    category: 'Administration',
  },
  {
    key: 'manage_settings',
    label: 'Website Settings',
    description: 'Configure theme colors, registration status, and branding.',
    category: 'Administration',
  },
  {
    key: 'view_security_logs',
    label: 'Security & Audit Logs',
    description: 'Inspect login activity, sessions, and administrative logs.',
    category: 'Security',
  },
  {
    key: 'manage_backups',
    label: 'Database Backups',
    description: 'Create, inspect, and download persistent database backups.',
    category: 'Security',
  },
  {
    key: 'manage_owners',
    label: 'Owner Management',
    description: 'Promote authorized accounts to Owner or revoke Co-Owners.',
    category: 'Security',
  },
];

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      discord_username TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
      is_primary_owner INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      color TEXT NOT NULL DEFAULT '#A855F7',
      description TEXT NOT NULL DEFAULT '',
      priority INTEGER NOT NULL DEFAULT 10,
      is_system INTEGER NOT NULL DEFAULT 0,
      is_privileged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id INTEGER NOT NULL,
      role_id INTEGER NOT NULL,
      assigned_by INTEGER,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, role_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Moderation permissions kept strictly separate from community role identity
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL,
      permission_key TEXT NOT NULL,
      PRIMARY KEY (role_id, permission_key),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_permissions (
      user_id INTEGER NOT NULL,
      permission_key TEXT NOT NULL,
      granted INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (user_id, permission_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      discord_username TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      introduction TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER,
      reviewed_at TEXT,
      created_user_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (created_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      owner_verified_at TEXT,
      ip_address TEXT NOT NULL DEFAULT 'unknown',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      requested_discord TEXT NOT NULL DEFAULT '',
      request_note TEXT NOT NULL DEFAULT '',
      token_hash TEXT,
      status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'ISSUED', 'USED', 'REVOKED')),
      issued_by INTEGER,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      used_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Community',
      body TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      author_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      is_featured INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_pages (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username_attempt TEXT NOT NULL,
      user_id INTEGER,
      success INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT 'unknown',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS role_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      discord_username TEXT NOT NULL,
      requested_role_ids TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      user_id INTEGER,
      content TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'command', 'system')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS friend_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (requester_id, recipient_id),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS direct_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_username TEXT NOT NULL,
      target_user_id INTEGER,
      target_username TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('WARN', 'TIMEOUT', 'KICK', 'BAN', 'UNBAN')),
      duration_minutes INTEGER,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS room_state (
      room_key TEXT PRIMARY KEY,
      is_open INTEGER NOT NULL DEFAULT 0,
      opened_by INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (opened_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('text', 'voice')),
      description TEXT NOT NULL DEFAULT '',
      mod_only INTEGER NOT NULL DEFAULT 0,
      owner_only_open INTEGER NOT NULL DEFAULT 0,
      is_open INTEGER NOT NULL DEFAULT 1,
      is_system INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 50,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (type, slug),
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS fan_art (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS fan_art_likes (
      fan_art_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (fan_art_id, user_id),
      FOREIGN KEY (fan_art_id) REFERENCES fan_art(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);
    CREATE INDEX IF NOT EXISTS idx_applications_discord ON applications(discord_username);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_login_logs_created ON login_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_users_discord ON users(discord_username);
    CREATE INDEX IF NOT EXISTS idx_chat_messages_channel ON chat_messages(channel, id DESC);
    CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages(sender_id, recipient_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_role_requests_status ON role_requests(status);
    CREATE INDEX IF NOT EXISTS idx_channels_type_order ON channels(type, sort_order, id);
    CREATE INDEX IF NOT EXISTS idx_fan_art_created ON fan_art(id DESC);
  `);

  migrateUsersColumns();
  seedDefaults();
}

function migrateUsersColumns(): void {
  const cols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('is_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0');
  }
  if (!names.has('verified_at')) {
    db.exec('ALTER TABLE users ADD COLUMN verified_at TEXT');
  }
  if (!names.has('timeout_until')) {
    db.exec('ALTER TABLE users ADD COLUMN timeout_until TEXT');
  }
  // Primary owners are automatically verified
  db.exec(
    "UPDATE users SET is_verified = 1, verified_at = COALESCE(verified_at, datetime('now')) WHERE is_primary_owner = 1"
  );
  // Seed voice room states (kept synced with channels table)
  db.prepare("INSERT OR IGNORE INTO room_state (room_key, is_open) VALUES ('general', 1)").run();
  db.prepare("INSERT OR IGNORE INTO room_state (room_key, is_open) VALUES ('event_stage', 0)").run();
  db.prepare("INSERT OR IGNORE INTO room_state (room_key, is_open) VALUES ('mod_room', 1)").run();
  db.prepare("INSERT OR IGNORE INTO room_state (room_key, is_open) VALUES ('important-meetings', 1)").run();

  // Seed default text & voice channels. Staff channels are protected server-side by role.
  const seedChannel = db.prepare(`
    INSERT OR IGNORE INTO channels (slug, name, type, description, mod_only, owner_only_open, is_open, is_system, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  seedChannel.run('general', 'general', 'text', 'Main community chat for verified members.', 0, 0, 1, 1, 10);
  seedChannel.run('fan-art', 'fan-art', 'text', 'Share and talk about Malt\'s Army fan art!', 0, 0, 1, 1, 20);
  seedChannel.run('announcement', 'announcement', 'text', 'Official announcements from Malt and the staff team.', 0, 0, 1, 1, 30);
  seedChannel.run('mod-chat', 'mod-chat', 'text', 'Private staff chat for Owners, Admins and Moderators.', 1, 0, 1, 1, 90);
  seedChannel.run('mod-rules', 'Moderator Rules', 'text', 'Read the moderator rules and staff expectations.', 1, 0, 1, 1, 91);
  seedChannel.run('important-meetings', 'Important Meetings', 'text', 'Private text chat for important staff meetings.', 1, 0, 1, 1, 92);
  seedChannel.run('general', 'General', 'voice', 'Always-open voice & video hangout.', 0, 0, 1, 1, 10);
  seedChannel.run('event_stage', 'Event Stage', 'voice', 'Community event stage opened by Alan or Malt.', 0, 1, 0, 1, 20);
  seedChannel.run('mod_room', 'Mod Room', 'voice', 'Private voice & video room for staff.', 1, 0, 1, 1, 90);
  seedChannel.run('important-meetings', 'Important Meetings Call', 'voice', 'Audio-only group call for Owners, Admins and Moderators.', 1, 0, 1, 1, 92);

  // Add the moderator rules once, without overwriting later staff discussion.
  db.prepare(`
    INSERT INTO chat_messages (channel, user_id, content, message_type)
    SELECT 'mod-rules', NULL, ?, 'system'
    WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE channel = 'mod-rules')
  `).run(
    'MODERATOR RULES\n1. Treat every member respectfully and stay calm, even during disagreements.\n2. Use moderation tools only when there is a clear reason; explain the reason in the action.\n3. Keep private member information and staff discussions confidential.\n4. Never use moderator permissions for personal arguments, jokes, or retaliation.\n5. Be fair and apply the community rules consistently.\n6. If a situation is serious or unclear, pause and ask an Owner or Admin for help.\n7. Keep important decisions and meeting outcomes in the staff channels.'
  );
}

function seedDefaults(): void {
  const defaultRoles = [
    {
      slug: 'owner',
      name: 'Owner',
      color: '#F472B6',
      description: 'Founding leadership with full administrative control over Malt\'s Army.',
      priority: 100,
      is_system: 1,
      is_privileged: 1,
      permissions: ALL_PERMISSIONS.map((p) => p.key),
    },
    {
      slug: 'admin',
      name: 'Admin',
      color: '#C084FC',
      description: 'Senior staff managing members, applications, and community operations.',
      priority: 80,
      is_system: 1,
      is_privileged: 1,
      permissions: [
        'manage_applications',
        'manage_members',
        'view_discord_directory',
        'create_announcements',
        'pin_announcements',
        'manage_content',
      ],
    },
    {
      slug: 'moderator',
      name: 'Moderator',
      color: '#A855F7',
      description: 'Trusted guardians keeping discussions welcoming and reviewing community reports.',
      priority: 60,
      is_system: 1,
      is_privileged: 0,
      permissions: ['view_discord_directory', 'create_announcements'],
    },
    {
      slug: 'vip',
      name: 'VIP',
      color: '#E879F9',
      description: 'Recognized supporters and veteran builders within the realm.',
      priority: 40,
      is_system: 1,
      is_privileged: 0,
      permissions: [],
    },
    {
      slug: 'member',
      name: 'Member',
      color: '#8B5CF6',
      description: 'Approved members of Malt\'s Army with access to the Member Area.',
      priority: 10,
      is_system: 1,
      is_privileged: 0,
      permissions: [],
    },
  ];

  const insertRole = db.prepare(`
    INSERT OR IGNORE INTO roles (slug, name, color, description, priority, is_system, is_privileged)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const getRole = db.prepare('SELECT id FROM roles WHERE slug = ?');
  const insertRolePerm = db.prepare(
    'INSERT OR IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)'
  );

  for (const r of defaultRoles) {
    insertRole.run(r.slug, r.name, r.color, r.description, r.priority, r.is_system, r.is_privileged);
    const row = getRole.get(r.slug) as { id: number } | undefined;
    if (row) {
      const existingCount = db
        .prepare('SELECT COUNT(*) as c FROM role_permissions WHERE role_id = ?')
        .get(row.id) as { c: number };
      if (existingCount.c === 0) {
        for (const perm of r.permissions) {
          insertRolePerm.run(row.id, perm);
        }
      }
    }
  }

  const defaultSettings: Record<string, string> = {
    site_name: "Malt's Army",
    site_tagline: 'Obsidian Citadel · Minecraft Community',
    logo_label: 'MA',
    theme_preset: 'amethyst-rose',
    accent_primary: '#A855F7',
    accent_secondary: '#F472B6',
    registration_open: 'true',
    require_discord_visibility_in_directory: 'true',
    maintenance_banner: '',
    site_paused: 'false',
    session_ttl_hours: '720',
    owner_unlock_ttl_minutes: '120',
    server_address: 'https://discord.gg/DHyrRgkmUt',
    minecraft_version: 'Java & Bedrock · 1.21+',
    support_email: '',
    support_discord: '',
    support_hours: '',
    support_note: '',
    hero_image: '/src/assets/images/hero_malts_army_1798800960637.jpg',
    community_image: '/src/assets/images/community_fortress_1798800961064.jpg',
    event_image: '/src/assets/images/event_banner_1798800961915.jpg',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }
  // Keep saved accounts signed in longer (30 days instead of 3 days)
  db.prepare(
    "UPDATE site_settings SET value = '720' WHERE key = 'session_ttl_hours' AND value = '72'"
  ).run();
  // Update legacy placeholder server address to the real Discord invite URL
  db.prepare(
    "UPDATE site_settings SET value = ?, updated_at = datetime('now') WHERE key = 'server_address' AND value = 'play.maltsarmy.gg'"
  ).run('https://discord.gg/DHyrRgkmUt');

  const defaultPages = [
    {
      slug: 'home',
      title: 'Forged in obsidian. Built by the squad.',
      subtitle:
        "Malt's Army is a curated Minecraft community led by Alan and Malt. Submit your application with your Discord handle to claim your seat inside the citadel.",
      body: 'Every member is reviewed manually before joining our realm, keeping builds respected, events competitive, and the community tight-knit.',
      image_url: '/src/assets/images/hero_malts_army_1798800960637.jpg',
    },
    {
      slug: 'about',
      title: 'A vetted sanctuary for builders, raiders, and strategists',
      subtitle: 'Quality over headcount on every world seed.',
      body: "From mega-builds in the central courtyard to weekend arena tournaments, Malt's Army brings reliable players together under clear leadership, custom roles, and transparent community rules.",
      image_url: '/src/assets/images/community_fortress_1798800961064.jpg',
    },
    {
      slug: 'event',
      title: 'Amethyst Arena Championship',
      subtitle: 'Saturday · 19:00 UTC · Obsidian Colosseum',
      body: 'Squad-based crystal PvP and build-off brackets hosted directly in our custom basalt arena. Approved members automatically qualify to register.',
      image_url: '/src/assets/images/event_banner_1798800961915.jpg',
    },
    {
      slug: 'rules',
      title: 'Community Standards',
      subtitle: 'Simple rules that protect everyone’s time and builds.',
      body: '1. Respect every member and staff decision.\n2. No griefing, stealing, or unauthorized exploits.\n3. Keep your Discord username accurate in your profile.\n4. Roles are earned through trust and assigned by leadership only.',
      image_url: '',
    },
  ];

  const insertPage = db.prepare(`
    INSERT OR IGNORE INTO site_pages (slug, title, subtitle, body, image_url)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const p of defaultPages) {
    insertPage.run(p.slug, p.title, p.subtitle, p.body, p.image_url);
  }

  const annCount = db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number };
  if (annCount.c === 0) {
    const insertAnn = db.prepare(`
      INSERT INTO announcements (title, category, body, image_url, is_pinned)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertAnn.run(
      "Welcome to the new Malt's Army headquarters",
      'Launch',
      "Our private community hub is now live. New recruits must submit an application with their Discord username and wait for manual Owner review before receiving member access.",
      '/src/assets/images/hero_malts_army_1798800960637.jpg',
      1
    );
    insertAnn.run(
      'Obsidian Sanctuary Courtyard Expansion',
      'Realm',
      'District borders around the central amethyst courtyard are open for collaborative builds. Approved members can coordinate plots through the Member Directory.',
      '/src/assets/images/community_fortress_1798800961064.jpg',
      0
    );
    insertAnn.run(
      'Crystal Arena Weekend Schedule',
      'Event',
      'Warm-ups start Friday evening with full bracket eliminations on Saturday. Check your Member Area dashboard for team rosters once posted.',
      '/src/assets/images/event_banner_1798800961915.jpg',
      0
    );
  }
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function getAllSettings(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as {
    key: string;
    value: string;
  }[];
  const result: Record<string, string> = {};
  for (const r of rows) {
    result[r.key] = r.value;
  }
  return result;
}

export function logAudit(
  actor: { id: number | null; username: string },
  action: string,
  targetType: string,
  targetId: string | number,
  details: string
): void {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, actor_username, action, target_type, target_id, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(actor.id, actor.username, action, targetType, String(targetId), details);
}

export function logLogin(
  usernameAttempt: string,
  userId: number | null,
  success: boolean,
  reason: string,
  ipAddress: string,
  userAgent: string
): void {
  db.prepare(`
    INSERT INTO login_logs (username_attempt, user_id, success, reason, ip_address, user_agent)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(usernameAttempt, userId, success ? 1 : 0, reason, ipAddress, userAgent.slice(0, 240));
}

export function hasAnyOwner(): boolean {
  const row = db
    .prepare(`
      SELECT COUNT(*) as c
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      JOIN users u ON u.id = ur.user_id
      WHERE r.slug = 'owner' AND u.status = 'ACTIVE'
    `)
    .get() as { c: number };
  return row.c > 0;
}

export function createDatabaseBackup(actorUsername: string): {
  filename: string;
  sizeBytes: number;
  createdAt: string;
} {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeName = `malts_army_backup_${stamp}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, safeName);
  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }

  // Export structured database snapshot (excluding raw session/reset token hashes & password hashes redacted optionally—keep password hashes for real restore capability, exclude ephemeral sessions)
  const snapshot = {
    meta: {
      app: "Malt's Army",
      createdAt: new Date().toISOString(),
      createdBy: actorUsername,
      schemaVersion: 1,
    },
    tables: {
      roles: db.prepare('SELECT * FROM roles ORDER BY id').all(),
      role_permissions: db.prepare('SELECT * FROM role_permissions').all(),
      users: db
        .prepare(
          'SELECT id, username, display_name, discord_username, avatar_url, bio, status, is_primary_owner, created_at, updated_at, last_login_at FROM users ORDER BY id'
        )
        .all(),
      user_roles: db.prepare('SELECT * FROM user_roles').all(),
      user_permissions: db.prepare('SELECT * FROM user_permissions').all(),
      applications: db
        .prepare(
          'SELECT id, reference_code, username, display_name, discord_username, avatar_url, introduction, reason, status, review_note, reviewed_by, reviewed_at, created_user_id, created_at FROM applications ORDER BY id'
        )
        .all(),
      announcements: db.prepare('SELECT * FROM announcements ORDER BY id').all(),
      site_settings: db.prepare('SELECT * FROM site_settings ORDER BY key').all(),
      site_pages: db.prepare('SELECT * FROM site_pages ORDER BY slug').all(),
      audit_logs: db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 1000').all(),
    },
  };

  const json = JSON.stringify(snapshot, null, 2);
  fs.writeFileSync(targetPath, json, 'utf8');
  const stats = fs.statSync(targetPath);
  return {
    filename: safeName,
    sizeBytes: stats.size,
    createdAt: stats.mtime.toISOString(),
  };
}

export function listDatabaseBackups(): {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}[] {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json') && f.startsWith('malts_army_backup_'))
    .map((filename) => {
      const full = path.resolve(BACKUPS_DIR, filename);
      const stats = fs.statSync(full);
      return {
        filename,
        sizeBytes: stats.size,
        createdAt: stats.mtime.toISOString(),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
