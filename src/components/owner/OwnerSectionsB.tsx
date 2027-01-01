import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, ApiError } from '../../lib/api';
import {
  formatBytes,
  formatDateTime,
  formatShortDate,
  THEME_PRESETS,
} from '../../lib/constants';
import type { AnnouncementItem, EventItem, RoleSummary } from '../../types';
import { Avatar } from '../Avatar';
import { RoleTag } from '../RoleTag';

export function OwnerEditorSection() {
  const { notify, refreshSite } = useApp();
  const [pages, setPages] = useState<
    { slug: string; title: string; subtitle: string; body: string; image_url: string }[]
  >([]);
  const [activeSlug, setActiveSlug] = useState('home');
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);

  const [newTitle, setNewTitle] = useState('');
  const [newCat, setNewCat] = useState('Community');
  const [newBody, setNewBody] = useState('');
  const [newImage, setNewImage] = useState('');
  const [newPinned, setNewPinned] = useState(false);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evLocation, setEvLocation] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evImage, setEvImage] = useState('');
  const [evFeatured, setEvFeatured] = useState(false);

  const load = useCallback(async () => {
    try {
      const [pRes, aRes, eRes] = await Promise.all([
        apiFetch<{ pages: typeof pages }>('/api/owner/pages'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiFetch<{ events: EventItem[] }>('/api/owner/events'),
      ]);
      setPages(pRes.pages);
      setAnnouncements(aRes.announcements);
      setEvents(eRes.events);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load editor.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const currentPage = pages.find((p) => p.slug === activeSlug);
  const updateField = (field: 'title' | 'subtitle' | 'body' | 'image_url', val: string) => {
    setPages((prev) => prev.map((p) => (p.slug === activeSlug ? { ...p, [field]: val } : p)));
  };

  const savePage = async () => {
    if (!currentPage) return;
    try {
      await apiFetch(`/api/owner/pages/${currentPage.slug}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: currentPage.title,
          subtitle: currentPage.subtitle,
          body: currentPage.body,
          imageUrl: currentPage.image_url,
        }),
      });
      notify(`Saved "${currentPage.slug}" page.`, 'success');
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to save page.', 'error');
    }
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          category: newCat,
          body: newBody,
          imageUrl: newImage,
          isPinned: newPinned,
        }),
      });
      setNewTitle('');
      setNewBody('');
      setNewImage('');
      setNewPinned(false);
      notify('Announcement published.', 'success');
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not publish announcement.', 'error');
    }
  };

  const togglePin = async (ann: AnnouncementItem) => {
    try {
      await apiFetch(`/api/owner/announcements/${ann.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned: ann.is_pinned !== 1 }),
      });
      load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update announcement.', 'error');
    }
  };

  const deleteAnnouncement = async (id: number) => {
    try {
      await apiFetch(`/api/owner/announcements/${id}`, { method: 'DELETE' });
      notify('Announcement deleted.', 'success');
      load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to delete announcement.', 'error');
    }
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/events', {
        method: 'POST',
        body: JSON.stringify({
          title: evTitle,
          eventDate: evDate,
          location: evLocation,
          description: evDesc,
          imageUrl: evImage,
          isFeatured: evFeatured,
        }),
      });
      setEvTitle('');
      setEvDate('');
      setEvLocation('');
      setEvDesc('');
      setEvImage('');
      setEvFeatured(false);
      notify('Event added.', 'success');
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not add event.', 'error');
    }
  };

  const toggleEventFeatured = async (ev: EventItem) => {
    try {
      await apiFetch(`/api/owner/events/${ev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFeatured: ev.is_featured !== 1 }),
      });
      load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update event.', 'error');
    }
  };

  const deleteEvent = async (id: number) => {
    try {
      await apiFetch(`/api/owner/events/${id}`, { method: 'DELETE' });
      notify('Event deleted.', 'success');
      load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete event.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Website Editor
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Update homepage headlines, descriptions, banners, and community announcements.
        </p>
      </div>

      {/* Pages Editor */}
      <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Page Content</h2>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09070D] border border-[#261e34]">
            {pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => setActiveSlug(p.slug)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  activeSlug === p.slug ? 'bg-[#181222] text-[#F3EEF9]' : 'text-[#847798]'
                }`}
              >
                {p.slug}
              </button>
            ))}
          </div>
        </div>

        {currentPage && (
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs text-[#847798] mb-1">Heading</label>
              <input
                type="text"
                value={currentPage.title}
                onChange={(e) => updateField('title', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Subtitle</label>
              <input
                type="text"
                value={currentPage.subtitle}
                onChange={(e) => updateField('subtitle', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Body copy</label>
              <textarea
                rows={4}
                value={currentPage.body}
                onChange={(e) => updateField('body', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] resize-none"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Banner image URL (optional)</label>
              <input
                type="text"
                value={currentPage.image_url}
                onChange={(e) => updateField('image_url', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={savePage}
                className="px-5 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer"
              >
                Save {currentPage.slug} Page
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Announcements Manager */}
      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
          Announcements &amp; Community Dispatches
        </h2>

        <form
          onSubmit={createAnnouncement}
          className="p-5 rounded-xl bg-[#110d18] border border-[#261e34] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Announcement title"
              className="sm:col-span-2 px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
            <input
              type="text"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="Category (e.g. Event)"
              className="px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
          </div>
          <textarea
            required
            rows={2}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Write the announcement body…"
            className="w-full px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] resize-none"
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-[#b9adc9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPinned}
                  onChange={(e) => setNewPinned(e.target.checked)}
                  className="accent-[#F472B6]"
                />
                <span>Pin to top</span>
              </label>
              <input
                type="text"
                value={newImage}
                onChange={(e) => setNewImage(e.target.value)}
                placeholder="Optional image URL"
                className="px-3 py-1.5 rounded-lg bg-[#09070D] border border-[#261e34] text-xs text-[#F3EEF9]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Publish</span>
            </button>
          </div>
        </form>

        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {announcements.map((a) => (
            <div key={a.id} className="py-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[#847798]">
                  <span className="text-[#C084FC]">{a.category}</span> · {formatShortDate(a.created_at)}
                  {a.is_pinned === 1 ? ' · Pinned' : ''}
                </p>
                <p className="font-display font-semibold text-[#F3EEF9] mt-0.5">{a.title}</p>
                <p className="text-xs text-[#b9adc9] line-clamp-2 mt-1">{a.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => togglePin(a)}
                  title={a.is_pinned === 1 ? 'Unpin' : 'Pin'}
                  className={`p-2 rounded-lg cursor-pointer ${
                    a.is_pinned === 1 ? 'text-[#F472B6]' : 'text-[#847798] hover:text-[#F3EEF9]'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteAnnouncement(a.id)}
                  title="Delete announcement"
                  className="p-2 rounded-lg text-[#847798] hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Events Manager (Malt) */}
      <div className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
            Events (Managed by Malt)
          </h2>
          <p className="text-xs text-[#847798]">
            Create and feature community events shown on the public homepage.
          </p>
        </div>

        <form
          onSubmit={createEvent}
          className="p-5 rounded-xl bg-[#110d18] border border-[#261e34] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Event title"
              className="px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
            <input
              type="text"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              placeholder="Date & time (e.g. Saturday 19:00 UTC)"
              className="px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
            <input
              type="text"
              value={evLocation}
              onChange={(e) => setEvLocation(e.target.value)}
              placeholder="Location (e.g. Obsidian Arena)"
              className="px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
          </div>
          <textarea
            rows={2}
            value={evDesc}
            onChange={(e) => setEvDesc(e.target.value)}
            placeholder="Event description…"
            className="w-full px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] resize-none"
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-[#b9adc9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={evFeatured}
                  onChange={(e) => setEvFeatured(e.target.checked)}
                  className="accent-[#F472B6]"
                />
                <span>Feature on homepage banner</span>
              </label>
              <input
                type="text"
                value={evImage}
                onChange={(e) => setEvImage(e.target.value)}
                placeholder="Optional image URL"
                className="px-3 py-1.5 rounded-lg bg-[#09070D] border border-[#261e34] text-xs text-[#F3EEF9]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] text-[#09070D] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Event</span>
            </button>
          </div>
        </form>

        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {events.length === 0 ? (
            <p className="py-5 text-sm text-[#847798]">No events created yet.</p>
          ) : (
            events.map((ev) => (
              <div key={ev.id} className="py-4 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-[#847798]">
                    {[ev.event_date, ev.location].filter(Boolean).join(' · ') || 'No date set'}
                    {ev.is_featured === 1 ? ' · Featured' : ''}
                  </p>
                  <p className="font-display font-semibold text-[#F3EEF9] mt-0.5">{ev.title}</p>
                  {ev.description && (
                    <p className="text-xs text-[#b9adc9] line-clamp-2 mt-1">{ev.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleEventFeatured(ev)}
                    title={ev.is_featured === 1 ? 'Unfeature' : 'Feature'}
                    className={`p-2 rounded-lg cursor-pointer ${
                      ev.is_featured === 1 ? 'text-[#F472B6]' : 'text-[#847798] hover:text-[#F3EEF9]'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEvent(ev.id)}
                    title="Delete event"
                    className="p-2 rounded-lg text-[#847798] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function OwnerDiscordSection() {
  const { notify } = useApp();
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [data, setData] = useState<{
    members: {
      id: number;
      username: string;
      display_name: string;
      discord_username: string;
      avatar_url: string;
      status: string;
      roles: RoleSummary[];
    }[];
    applications: {
      id: number;
      reference_code: string;
      username: string;
      discord_username: string;
      status: string;
      created_at: string;
    }[];
  }>({ members: [], applications: [] });

  useEffect(() => {
    apiFetch<typeof data>(`/api/owner/discord?q=${encodeURIComponent(search)}`)
      .then(setData)
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Failed to load Discord list.', 'error'));
  }, [search, notify]);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      notify(`Copied ${text}`, 'success');
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      notify(text, 'info');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Discord Information
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Submitted Discord usernames across members and applications. No Discord OAuth is used.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#847798] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Discord username…"
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
        />
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Members</h2>
        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {data.members.length === 0 ? (
            <p className="py-6 text-sm text-[#847798]">No matching member Discord records.</p>
          ) : (
            data.members.map((m) => (
              <div key={m.id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={m.avatar_url} name={m.display_name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F3EEF9] truncate">{m.display_name}</p>
                    <p className="text-xs text-[#847798]">@{m.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:flex gap-2">
                    {m.roles.slice(0, 2).map((r) => (
                      <RoleTag key={r.id} name={r.name} color={r.color} />
                    ))}
                  </div>
                  <span className="font-mono-tabular text-sm text-[#F472B6]">
                    {m.discord_username || 'Not set'}
                  </span>
                  {m.discord_username && (
                    <button
                      type="button"
                      onClick={() => copy(m.discord_username, `m-${m.id}`)}
                      className="p-1.5 text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
                    >
                      {copiedId === `m-${m.id}` ? <Check className="w-3.5 h-3.5 text-[#F472B6]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Applications</h2>
        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {data.applications.length === 0 ? (
            <p className="py-6 text-sm text-[#847798]">No matching application Discord records.</p>
          ) : (
            data.applications.map((a) => (
              <div key={a.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-[#F3EEF9]">{a.username}</p>
                  <p className="text-xs text-[#847798]">
                    {a.reference_code} · {a.status} · {formatShortDate(a.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[#C084FC]">{a.discord_username}</span>
                  <button
                    type="button"
                    onClick={() => copy(a.discord_username, `a-${a.id}`)}
                    className="p-1.5 text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
                  >
                    {copiedId === `a-${a.id}` ? <Check className="w-3.5 h-3.5 text-[#F472B6]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function OwnerStatisticsSection() {
  const { notify } = useApp();
  const [stats, setStats] = useState<{
    applicationsByStatus: { PENDING: number; APPROVED: number; REJECTED: number };
    membersByStatus: { ACTIVE: number; SUSPENDED: number };
    roleDistribution: { name: string; color: string; count: number }[];
    registrationsTimeline: { day: string; count: number }[];
    applicationsTimeline: { day: string; count: number }[];
    activityTimeline: { day: string; count: number }[];
    logins: { successful: number; failed: number };
  } | null>(null);

  useEffect(() => {
    apiFetch<typeof stats>('/api/owner/statistics')
      .then(setStats)
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Failed to load stats.', 'error'));
  }, [notify]);

  if (!stats) {
    return <div className="h-64 rounded-xl bg-[#110d18] border border-[#261e34]" />;
  }

  const totalApps =
    stats.applicationsByStatus.PENDING +
    stats.applicationsByStatus.APPROVED +
    stats.applicationsByStatus.REJECTED;
  const maxRole = Math.max(1, ...stats.roleDistribution.map((r) => r.count));
  const maxAct = Math.max(1, ...stats.activityTimeline.map((a) => a.count));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">Statistics</h1>
        <p className="mt-1 text-sm text-[#847798]">
          Aggregated registration, membership, application, and activity figures directly from the database.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Application Breakdown</h2>
          <div className="space-y-3">
            {[
              { label: 'Pending', count: stats.applicationsByStatus.PENDING, color: '#F472B6' },
              { label: 'Approved', count: stats.applicationsByStatus.APPROVED, color: '#A855F7' },
              { label: 'Rejected', count: stats.applicationsByStatus.REJECTED, color: '#64748B' },
            ].map((row) => {
              const pct = totalApps > 0 ? Math.round((row.count / totalApps) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#b9adc9]">{row.label}</span>
                    <span className="font-mono-tabular text-[#F3EEF9]">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-sm bg-[#09070D] overflow-hidden">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: row.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Members by Role</h2>
          <div className="space-y-3">
            {stats.roleDistribution.map((r) => (
              <div key={r.name} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <RoleTag name={r.name} color={r.color} />
                  <span className="font-mono-tabular text-[#F3EEF9]">{r.count}</span>
                </div>
                <div className="h-2.5 rounded-sm bg-[#09070D] overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.round((r.count / maxRole) * 100)}%`,
                      backgroundColor: r.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Membership &amp; Auth Summary</h2>
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#09070D] border border-[#261e34]">
              <p className="text-xs text-[#847798]">Active Members</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#F3EEF9]">
                {stats.membersByStatus.ACTIVE}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#09070D] border border-[#261e34]">
              <p className="text-xs text-[#847798]">Suspended</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-rose-400">
                {stats.membersByStatus.SUSPENDED}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#09070D] border border-[#261e34]">
              <p className="text-xs text-[#847798]">Successful Logins</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#C084FC]">
                {stats.logins.successful}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#09070D] border border-[#261e34]">
              <p className="text-xs text-[#847798]">Failed Logins</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#b9adc9]">
                {stats.logins.failed}
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
            Administrative Activity (14 Days)
          </h2>
          {stats.activityTimeline.length === 0 ? (
            <p className="text-sm text-[#847798] py-8">No logged activity yet.</p>
          ) : (
            <div className="flex items-end gap-2 h-36 pt-4">
              {stats.activityTimeline.map((pt) => (
                <div key={pt.day} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                  <div className="w-full flex items-end justify-center h-24">
                    <div
                      title={`${pt.day}: ${pt.count}`}
                      className="w-full max-w-[28px] rounded-t-sm bg-gradient-to-t from-[#A855F7] to-[#F472B6]"
                      style={{ height: `${Math.max(8, Math.round((pt.count / maxAct) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono-tabular text-[#847798] truncate">
                    {pt.day.slice(5)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function OwnerSecuritySection() {
  const { notify } = useApp();
  const [issuedCode, setIssuedCode] = useState<{ username: string; code: string } | null>(null);
  const [data, setData] = useState<{
    sessions: {
      id: number;
      username: string;
      displayName: string;
      ipAddress: string;
      ownerVerified: boolean;
      lastSeenAt: string;
      isCurrent: boolean;
    }[];
    loginLogs: {
      id: number;
      username_attempt: string;
      success: boolean;
      reason: string;
      ip_address: string;
      created_at: string;
    }[];
    resetRequests: {
      id: number;
      user_id: number;
      username: string;
      discord_username: string;
      requested_discord: string;
      request_note: string;
      status: string;
      created_at: string;
    }[];
  }>({ sessions: [], loginLogs: [], resetRequests: [] });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<typeof data>('/api/owner/security');
      setData(res);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load security data.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const revokeSession = async (id: number) => {
    try {
      await apiFetch(`/api/owner/security/sessions/${id}`, { method: 'DELETE' });
      notify('Session revoked.', 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to revoke session.', 'error');
    }
  };

  const revokeOthers = async () => {
    try {
      const res = await apiFetch<{ revoked: number }>('/api/owner/security/sessions/revoke-others', {
        method: 'POST',
      });
      notify(`Revoked ${res.revoked} other session(s).`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to revoke sessions.', 'error');
    }
  };

  const issueReset = async (userId: number, username: string) => {
    try {
      const res = await apiFetch<{ resetCode: string }>(`/api/owner/accounts/${userId}/reset-token`, {
        method: 'POST',
      });
      setIssuedCode({ username, code: res.resetCode });
      notify(`Generated reset code for @${username}.`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not issue reset code.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">Security</h1>
        <p className="mt-1 text-sm text-[#847798]">
          Monitor active sessions, login activity, and password recovery requests.
        </p>
      </div>

      {issuedCode && (
        <div className="p-4 rounded-xl bg-[#181222] border border-[#F472B6]/40 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#F472B6]">One-time reset code for @{issuedCode.username}</p>
            <p className="font-mono-tabular text-lg font-semibold text-[#F3EEF9] select-all">
              {issuedCode.code}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIssuedCode(null)}
            className="text-xs text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sessions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Active Sessions</h2>
          <button
            type="button"
            onClick={revokeOthers}
            className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
          >
            Revoke all others
          </button>
        </div>
        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {data.sessions.map((s) => (
            <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
              <div>
                <p className="text-[#F3EEF9]">
                  {s.displayName}{' '}
                  <span className="text-xs text-[#847798]">
                    (@{s.username}) · {s.ipAddress}
                    {s.isCurrent ? ' · Current' : ''}
                    {s.ownerVerified ? ' · Owner Unlocked' : ''}
                  </span>
                </p>
                <p className="text-xs text-[#847798] font-mono-tabular">
                  Last active {formatDateTime(s.lastSeenAt)}
                </p>
              </div>
              {!s.isCurrent && (
                <button
                  type="button"
                  onClick={() => revokeSession(s.id)}
                  className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Password Recovery Requests */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
          Password Recovery Requests
        </h2>
        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {data.resetRequests.length === 0 ? (
            <p className="py-5 text-sm text-[#847798]">No password recovery requests logged.</p>
          ) : (
            data.resetRequests.map((r) => (
              <div key={r.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div>
                  <p className="text-[#F3EEF9] font-medium">
                    @{r.username}{' '}
                    <span className="text-xs font-normal text-[#847798]">
                      · {r.status} · Supplied Discord: {r.requested_discord || r.discord_username || '—'}
                    </span>
                  </p>
                  {r.request_note && <p className="text-xs text-[#b9adc9] mt-0.5">{r.request_note}</p>}
                </div>
                {r.status === 'REQUESTED' && (
                  <button
                    type="button"
                    onClick={() => issueReset(r.user_id, r.username)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Issue Reset Code
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Login Activity */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Login Activity</h2>
        <div className="overflow-x-auto border border-[#261e34] rounded-xl bg-[#110d18]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#261e34] text-[#847798]">
                <th className="py-2.5 px-4 font-medium">Username</th>
                <th className="py-2.5 px-4 font-medium">Result</th>
                <th className="py-2.5 px-4 font-medium">Reason</th>
                <th className="py-2.5 px-4 font-medium">IP</th>
                <th className="py-2.5 px-4 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#261e34]">
              {data.loginLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 text-[#F3EEF9]">{l.username_attempt}</td>
                  <td className={`py-2.5 px-4 font-medium ${l.success ? 'text-[#C084FC]' : 'text-rose-400'}`}>
                    {l.success ? 'Success' : 'Failed'}
                  </td>
                  <td className="py-2.5 px-4 text-[#b9adc9]">{l.reason}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-[#847798]">{l.ip_address}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-[#847798] text-right">
                    {formatDateTime(l.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function OwnerAuditLogsSection() {
  const { notify } = useApp();
  const [search, setSearch] = useState('');
  const [logs, setLogs] = useState<
    {
      id: number;
      actor_username: string;
      action: string;
      target_type: string;
      target_id: string;
      details: string;
      created_at: string;
    }[]
  >([]);

  useEffect(() => {
    apiFetch<{ logs: typeof logs }>(`/api/owner/audit-logs?q=${encodeURIComponent(search)}`)
      .then((res) => setLogs(res.logs))
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Failed to load logs.', 'error'));
  }, [search, notify]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">Activity Logs</h1>
        <p className="mt-1 text-sm text-[#847798]">
          Permanent record of administrative actions performed by leadership.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#847798] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by owner, action, or details…"
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] text-sm text-[#F3EEF9]"
        />
      </div>

      <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
        {logs.map((l) => (
          <div key={l.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="text-[#F3EEF9]">{l.details}</p>
              <p className="text-xs text-[#847798] mt-0.5">
                Actor: <span className="text-[#C084FC]">{l.actor_username}</span> ·{' '}
                {l.action.replace(/_/g, ' ')}
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-[#847798] shrink-0">
              {formatDateTime(l.created_at)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OwnerSettingsSection() {
  const { notify, refreshSite } = useApp();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [backups, setBackups] = useState<
    { filename: string; sizeBytes: number; createdAt: string }[]
  >([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sRes, bRes] = await Promise.all([
        apiFetch<{ settings: Record<string, string> }>('/api/owner/settings'),
        apiFetch<{ backups: typeof backups }>('/api/owner/backups'),
      ]);
      setSettings(sRes.settings);
      setBackups(bRes.backups);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load settings.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (key: string, val: string) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings }),
      });
      notify('Website settings saved.', 'success');
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const createBackup = async () => {
    try {
      const res = await apiFetch<{ backup: { filename: string } }>('/api/owner/backups', {
        method: 'POST',
      });
      notify(`Backup created: ${res.backup.filename}`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Backup failed.', 'error');
    }
  };

  const deleteBackup = async (filename: string) => {
    try {
      await apiFetch(`/api/owner/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      notify('Backup deleted.', 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete backup.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Website Settings &amp; Backups
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Configure branding, theme colors, registration status, and persistent database backups.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#847798] mb-1">Website name</label>
            <input
              type="text"
              value={settings.site_name || ''}
              onChange={(e) => setField('site_name', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#847798] mb-1">Tagline</label>
            <input
              type="text"
              value={settings.site_tagline || ''}
              onChange={(e) => setField('site_tagline', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#847798] mb-1">Server address</label>
            <input
              type="text"
              value={settings.server_address || ''}
              onChange={(e) => setField('server_address', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm font-mono-tabular text-[#F3EEF9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#847798] mb-1">Minecraft version</label>
            <input
              type="text"
              value={settings.minecraft_version || ''}
              onChange={(e) => setField('minecraft_version', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#847798] mb-2">Theme presets</label>
          <div className="flex flex-wrap gap-2.5">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setField('theme_preset', preset.id);
                  setField('accent_primary', preset.primary);
                  setField('accent_secondary', preset.secondary);
                }}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                  settings.theme_preset === preset.id
                    ? 'bg-[#181222] border-[#A855F7] text-[#F3EEF9]'
                    : 'bg-[#09070D] border-[#261e34] text-[#b9adc9]'
                }`}
              >
                <span className="w-3 h-3 rounded-[2px]" style={{ backgroundColor: preset.primary }} />
                <span className="w-3 h-3 rounded-[2px]" style={{ backgroundColor: preset.secondary }} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#847798] mb-1">Primary accent color</label>
            <input
              type="color"
              value={settings.accent_primary || '#A855F7'}
              onChange={(e) => setField('accent_primary', e.target.value)}
              className="h-10 w-20 rounded bg-transparent border border-[#261e34] cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs text-[#847798] mb-1">Secondary accent color</label>
            <input
              type="color"
              value={settings.accent_secondary || '#F472B6'}
              onChange={(e) => setField('accent_secondary', e.target.value)}
              className="h-10 w-20 rounded bg-transparent border border-[#261e34] cursor-pointer"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#847798] mb-1">Notice banner (optional)</label>
          <input
            type="text"
            value={settings.maintenance_banner || ''}
            onChange={(e) => setField('maintenance_banner', e.target.value)}
            placeholder="Displayed at the top of the public site when set"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
          />
        </div>

        <div className="pt-4 border-t border-[#261e34] space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F3EEF9]">
              Contact &amp; Support Details (Managed by Alan)
            </h2>
            <p className="text-xs text-[#847798]">
              Displayed publicly in the Contact &amp; Support section at the bottom of the homepage.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#847798] mb-1">Support email</label>
              <input
                type="email"
                value={settings.support_email || ''}
                onChange={(e) => setField('support_email', e.target.value)}
                placeholder="support@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Support Discord handle / invite</label>
              <input
                type="text"
                value={settings.support_discord || ''}
                onChange={(e) => setField('support_discord', e.target.value)}
                placeholder="e.g. alan_support or discord.gg/..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Support hours</label>
              <input
                type="text"
                value={settings.support_hours || ''}
                onChange={(e) => setField('support_hours', e.target.value)}
                placeholder="e.g. Daily 14:00–22:00 CET"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#847798] mb-1">Short support note</label>
              <input
                type="text"
                value={settings.support_note || ''}
                onChange={(e) => setField('support_note', e.target.value)}
                placeholder="How members should reach out for help"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
          </div>
        </div>

        <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/5 space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-[#F3EEF9] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.site_paused === 'true'}
              onChange={(e) => setField('site_paused', e.target.checked ? 'true' : 'false')}
              className="accent-rose-500"
            />
            <span>Pause public website</span>
          </label>
          <p className="text-xs text-[#b9adc9]">
            Visitors will see a maintenance screen and member features will be unavailable. Owners can still sign in and use the Owner Panel. Press Save Settings to apply.
          </p>
        </div>

        <div className="flex flex-wrap gap-6 pt-2">
          <label className="flex items-center gap-2 text-sm text-[#b9adc9] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.registration_open !== 'false'}
              onChange={(e) => setField('registration_open', e.target.checked ? 'true' : 'false')}
              className="accent-[#A855F7]"
            />
            <span>Accept new applications</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-[#b9adc9] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.require_discord_visibility_in_directory !== 'false'}
              onChange={(e) =>
                setField('require_discord_visibility_in_directory', e.target.checked ? 'true' : 'false')
              }
              className="accent-[#A855F7]"
            />
            <span>Show Discord usernames inside Member Directory</span>
          </label>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#261e34]">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Database Backups */}
      <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-[#F472B6]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
                Database Backups
              </h2>
              <p className="text-xs text-[#847798]">
                Create persistent JSON snapshots of accounts, roles, applications, content, and audit logs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={createBackup}
            className="px-4 py-2 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] text-[#09070D] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Create Backup Now
          </button>
        </div>

        <div className="divide-y divide-[#261e34] border-t border-[#261e34]">
          {backups.length === 0 ? (
            <p className="py-5 text-sm text-[#847798]">No backups created yet.</p>
          ) : (
            backups.map((b) => (
              <div key={b.filename} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono-tabular text-[#F3EEF9] truncate">{b.filename}</p>
                  <p className="text-[#847798] mt-0.5">
                    {formatBytes(b.sizeBytes)} · {formatDateTime(b.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <a
                    href={`/api/owner/backups/${encodeURIComponent(b.filename)}/download`}
                    className="inline-flex items-center gap-1 text-[#C084FC] hover:text-[#F3EEF9]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => deleteBackup(b.filename)}
                    className="text-[#847798] hover:text-rose-400 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
