const IP_WINDOW_MS = 60_000; // 1 minute
const IP_MAX_REQUESTS = 20;

const LOCKOUT_WINDOW_MS = 15 * 60_000; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;

const PRUNE_INTERVAL_MS = 5 * 60_000;
const MAX_STORE_ENTRIES = 1_000;

interface RateLimitStore {
  ipRequests: Map<string, number[]>;
  failedAttempts: Map<string, number[]>;
  lastPrunedAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __gymflowRateLimitStore?: RateLimitStore;
};

function getStore(): RateLimitStore {
  if (!globalForRateLimit.__gymflowRateLimitStore) {
    globalForRateLimit.__gymflowRateLimitStore = {
      ipRequests: new Map(),
      failedAttempts: new Map(),
      lastPrunedAt: Date.now(),
    };
  }
  return globalForRateLimit.__gymflowRateLimitStore;
}

function pruneTimestamps(
  timestamps: number[],
  windowMs: number,
  now: number
): number[] {
  const cutoff = now - windowMs;
  let firstValidIdx = 0;
  while (
    firstValidIdx < timestamps.length &&
    timestamps[firstValidIdx] <= cutoff
  ) {
    firstValidIdx++;
  }
  return firstValidIdx === 0 ? timestamps : timestamps.slice(firstValidIdx);
}

function pruneStoreIfNeeded(store: RateLimitStore, now: number): void {
  const totalSize = store.ipRequests.size + store.failedAttempts.size;
  if (
    now - store.lastPrunedAt < PRUNE_INTERVAL_MS &&
    totalSize < MAX_STORE_ENTRIES
  ) {
    return;
  }

  for (const [key, list] of store.ipRequests.entries()) {
    const active = pruneTimestamps(list, IP_WINDOW_MS, now);
    if (active.length === 0) {
      store.ipRequests.delete(key);
    } else {
      store.ipRequests.set(key, active);
    }
  }

  for (const [key, list] of store.failedAttempts.entries()) {
    const active = pruneTimestamps(list, LOCKOUT_WINDOW_MS, now);
    if (active.length === 0) {
      store.failedAttempts.delete(key);
    } else {
      store.failedAttempts.set(key, active);
    }
  }

  store.lastPrunedAt = now;
}

function makeAccountKey(ip: string, normalizedIdentifier: string): string {
  return `${ip}::${normalizedIdentifier}`;
}

/**
 * Extracts the client IP address from trusted proxy headers first
 * (`x-vercel-forwarded-for`, `x-real-ip`), falling back to `x-forwarded-for`.
 */
export function getClientIp(headers: Headers): string {
  const vercelForwardedFor = headers.get("x-vercel-forwarded-for");
  if (vercelForwardedFor) {
    const first = vercelForwardedFor.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  return "unknown";
}

export type LoginRateLimitResult =
  | { allowed: true }
  | {
      allowed: false;
      retryAfterSeconds: number;
      reason: "IP_RATE_LIMIT" | "ACCOUNT_LOCKOUT";
      error: string;
    };

/**
 * Sliding-window check for login endpoint:
 * - Max 20 login requests / minute / IP
 * - Max 5 failed login attempts / 15 minutes / (IP, identifier)
 */
export function checkLoginRateLimit(
  ip: string,
  normalizedIdentifier: string,
  now: number = Date.now()
): LoginRateLimitResult {
  const store = getStore();
  pruneStoreIfNeeded(store, now);

  // 1. Check IP request rate limit
  const recentIpHits = pruneTimestamps(
    store.ipRequests.get(ip) ?? [],
    IP_WINDOW_MS,
    now
  );

  if (recentIpHits.length >= IP_MAX_REQUESTS) {
    store.ipRequests.set(ip, recentIpHits);
    const oldest = recentIpHits[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + IP_WINDOW_MS - now) / 1000)
    );
    return {
      allowed: false,
      retryAfterSeconds,
      reason: "IP_RATE_LIMIT",
      error: "Too many login attempts. Please wait before trying again.",
    };
  }

  recentIpHits.push(now);
  store.ipRequests.set(ip, recentIpHits);

  // 2. Check (ip, identifier) failed attempts lockout
  const accountKey = makeAccountKey(ip, normalizedIdentifier);
  const recentFailures = pruneTimestamps(
    store.failedAttempts.get(accountKey) ?? [],
    LOCKOUT_WINDOW_MS,
    now
  );

  if (recentFailures.length >= MAX_FAILED_ATTEMPTS) {
    store.failedAttempts.set(accountKey, recentFailures);
    const oldest = recentFailures[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + LOCKOUT_WINDOW_MS - now) / 1000)
    );
    return {
      allowed: false,
      retryAfterSeconds,
      reason: "ACCOUNT_LOCKOUT",
      error: "Too many login attempts. Please wait before trying again.",
    };
  }

  if (recentFailures.length > 0) {
    store.failedAttempts.set(accountKey, recentFailures);
  } else {
    store.failedAttempts.delete(accountKey);
  }

  return { allowed: true };
}

/**
 * Records a failed login attempt for the (ip, identifier) sliding window.
 */
export function recordFailedLogin(
  ip: string,
  normalizedIdentifier: string,
  now: number = Date.now()
): void {
  const store = getStore();
  const accountKey = makeAccountKey(ip, normalizedIdentifier);
  const recentFailures = pruneTimestamps(
    store.failedAttempts.get(accountKey) ?? [],
    LOCKOUT_WINDOW_MS,
    now
  );
  recentFailures.push(now);
  store.failedAttempts.set(accountKey, recentFailures);
}

/**
 * Clears failed login attempts for (ip, identifier) upon successful login.
 */
export function resetFailedLogin(
  ip: string,
  normalizedIdentifier: string
): void {
  const store = getStore();
  store.failedAttempts.delete(makeAccountKey(ip, normalizedIdentifier));
}
