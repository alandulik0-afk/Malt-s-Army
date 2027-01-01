export interface RoleSummary {
  id: number;
  slug: string;
  name: string;
  color: string;
  description: string;
  priority: number;
  isSystem?: boolean;
  isPrivileged?: boolean;
  memberCount?: number;
  member_count?: number;
  permissions?: string[];
}

export interface PermissionDef {
  key: string;
  label: string;
  description: string;
  category: string;
}

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  discordUsername: string;
  avatarUrl: string;
  bio: string;
  status: 'ACTIVE' | 'SUSPENDED';
  isPrimaryOwner: boolean;
  isVerified?: boolean;
  timeoutUntil?: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  roles: RoleSummary[];
  permissions: string[];
  isOwner: boolean;
  canModerate?: boolean;
}

export interface SiteConfig {
  name: string;
  tagline: string;
  logoLabel: string;
  themePreset: string;
  accentPrimary: string;
  accentSecondary: string;
  registrationOpen: boolean;
  maintenanceBanner: string;
  sitePaused: boolean;
  serverAddress: string;
  minecraftVersion: string;
  heroImage: string;
  communityImage: string;
  eventImage: string;
}

export interface SitePage {
  slug: string;
  title: string;
  subtitle: string;
  body: string;
  imageUrl: string;
  updatedAt: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  category: string;
  body: string;
  image_url: string;
  is_pinned: number;
  created_at: string;
  updated_at?: string;
  author_name: string;
  author_avatar?: string;
}

export interface PublicOwnerSummary {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  isPrimaryOwner: boolean;
}

export interface EventItem {
  id: number;
  title: string;
  event_date: string;
  location: string;
  description: string;
  image_url: string;
  is_featured: number;
  created_at: string;
  author_name?: string;
}

export interface SupportInfo {
  email: string;
  discord: string;
  hours: string;
  note: string;
}

export interface FanArtItem {
  id: number;
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  title: string;
  description: string;
  imageUrl: string;
  likeCount: number;
  likedByMe?: boolean;
  createdAt: string;
}

export interface ChannelItem {
  id: number;
  slug: string;
  name: string;
  type: 'text' | 'voice';
  description: string;
  modOnly: boolean;
  ownerOnlyOpen: boolean;
  isOpen: boolean;
  isSystem: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface SiteData {
  site: SiteConfig;
  needsOwnerSetup: boolean;
  pages: Record<string, SitePage>;
  roles: RoleSummary[];
  owners?: PublicOwnerSummary[];
  events?: EventItem[];
  fanArt?: FanArtItem[];
  support?: SupportInfo;
  announcements: AnnouncementItem[];
  stats: {
    activeMembers: number;
    pendingApplications: number;
  };
}

export interface ApplicationRecord {
  id: number;
  reference_code: string;
  username: string;
  display_name: string;
  discord_username: string;
  avatar_url: string;
  introduction: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  review_note: string;
  reviewed_at: string | null;
  reviewer_name: string;
  created_user_id: number | null;
  created_at: string;
}

export interface RoleRequestRecord {
  id: number;
  userId?: number;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  discordUsername: string;
  requestedRoleIds?: number[];
  requestedRoles: { id: number; name: string; color: string; slug: string }[];
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote: string;
  reviewerName?: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ChatMessageItem {
  id: number;
  channel: string;
  userId: number | null;
  username: string;
  displayName: string;
  avatarUrl: string;
  roleColor: string;
  roleName: string;
  isOwner: boolean;
  canModerate: boolean;
  content: string;
  messageType: 'text' | 'command' | 'system';
  createdAt: string;
}

export interface DirectMessageItem {
  id: number;
  senderId: number;
  recipientId: number;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  content: string;
  createdAt: string;
}

export interface RoomParticipant {
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  isOwner: boolean;
  canModerate: boolean;
  roleColor: string;
  muted: boolean;
  cameraOn: boolean;
}

export interface RoomStateItem {
  id?: number;
  roomKey: string;
  name: string;
  description?: string;
  isOpen: boolean;
  modOnly: boolean;
  ownerOnlyOpen?: boolean;
  isSystem?: boolean;
  openedBy: number | null;
  openedByName: string;
  updatedAt: string;
  participants: RoomParticipant[];
}

export interface FriendRecord {
  id: number;
  status: 'PENDING' | 'ACCEPTED';
  createdAt: string;
  user: {
    id: number;
    username: string;
    displayName: string;
    discordUsername: string;
    avatarUrl: string;
    roles: RoleSummary[];
    isOwner: boolean;
    online: boolean;
  };
}

export interface ActivityFeedItem {
  id: string;
  type: 'member_joined' | 'announcement';
  title: string;
  subtitle: string;
  avatarUrl: string;
  createdAt: string;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export type AppRoute = 'home' | 'members' | 'owner';
export type OwnerTab =
  | 'dashboard'
  | 'applications'
  | 'accounts'
  | 'roles'
  | 'owners'
  | 'members'
  | 'editor'
  | 'channels'
  | 'discord'
  | 'statistics'
  | 'security'
  | 'logs'
  | 'settings';
