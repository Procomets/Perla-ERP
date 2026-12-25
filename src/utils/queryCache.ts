/**
 * Shared In-Memory Query Cache, In-Flight Request Coalescer,
 * and Non-Blocking Deferred LocalStorage Writer.
 *
 * Eliminates redundant Firestore reads and synchronous MB-scale
 * JSON.stringify main-thread stalls across ERP module transitions.
 */

interface CacheEntry<T = unknown> {
  data: T;
  timestamp: number;
  version: number;
}

class QueryCacheManager {
  private cache = new Map<string, CacheEntry>();
  private inFlight = new Map<string, Promise<unknown>>();
  private versions = new Map<string, number>();
  private pendingStorageWrites = new Map<string, { data: unknown; raw?: string }>();
  private storageFlushScheduled = false;
  private flushTimerId: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const flushNow = () => this.flushPendingStorageWrites();
      window.addEventListener('pagehide', flushNow);
      window.addEventListener('beforeunload', flushNow);
    }
  }

  private getVersion(key: string): number {
    return this.versions.get(key) ?? 0;
  }

  private bumpVersion(key: string): number {
    const next = this.getVersion(key) + 1;
    this.versions.set(key, next);
    return next;
  }

  /**
   * Synchronously read warm in-memory cached data if still within TTL.
   */
  getCachedSync<T>(key: string, ttlMs: number = 45_000): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (ttlMs > 0 && Date.now() - entry.timestamp > ttlMs) {
      return null;
    }
    return entry.data as T;
  }

  /**
   * Synchronously read cached data even if stale (for optimistic SWR UI init).
   */
  getStaleSync<T>(key: string): T | null {
    const entry = this.cache.get(key);
    return entry ? (entry.data as T) : null;
  }

  /**
   * Write a value directly into the memory cache (bumping version so
   * stale in-flight fetches cannot overwrite it).
   */
  setCached<T>(key: string, data: T): void {
    const version = this.bumpVersion(key);
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      version
    });
  }

  /**
   * Return cached data if fresh, coalesce duplicate concurrent fetches,
   * or execute `fetcher` and cache the result safely.
   */
  async getOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: { ttlMs?: number; forceRefresh?: boolean } = {}
  ): Promise<T> {
    const ttlMs = options.ttlMs ?? 45_000;
    const forceRefresh = options.forceRefresh ?? false;

    if (!forceRefresh) {
      const hit = this.getCachedSync<T>(key, ttlMs);
      if (hit !== null) {
        return hit;
      }
      const existingFlight = this.inFlight.get(key);
      if (existingFlight) {
        return existingFlight as Promise<T>;
      }
    }

    const capturedVersion = this.getVersion(key);
    const promise = fetcher()
      .then((result) => {
        // Only store if the cache key was NOT mutated/invalidated while fetching
        if (this.getVersion(key) === capturedVersion) {
          this.cache.set(key, {
            data: result,
            timestamp: Date.now(),
            version: capturedVersion
          });
        }
        return result;
      })
      .finally(() => {
        if (this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Invalidate a single cache key or all keys starting with a prefix.
   * Also drops any matching in-flight handles and increments versions
   * so mutations are never overwritten by an older in-flight response.
   */
  invalidate(keyOrPrefix: string): void {
    for (const key of Array.from(this.cache.keys())) {
      if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
        this.cache.delete(key);
        this.bumpVersion(key);
      }
    }
    for (const key of Array.from(this.inFlight.keys())) {
      if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
        this.inFlight.delete(key);
        this.bumpVersion(key);
      }
    }
    // Also bump the prefix itself in case no cache entry existed yet while a fetch is tracked under it
    this.bumpVersion(keyOrPrefix);
  }

  /**
   * Invalidate multiple cache prefixes/keys at once.
   */
  invalidateMany(prefixes: string[]): void {
    prefixes.forEach((p) => this.invalidate(p));
  }

  /**
   * Clear entire in-memory cache (e.g., on auth user switch or demo toggle).
   */
  clearAll(): void {
    for (const key of this.cache.keys()) {
      this.bumpVersion(key);
    }
    this.cache.clear();
    this.inFlight.clear();
  }

  /**
   * Schedule non-blocking JSON serialization + localStorage write on idle frames.
   * Prevents multi-megabyte synchronous JSON.stringify UI freezes during navigation.
   */
  scheduleStorageWrite(key: string, data: unknown, rawString?: string): void {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    this.pendingStorageWrites.set(key, { data, raw: rawString });
    if (this.storageFlushScheduled) return;
    this.storageFlushScheduled = true;

    const runFlush = () => {
      this.storageFlushScheduled = false;
      this.flushTimerId = null;
      this.flushPendingStorageWrites();
    };

    if (typeof (window as any).requestIdleCallback === 'function') {
      this.flushTimerId = (window as any).requestIdleCallback(runFlush, { timeout: 600 });
    } else {
      this.flushTimerId = window.setTimeout(runFlush, 120);
    }
  }

  flushPendingStorageWrites(): void {
    if (this.flushTimerId !== null && typeof window !== 'undefined') {
      try {
        if (typeof (window as any).cancelIdleCallback === 'function') {
          (window as any).cancelIdleCallback(this.flushTimerId);
        } else {
          window.clearTimeout(this.flushTimerId);
        }
      } catch {
        // ignore
      }
      this.flushTimerId = null;
    }
    this.storageFlushScheduled = false;

    if (this.pendingStorageWrites.size === 0) return;
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      this.pendingStorageWrites.clear();
      return;
    }

    const entries = Array.from(this.pendingStorageWrites.entries());
    this.pendingStorageWrites.clear();

    for (const [key, entry] of entries) {
      try {
        const serialized = entry.raw !== undefined ? entry.raw : JSON.stringify(entry.data);
        window.localStorage.setItem(key, serialized);
      } catch {
        // ignore quota or serialization issues
      }
    }
  }
}

export const queryCache = new QueryCacheManager();
