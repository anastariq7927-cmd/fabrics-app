// Retention periods (GDPR art. 5.1.e), applied once a day:
//   - design files are deleted from Storage 6 months after the request is closed;
//   - everything else (messages, identities, audit log) is handled by the SQL function
//     public.purge_expired_personal_data() (migration 20261206000007).
//
// Runs inside the fabrication service in production (RETENTION_JOB=off disables it), and by hand:
//   node services/fabrication/src/retention.js
import { fileURLToPath } from 'node:url';
import { supabaseService, FAB_BUCKET } from '@fabrics/shared';

export const FILE_RETENTION_DAYS = 183;
const DAY = 24 * 3600 * 1000;

async function purgeFiles(db) {
  const cutoff = new Date(Date.now() - FILE_RETENTION_DAYS * DAY).toISOString();
  const { data: rows, error } = await db
    .from('fab_requests')
    .select('id, file_path')
    .not('file_path', 'is', null)
    .lt('closed_at', cutoff)
    .limit(500);
  if (error) throw error;
  if (!rows.length) return 0;

  const { error: removeError } = await db.storage.from(FAB_BUCKET).remove(rows.map((r) => r.file_path));
  if (removeError) throw removeError;
  const { error: updateError } = await db
    .from('fab_requests')
    .update({ file_path: null, file_purged_at: new Date().toISOString() })
    .in('id', rows.map((r) => r.id));
  if (updateError) throw updateError;
  return rows.length;
}

/** Applies every retention rule once and returns what was purged. */
export async function purgeExpired(db = supabaseService()) {
  // Files first: the SQL purge may anonymize the same requests afterwards.
  const files = await purgeFiles(db);
  const { data, error } = await db.rpc('purge_expired_personal_data');
  if (error) throw error;
  return { files_deleted: files, ...data };
}

/** Daily schedule: first run a few minutes after start, then every 24 h. */
export function startRetentionJob() {
  const enabled = process.env.RETENTION_JOB ? process.env.RETENTION_JOB === 'on' : process.env.NODE_ENV === 'production';
  if (!enabled) return;
  const run = () =>
    purgeExpired()
      .then((result) => console.log('[fabrication] retention purge:', JSON.stringify(result)))
      .catch((err) => console.error('[fabrication] retention purge failed:', err.message ?? err));
  setTimeout(run, 5 * 60 * 1000).unref();
  setInterval(run, DAY).unref();
}

// Manual run: node services/fabrication/src/retention.js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  purgeExpired()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
