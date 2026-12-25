import { startTransition, useEffect, useMemo, useState } from 'react';

/**
 * Progressively renders large tables/lists in non-blocking batches after first paint.
 * Frame 1 immediately displays `initialCount` rows (< 16ms), then seamlessly
 * expands to all items over 1-3 idle/animation frames so users retain the full
 * continuous list without route-switching freezes.
 */
export function useProgressiveSlice<T>(
  items: readonly T[],
  options: { initialCount?: number; chunkSize?: number } = {}
): readonly T[] {
  const initialCount = options.initialCount ?? 50;
  const chunkSize = options.chunkSize ?? 180;

  const [limitCount, setLimitCount] = useState<number>(() => initialCount);

  useEffect(() => {
    if (items.length <= limitCount) return;

    let cancelled = false;
    const rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      startTransition(() => {
        setLimitCount((prev) => Math.min(items.length, Math.max(prev, initialCount) + chunkSize));
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [items.length, limitCount, initialCount, chunkSize]);

  return useMemo(() => {
    if (items.length <= limitCount) return items;
    return items.slice(0, limitCount);
  }, [items, limitCount]);
}
