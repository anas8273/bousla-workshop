/** Only the trusted edge peer is supplied by the caller. Raw IPs are never persisted. */
export async function budgetKey(scope: string, peer: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(peer));
  return scope + ':' + Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export async function reserveBudget(db: D1Database, key: string, seconds: number, limit: number) {
  const now = Math.floor(Date.now() / 1000);
  const end = now + seconds;
  const res = await db.prepare(`INSERT INTO request_budgets (key, window_end, used) VALUES (?1, ?2, 1)
    ON CONFLICT(key) DO UPDATE SET
    used = CASE WHEN window_end <= ?3 THEN 1 ELSE used + 1 END,
    window_end = CASE WHEN window_end <= ?3 THEN ?2 ELSE window_end END
    WHERE window_end <= ?3 OR used < ?4`).bind(key, end, now, limit).run();
  if (Math.random() < 0.01) {
    await db.prepare('DELETE FROM request_budgets WHERE window_end <= ?').bind(now).run();
  }
  return Boolean(res.meta.changes);
}
