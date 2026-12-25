import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useLanguage } from '../context/LanguageContext';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { tr } = useLanguage();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-lg border border-amber-400/50 whitespace-nowrap"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{tr('ইন্টারনেট নেই — অফলাইন মোডে চলছে', 'No internet — running offline')}</span>
    </div>
  );
};
