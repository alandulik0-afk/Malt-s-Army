import { useRef, useState } from 'react';
import { Upload, Link2 } from 'lucide-react';
import { AVATAR_PRESETS } from '../lib/constants';
import { readAndResizeImageFile } from '../lib/imageUtils';
import { Avatar } from './Avatar';

interface AvatarPickerProps {
  value: string;
  onChange: (nextUrl: string) => void;
  nameForFallback: string;
  label?: string;
}

export function AvatarPicker({
  value,
  onChange,
  nameForFallback,
  label = 'Profile picture',
}: AvatarPickerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const dataUrl = await readAndResizeImageFile(file, 256, 0.85);
      onChange(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-medium text-[#F3EEF9]">{label}</label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C084FC] hover:text-[#F472B6] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Processing…' : 'Upload'}</span>
          </button>
          <span className="text-[#392c4e]" aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => setShowUrlInput((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b9adc9] hover:text-[#F3EEF9] transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Image URL</span>
          </button>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex items-center gap-4">
        <Avatar src={value} name={nameForFallback || 'MA'} size="lg" />
        <div className="flex-1 min-w-0">
          <p className="text-xs text-[#847798] mb-2">Choose a realm preset or upload your own portrait:</p>
          <div className="flex items-center gap-2 flex-wrap">
            {AVATAR_PRESETS.map((preset) => {
              const selected = value === preset.url;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  onClick={() => {
                    onChange(preset.url);
                    setUploadError('');
                  }}
                  className={`p-0.5 rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#F472B6] bg-[#F472B6]/15'
                      : 'border-[#261e34] hover:border-[#392c4e]'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-[4px] object-cover block"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {showUrlInput && (
        <input
          type="url"
          value={value.startsWith('data:') ? '' : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://example.com/your-avatar.png"
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d0a13] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
        />
      )}

      {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
    </div>
  );
}
