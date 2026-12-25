import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface ScrollableTabBarProps {
  children: React.ReactNode;
  className?: string;
  showHint?: boolean;
  fadeColor?: string;
}

/**
 * Horizontal scrollable tab/filter strip with visible left/right arrow buttons,
 * edge fade masks, and a quiet swipe hint whenever additional items sit off-screen.
 */
export const ScrollableTabBar: React.FC<ScrollableTabBarProps> = ({
  children,
  className = '',
  showHint = true,
  fadeColor = '#F6F8F7',
}) => {
  const { tr } = useLanguage();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollState();
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', updateScrollState);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(el);
    }

    const timer = window.setTimeout(updateScrollState, 120);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
      window.clearTimeout(timer);
    };
  }, [updateScrollState, children]);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(160, Math.round(el.clientWidth * 0.65));
    el.scrollBy({
      left: direction === 'right' ? distance : -distance,
      behavior: 'smooth',
    });
  };

  const isScrollable = canScrollLeft || canScrollRight;

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="relative flex items-center">
        {canScrollLeft && (
          <div
            className="absolute left-0 top-0 bottom-0 z-10 flex items-center pr-5 pointer-events-none"
            style={{
              background: `linear-gradient(to right, ${fadeColor} 45%, transparent 100%)`,
            }}
          >
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              aria-label={tr('বামে স্লাইড করুন', 'Scroll left')}
              className="pointer-events-auto w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md text-[#075E54] flex items-center justify-center active:scale-95 transition-transform"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}

        <div
          ref={scrollRef}
          className={`flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-0.5 ${
            canScrollLeft ? 'pl-9' : ''
          } ${canScrollRight ? 'pr-9' : ''} w-full`}
        >
          {children}
        </div>

        {canScrollRight && (
          <div
            className="absolute right-0 top-0 bottom-0 z-10 flex items-center justify-end pl-5 pointer-events-none"
            style={{
              background: `linear-gradient(to left, ${fadeColor} 45%, transparent 100%)`,
            }}
          >
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              aria-label={tr('ডানে আরও দেখুন', 'Scroll right for more')}
              className="pointer-events-auto w-8 h-8 rounded-full bg-white border border-[#075E54]/30 shadow-md text-[#075E54] flex items-center justify-center active:scale-95 transition-transform"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {showHint && isScrollable && (
        <div className="flex items-center justify-end gap-1 px-1 text-[11px] font-medium text-[#54656F] select-none">
          {canScrollLeft && <ChevronLeft className="w-3 h-3 text-[#075E54]" />}
          <span>
            {canScrollRight && canScrollLeft
              ? tr('পাশে স্লাইড করে আরও দেখুন', 'Swipe sideways for more')
              : canScrollRight
              ? tr('আরও দেখতে বামে স্লাইড করুন', 'Swipe left for more')
              : tr('আগেরগুলো দেখতে ডানে স্লাইড করুন', 'Swipe right for previous')}
          </span>
          {canScrollRight && <ChevronRight className="w-3 h-3 text-[#075E54]" />}
        </div>
      )}
    </div>
  );
};
