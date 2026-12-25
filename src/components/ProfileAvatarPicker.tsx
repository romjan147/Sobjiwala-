import React, { useRef, useState } from 'react';
import { Camera, Loader2, Truck, User as UserIcon } from 'lucide-react';
import { compressImageToDataUrl } from '../utils/bengali';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';

interface ProfileAvatarPickerProps {
  fallbackIcon?: 'user' | 'rider';
  size?: 'md' | 'lg';
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ProfileAvatarPicker: React.FC<ProfileAvatarPickerProps> = ({
  fallbackIcon = 'user',
  size = 'lg',
  onToast,
}) => {
  const { profile, updateOwnAvatar } = useAuth();
  const { tr } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const avatarUrl = profile?.avatarUrl || '';
  const sizeClass = size === 'lg' ? 'w-16 h-16 sm:w-20 sm:h-20' : 'w-14 h-14';
  const Fallback = fallbackIcon === 'rider' ? Truck : UserIcon;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onToast(
        tr('অনুগ্রহ করে একটি সঠিক ছবির ফাইল নির্বাচন করুন।', 'Please select a valid image file.'),
        'error'
      );
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      onToast(
        tr('ছবিটি অনেক বড় (সর্বোচ্চ ১২ MB)। ছোট ছবি বাছুন।', 'Image is too large (max 12 MB). Please pick a smaller photo.'),
        'error'
      );
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 280, 280, 0.74);
      const { syncedToDb } = await updateOwnAvatar(dataUrl);
      if (syncedToDb) {
        onToast(tr('প্রোফাইল ছবি সেভ হয়েছে!', 'Profile photo updated!'), 'success');
      } else {
        onToast(
          tr(
            'প্রোফাইল ছবি এই ডিভাইসে সেভ হয়েছে। সব ডিভাইসে সিঙ্ক করতে Supabase-এ avatar_url কলাম যোগ করুন।',
            'Profile photo saved on this device. Add avatar_url column in Supabase for cross-device sync.'
          ),
          'info'
        );
      }
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('ছবি সেভ করা যায়নি।', 'Could not save profile photo.'),
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3.5 min-w-0">
      <div className="relative shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-label={avatarUrl ? tr('প্রোফাইল ছবি বদলান', 'Change profile photo') : tr('প্রোফাইল ছবি যোগ করুন', 'Add profile photo')}
          className={`${sizeClass} rounded-2xl overflow-hidden bg-[#E8F5E9] text-[#075E54] border-2 border-[#128C7E]/25 flex items-center justify-center shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60`}
        >
          {busy ? (
            <Loader2 className="w-6 h-6 animate-spin text-[#075E54]" />
          ) : avatarUrl ? (
            <img
              src={avatarUrl}
              alt={profile?.name || tr('প্রোফাইল ছবি', 'Profile photo')}
              className="w-full h-full object-cover"
            />
          ) : (
            <Fallback className="w-7 h-7 sm:w-8 sm:h-8" />
          )}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-label={tr('ছবি আপলোড করুন', 'Upload photo')}
          className="absolute -bottom-1 -right-1 w-7 h-7 rounded-xl bg-[#075E54] hover:bg-[#064e46] text-white border-2 border-white shadow flex items-center justify-center disabled:opacity-60"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-[#111B21] truncate leading-snug">
            {profile?.name || (fallbackIcon === 'rider' ? tr('ডেলিভারি রাইডার', 'Delivery Rider') : tr('কাস্টমার', 'Customer'))}
          </h3>
          <p className="text-xs sm:text-sm text-[#54656F] truncate">
            {profile?.phone || profile?.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="min-h-[34px] px-3.5 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <Camera className="w-3.5 h-3.5" />
            {avatarUrl ? tr('পরিবর্তন করুন', 'Change Photo') : tr('ছবি যোগ করুন', 'Add Photo')}
          </button>
        </div>
      </div>
    </div>
  );
};
