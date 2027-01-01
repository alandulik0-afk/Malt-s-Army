export const SITE_ASSETS = {
  heroCitadel: '/src/assets/images/hero_malts_army_1798800960637.jpg',
  communityFortress: '/src/assets/images/community_fortress_1798800961064.jpg',
  eventArena: '/src/assets/images/event_banner_1798800961915.jpg',
  avatarAlan: '/src/assets/images/avatar_alan_1798800961537.jpg',
  avatarMalt: '/src/assets/images/avatar_malt_1798800962602.jpg',
};

export const AVATAR_PRESETS = [
  {
    id: 'alan',
    label: 'Obsidian Crown',
    url: SITE_ASSETS.avatarAlan,
  },
  {
    id: 'malt',
    label: 'Amethyst Knight',
    url: SITE_ASSETS.avatarMalt,
  },
  {
    id: 'citadel',
    label: 'Citadel Crest',
    url: SITE_ASSETS.heroCitadel,
  },
  {
    id: 'sanctuary',
    label: 'Lantern Courtyard',
    url: SITE_ASSETS.communityFortress,
  },
  {
    id: 'arena',
    label: 'Crystal Arena',
    url: SITE_ASSETS.eventArena,
  },
];

export const THEME_PRESETS = [
  {
    id: 'amethyst-rose',
    label: 'Amethyst & Rose',
    primary: '#A855F7',
    secondary: '#F472B6',
  },
  {
    id: 'royal-magenta',
    label: 'Royal Violet & Magenta',
    primary: '#8B5CF6',
    secondary: '#E879F9',
  },
  {
    id: 'obsidian-pink',
    label: 'Obsidian & Pink',
    primary: '#EC4899',
    secondary: '#C084FC',
  },
];

export function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
