import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  disabled?: boolean;
  pullText: string;
  releaseText: string;
  refreshingText: string;
  children: React.ReactNode;
}

const PULL_THRESHOLD = 68;
const MAX_PULL = 112;
const SETTLED_HEIGHT = 56;

const hasScrolledAncestor = (target: EventTarget | null, stopAt: HTMLElement | null): boolean => {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== stopAt && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollable = overflowY === 'auto' || overflowY === 'scroll';
    if (isScrollable && node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 0) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
};

const shouldIgnoreTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('input, textarea, select, [data-no-ptr="true"], .leaflet-container')) {
    return true;
  }
  return false;
};

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  disabled = false,
  pullText,
  releaseText,
  refreshingText,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onRefreshRef = useRef(onRefresh);

  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  disabledRef.current = disabled;
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const resetGesture = () => {
      startYRef.current = null;
      startXRef.current = null;
      pullingRef.current = false;
      pullDistanceRef.current = 0;
      if (!refreshingRef.current) {
        setPullDistance(0);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (disabledRef.current || refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (shouldIgnoreTarget(e.target)) return;
      if (hasScrolledAncestor(e.target, el)) return;

      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      pullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (disabledRef.current || refreshingRef.current) {
        resetGesture();
        return;
      }
      if (startYRef.current === null || startXRef.current === null || e.touches.length !== 1) {
        return;
      }

      const dy = e.touches[0].clientY - startYRef.current;
      const dx = e.touches[0].clientX - startXRef.current;

      if (!pullingRef.current) {
        if (window.scrollY > 2) {
          resetGesture();
          return;
        }
        // Ignore horizontal swipes (e.g. ScrollableTabBar)
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
          resetGesture();
          return;
        }
        if (dy < 6) {
          return;
        }
        pullingRef.current = true;
      }

      if (dy <= 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      e.preventDefault();
      // Smooth rubber-band damping
      const damped = Math.min(MAX_PULL, (dy * 0.52) / (1 + dy * 0.002));
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    };

    const handleTouchEnd = async () => {
      if (!pullingRef.current) {
        resetGesture();
        return;
      }

      const distance = pullDistanceRef.current;
      startYRef.current = null;
      startXRef.current = null;
      pullingRef.current = false;

      if (distance >= PULL_THRESHOLD && !refreshingRef.current && !disabledRef.current) {
        refreshingRef.current = true;
        setRefreshing(true);
        pullDistanceRef.current = SETTLED_HEIGHT;
        setPullDistance(SETTLED_HEIGHT);

        try {
          await Promise.all([
            Promise.resolve(onRefreshRef.current()),
            new Promise((resolve) => window.setTimeout(resolve, 600)),
          ]);
        } catch (err) {
          console.warn('Pull-to-refresh error:', err);
        } finally {
          refreshingRef.current = false;
          setRefreshing(false);
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
      } else {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  const isReady = pullDistance >= PULL_THRESHOLD;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);
  const showIndicator = refreshing || pullDistance > 4;

  return (
    <div ref={containerRef} className="relative flex-1 flex flex-col">
      {/* Pull-to-refresh indicator below sticky header */}
      <div
        aria-live="polite"
        style={{ height: `${showIndicator ? pullDistance : 0}px` }}
        className={`w-full overflow-hidden flex items-center justify-center pointer-events-none select-none ${
          pullingRef.current && !refreshing ? '' : 'transition-[height] duration-200 ease-out'
        }`}
      >
        <div
          style={{
            opacity: refreshing ? 1 : Math.min(1, progress * 1.15),
            transform: `translateY(${refreshing ? 0 : Math.max(-8, (progress - 1) * 10)}px)`,
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm text-xs font-bold text-[#075E54]"
        >
          {refreshing ? (
            <RefreshCw className="w-4 h-4 animate-spin text-[#075E54] shrink-0" />
          ) : (
            <ArrowDown
              style={{ transform: `rotate(${isReady ? 180 : 0}deg)` }}
              className="w-4 h-4 text-[#075E54] transition-transform duration-150 shrink-0"
            />
          )}
          <span className="whitespace-nowrap">
            {refreshing ? refreshingText : isReady ? releaseText : pullText}
          </span>
        </div>
      </div>

      {children}
    </div>
  );
};
