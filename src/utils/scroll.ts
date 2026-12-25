/**
 * Immediately resets window & document scroll position to the very top.
 * Uses instant scrolling so entering a new page/view always starts cleanly at the top.
 */
export function scrollToTopInstant(): void {
  if (typeof window === 'undefined') return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  } catch {
    window.scrollTo(0, 0);
  }
  if (typeof document !== 'undefined') {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }
}

/**
 * Restores a previously saved vertical scroll position instantly,
 * retrying briefly in case newly mounted content finishes laying out after the first frame.
 * Returns a cleanup function so rapid navigation cancels any pending retry.
 */
export function restoreScrollPosition(targetY: number): () => void {
  if (typeof window === 'undefined') return () => {};
  const y = Math.max(0, Math.round(targetY || 0));

  const apply = () => {
    try {
      window.scrollTo({ top: y, left: 0, behavior: 'auto' });
    } catch {
      window.scrollTo(0, y);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = y;
      document.body.scrollTop = y;
    }
  };

  apply();
  const raf1 = window.requestAnimationFrame(apply);
  const timer1 = window.setTimeout(apply, 60);
  const timer2 = window.setTimeout(apply, 160);

  return () => {
    window.cancelAnimationFrame(raf1);
    window.clearTimeout(timer1);
    window.clearTimeout(timer2);
  };
}
