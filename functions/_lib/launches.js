/*
 * Planned launch dates of draft products (admin Products page), in settings under 'launches': { slug: ISO time }.
 * Only a reminder: when the time comes the admin's Notifications says so, and the owner presses Launch.
 */
const KEY = 'launches';

export async function readLaunches(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first();
  try {
    return row ? JSON.parse(row.value) || {} : {};
  } catch (e) {
    return {};
  }
}

export function saveLaunches(db, launches) {
  return db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(KEY, JSON.stringify(launches), new Date().toISOString())
    .run();
}
