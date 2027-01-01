import { useCallback, useEffect, useState } from 'react';
import { Heart, ImagePlus, Palette, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import { formatShortDate } from '../lib/constants';
import type { FanArtItem } from '../types';
import { Avatar } from './Avatar';
import { VerifyGate } from './VerifyGate';

function resizeImageFile(file: File, maxDim = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function FanArtGallery() {
  const { user, notify, refreshSite } = useApp();
  const [artworks, setArtworks] = useState<FanArtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [lightbox, setLightbox] = useState<FanArtItem | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ artworks: FanArtItem[] }>('/api/fan-art');
      setArtworks(res.artworks);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not load Fan Art.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Please pick a PNG, JPG, GIF, or WebP image.', 'error');
      return;
    }
    try {
      const dataUrl = await resizeImageFile(file);
      if (dataUrl.length > 620_000) {
        notify('That image is still too large. Please pick a smaller file or paste an image link.', 'error');
        return;
      }
      setImageUrl(dataUrl);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not process image.', 'error');
    }
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl.trim()) {
      notify('Upload an image or paste an image URL first.', 'error');
      return;
    }
    setPosting(true);
    try {
      await apiFetch('/api/fan-art', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          imageUrl: imageUrl.trim(),
        }),
      });
      setTitle('');
      setDescription('');
      setImageUrl('');
      setShowModal(false);
      notify('Fan Art posted to the gallery!', 'success');
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not post Fan Art.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (item: FanArtItem) => {
    try {
      const res = await apiFetch<{ likedByMe: boolean; likeCount: number }>(
        `/api/fan-art/${item.id}/like`,
        { method: 'POST' }
      );
      setArtworks((prev) =>
        prev.map((a) =>
          a.id === item.id ? { ...a, likedByMe: res.likedByMe, likeCount: res.likeCount } : a
        )
      );
      if (lightbox?.id === item.id) {
        setLightbox({ ...lightbox, likedByMe: res.likedByMe, likeCount: res.likeCount });
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not like artwork.', 'error');
    }
  };

  const handleDelete = async (item: FanArtItem) => {
    try {
      await apiFetch(`/api/fan-art/${item.id}`, { method: 'DELETE' });
      setArtworks((prev) => prev.filter((a) => a.id !== item.id));
      if (lightbox?.id === item.id) setLightbox(null);
      notify('Fan Art removed.', 'success');
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete artwork.', 'error');
    }
  };

  if (user && !user.isVerified) {
    return <VerifyGate onVerified={load} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#847798]">Member Area / Showcase</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">Fan Art Gallery</h1>
          <p className="mt-1 text-sm text-[#847798]">
            Share your Malt&apos;s Army drawings, Minecraft renders, skins, and voxel builds with the community.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] text-[#09070D] text-sm font-semibold transition-colors cursor-pointer"
        >
          <ImagePlus className="w-4 h-4" />
          <span>Post Fan Art</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="aspect-[4/3] rounded-xl bg-[#110d18] border border-[#261e34]" />
          ))}
        </div>
      ) : artworks.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-[#110d18] border border-[#261e34] space-y-3">
          <Palette className="w-8 h-8 text-[#C084FC] mx-auto" />
          <p className="font-display font-semibold text-[#F3EEF9]">No Fan Art posted yet</p>
          <p className="text-sm text-[#847798]">Be the first member to showcase your art in Malt&apos;s Army!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {artworks.map((item) => {
            const canDelete = Boolean(
              user && (user.id === item.userId || user.isOwner || user.canModerate)
            );
            return (
              <article
                key={item.id}
                className="group rounded-xl overflow-hidden bg-[#110d18] border border-[#261e34] hover:border-[#A855F7]/50 transition-colors flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setLightbox(item)}
                  className="aspect-[4/3] w-full overflow-hidden bg-[#09070D] cursor-pointer"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-[#F3EEF9] truncate">{item.title}</h2>
                    {item.description && (
                      <p className="mt-1 text-xs text-[#b9adc9] line-clamp-2">{item.description}</p>
                    )}
                  </div>
                  <div className="pt-3 border-t border-[#261e34] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={item.avatarUrl} name={item.displayName} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#F3EEF9] truncate">{item.displayName}</p>
                        <p className="text-[11px] font-mono-tabular text-[#847798]">
                          {formatShortDate(item.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLike(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                          item.likedByMe
                            ? 'bg-[#F472B6]/15 border-[#F472B6]/40 text-[#F472B6]'
                            : 'bg-[#09070D] border-[#261e34] text-[#847798] hover:text-[#F472B6]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${item.likedByMe ? 'fill-[#F472B6]' : ''}`} />
                        <span className="font-mono-tabular">{item.likeCount}</span>
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          aria-label="Delete Fan Art"
                          className="p-1.5 rounded-lg text-[#847798] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Upload / Post Fan Art Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[#F3EEF9]">Post Fan Art</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePost} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#F3EEF9] mb-1">Artwork title *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Obsidian Castle Sketch"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#F3EEF9]">
                  Upload image or paste image URL *
                </label>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-xs font-medium text-[#F3EEF9] cursor-pointer">
                  <Upload className="w-4 h-4 text-[#C084FC]" />
                  <span>Choose Image File</span>
                  <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
                </label>
                <input
                  type="url"
                  value={imageUrl.startsWith('data:') ? '' : imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Or paste an https:// image link"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-56 object-contain rounded-lg bg-[#09070D] border border-[#261e34]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#F3EEF9] mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell the community how you made it!"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={posting}
                className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {posting ? 'Publishing…' : 'Publish Fan Art'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-xl bg-[#110d18] border border-[#2f2441] overflow-hidden"
          >
            <div className="bg-[#09070D] max-h-[68vh] flex items-center justify-center">
              <img
                src={lightbox.imageUrl}
                alt={lightbox.title}
                referrerPolicy="no-referrer"
                className="max-h-[68vh] w-auto object-contain"
              />
            </div>
            <div className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-xl font-bold text-[#F3EEF9]">{lightbox.title}</h3>
                <p className="text-xs text-[#847798] mt-0.5">
                  By {lightbox.displayName} (@{lightbox.username}) · {formatShortDate(lightbox.createdAt)}
                </p>
                {lightbox.description && (
                  <p className="mt-2 text-sm text-[#b9adc9]">{lightbox.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleLike(lightbox)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    lightbox.likedByMe
                      ? 'bg-[#F472B6]/15 border-[#F472B6]/40 text-[#F472B6]'
                      : 'bg-[#181222] border-[#392c4e] text-[#F3EEF9]'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${lightbox.likedByMe ? 'fill-[#F472B6]' : ''}`} />
                  <span>{lightbox.likeCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="px-3 py-1.5 rounded-lg border border-[#392c4e] text-xs text-[#b9adc9] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
