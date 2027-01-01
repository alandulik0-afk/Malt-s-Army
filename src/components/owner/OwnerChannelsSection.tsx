import { useCallback, useEffect, useState } from 'react';
import { Hash, Lock, Plus, Radio, Trash2, Volume2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, ApiError } from '../../lib/api';
import type { ChannelItem } from '../../types';

export function OwnerChannelsSection() {
  const { notify } = useApp();
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [type, setType] = useState<'text' | 'voice'>('text');
  const [description, setDescription] = useState('');
  const [modOnly, setModOnly] = useState(false);
  const [ownerOnlyOpen, setOwnerOnlyOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ channels: ChannelItem[] }>('/api/owner/channels');
      setChannels(res.channels);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not load channels.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await apiFetch('/api/owner/channels', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          type,
          description: description.trim(),
          modOnly,
          ownerOnlyOpen: type === 'voice' ? ownerOnlyOpen : false,
        }),
      });
      setName('');
      setDescription('');
      setModOnly(false);
      setOwnerOnlyOpen(false);
      notify(`Created ${type} channel "${name.trim()}". It is now live for members!`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not create channel.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (ch: ChannelItem, field: 'modOnly' | 'isOpen' | 'ownerOnlyOpen') => {
    try {
      await apiFetch(`/api/owner/channels/${ch.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !ch[field] }),
      });
      notify(`Updated "${ch.name}".`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update channel.', 'error');
    }
  };

  const handleDelete = async (ch: ChannelItem) => {
    try {
      await apiFetch(`/api/owner/channels/${ch.id}`, { method: 'DELETE' });
      notify(`Deleted channel "${ch.name}".`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete channel.', 'error');
    }
  };

  const textChannels = channels.filter((c) => c.type === 'text');
  const voiceChannels = channels.filter((c) => c.type === 'voice');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Channel Management
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Malt &amp; Alan can create new text and voice channels here. Changes appear live for all connected members instantly.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F3EEF9]">
          <Plus className="w-4 h-4 text-[#F472B6]" />
          <span>Add New Channel</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#F3EEF9] mb-1">Channel name *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === 'text' ? 'e.g. memes, builds, suggestions' : 'e.g. Gaming Lounge, Chill VC'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#F3EEF9] mb-1">Channel type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value === 'voice' ? 'voice' : 'text')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
            >
              <option value="text">Text Channel (#)</option>
              <option value="voice">Voice / Video Room</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#F3EEF9] mb-1">Description (optional)</label>
          <input
            type="text"
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this channel for?"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-[#b9adc9]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={modOnly}
              onChange={(e) => setModOnly(e.target.checked)}
              className="accent-[#F472B6]"
            />
            <span>Staff only (Mods, Admins &amp; Owners)</span>
          </label>
          {type === 'voice' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={ownerOnlyOpen}
                onChange={(e) => setOwnerOnlyOpen(e.target.checked)}
                className="accent-[#A855F7]"
              />
              <span>Stage mode (closed until Alan/Malt open it)</span>
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? 'Creating…' : 'Create Channel'}</span>
        </button>
      </form>

      {loading ? (
        <p className="text-sm text-[#847798]">Loading channels…</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
              Text Channels ({textChannels.length})
            </h2>
            <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
              {textChannels.map((ch) => (
                <div key={ch.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {ch.modOnly ? (
                        <Lock className="w-4 h-4 text-[#F472B6] shrink-0" />
                      ) : (
                        <Hash className="w-4 h-4 text-[#C084FC] shrink-0" />
                      )}
                      <span className="text-sm font-semibold text-[#F3EEF9] truncate">{ch.name}</span>
                      {ch.modOnly && <span className="text-[11px] text-[#F472B6]">Staff</span>}
                      {ch.isSystem && <span className="text-[11px] text-[#847798]">Default</span>}
                    </div>
                    {ch.description && (
                      <p className="mt-0.5 text-xs text-[#847798] truncate">{ch.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!(ch.isSystem && ch.slug === 'mod-chat') && (
                      <button
                        type="button"
                        onClick={() => handleToggle(ch, 'modOnly')}
                        className="px-2.5 py-1 rounded border border-[#392c4e] text-[11px] text-[#b9adc9] hover:text-[#F3EEF9] cursor-pointer"
                      >
                        {ch.modOnly ? 'Make Public' : 'Staff Only'}
                      </button>
                    )}
                    {!ch.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDelete(ch)}
                        aria-label={`Delete ${ch.name}`}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
              Voice &amp; Stage Channels ({voiceChannels.length})
            </h2>
            <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
              {voiceChannels.map((ch) => (
                <div key={ch.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {ch.ownerOnlyOpen ? (
                        <Radio
                          className={`w-4 h-4 shrink-0 ${ch.isOpen ? 'text-emerald-400' : 'text-[#847798]'}`}
                        />
                      ) : ch.modOnly ? (
                        <Lock className="w-4 h-4 text-[#F472B6] shrink-0" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#C084FC] shrink-0" />
                      )}
                      <span className="text-sm font-semibold text-[#F3EEF9] truncate">{ch.name}</span>
                      {ch.modOnly && <span className="text-[11px] text-[#F472B6]">Staff</span>}
                      {ch.ownerOnlyOpen && (
                        <span className={`text-[11px] ${ch.isOpen ? 'text-emerald-400' : 'text-[#847798]'}`}>
                          {ch.isOpen ? 'Open' : 'Closed'}
                        </span>
                      )}
                    </div>
                    {ch.description && (
                      <p className="mt-0.5 text-xs text-[#847798] truncate">{ch.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ch.ownerOnlyOpen && (
                      <button
                        type="button"
                        onClick={() => handleToggle(ch, 'isOpen')}
                        className="px-2.5 py-1 rounded border border-[#392c4e] text-[11px] text-[#F472B6] hover:bg-[#181222] cursor-pointer"
                      >
                        {ch.isOpen ? 'Close' : 'Open'}
                      </button>
                    )}
                    {!ch.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDelete(ch)}
                        aria-label={`Delete ${ch.name}`}
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
