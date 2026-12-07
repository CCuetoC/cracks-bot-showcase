const seen = new Map<string, number>();

/** Best-effort replay guard for short-lived Telegram write requests. */
export function claimReplay(key: string, ttlMs = 10 * 60 * 1000) {
  const now = Date.now();
  const previous = seen.get(key);
  if (previous && previous > now) return false;
  seen.set(key, now + ttlMs);
  if (seen.size > 5000) {
    for (const [storedKey, expiresAt] of seen) {
      if (expiresAt <= now) seen.delete(storedKey);
    }
  }
  return true;
}
