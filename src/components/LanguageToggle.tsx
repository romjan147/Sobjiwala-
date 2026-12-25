import React from 'react';
import { useLanguage } from '../context/LanguageContext';

interface LanguageToggleProps {
  variant?: 'header' | 'light';
  className?: string;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { lang, toggleLang } = useLanguage();
  const isHeader = variant === 'header';
  const isEn = lang === 'en';

  return (
    <button
      type="button"
      onClick={toggleLang}
      role="switch"
      aria-checked={isEn}
      aria-label={isEn ? 'বাংলায় পরিবর্তন করুন' : 'Switch to English'}
      title={isEn ? 'বাংলায় পরিবর্তন করুন' : 'Switch to English'}
      className={`relative inline-flex items-center w-[52px] h-[26px] p-[2px] rounded-full border shrink-0 transition-colors active:scale-95 ${
        isHeader
          ? 'bg-white/15 hover:bg-white/25 border-white/30'
          : 'bg-slate-200/80 hover:bg-slate-200 border-slate-300'
      } ${className}`}
    >
      {/* Background labels */}
      <span
        aria-hidden="true"
        className={`w-1/2 text-center text-[9px] font-bold leading-none select-none transition-opacity ${
          isHeader ? 'text-white/75' : 'text-slate-500'
        } ${!isEn ? 'opacity-0' : 'opacity-100'}`}
      >
        বা
      </span>
      <span
        aria-hidden="true"
        className={`w-1/2 text-center text-[9px] font-bold leading-none select-none transition-opacity ${
          isHeader ? 'text-white/75' : 'text-slate-500'
        } ${isEn ? 'opacity-0' : 'opacity-100'}`}
      >
        EN
      </span>

      {/* Sliding active thumb */}
      <span
        className={`absolute top-[2px] left-[2px] w-[22px] h-[20px] rounded-full shadow-sm flex items-center justify-center text-[9.5px] font-extrabold leading-none transition-transform duration-200 ${
          isEn ? 'translate-x-[24px]' : 'translate-x-0'
        } ${
          isHeader
            ? 'bg-white text-[#075E54]'
            : 'bg-[#075E54] text-white'
        }`}
      >
        {isEn ? 'EN' : 'বা'}
      </span>
    </button>
  );
};
