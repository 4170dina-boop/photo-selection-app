// אחסון "מוכן עד" (lib/readyBy.ts) ב-app_settings (key/value), כמו
// lib/personalNote.ts - בלי עמודות חדשות ובלי מיגרציה. מפתחות:
// ready_days:<photographerId>, ready_by:<galleryId>. app_settings פתוחה רק
// ל-service_role, לכן כל הגישה כאן עם מפתח השרת - צד שרת בלבד, והקוראים
// חייבים לבדוק בעלות/session לפני שהם קוראים לפונקציות האלה.
import { createClient } from '@supabase/supabase-js';
import { computeReadyByDate, parseReadyDays, parseStoredReadyBy, type ReadyBy } from './readyBy';

const DAYS_KEY_PREFIX = 'ready_days:';
const DATE_KEY_PREFIX = 'ready_by:';

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

async function readSetting(key: string): Promise<string | null> {
  const { data } = await adminClient().from('app_settings').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}

async function writeSetting(key: string, value: string | null): Promise<void> {
  const admin = adminClient();
  if (value === null) {
    const { error } = await admin.from('app_settings').delete().eq('key', key);
    if (error) throw error;
  } else {
    const { error } = await admin.from('app_settings').upsert({ key, value }, { onConflict: 'key' });
    if (error) throw error;
  }
}

export async function fetchReadyDays(photographerId: string): Promise<number | null> {
  return parseReadyDays(await readSetting(DAYS_KEY_PREFIX + photographerId));
}

export async function saveReadyDays(photographerId: string, days: number | null): Promise<void> {
  await writeSetting(DAYS_KEY_PREFIX + photographerId, days === null ? null : String(days));
}

export async function fetchReadyBy(galleryId: string): Promise<ReadyBy | null> {
  return parseStoredReadyBy(await readSetting(DATE_KEY_PREFIX + galleryId));
}

export async function saveReadyBy(galleryId: string, value: ReadyBy | null): Promise<void> {
  await writeSetting(DATE_KEY_PREFIX + galleryId, value === null ? null : JSON.stringify(value));
}

// נקרא מ"סיימתי לבחור": מחשב תאריך אם הצלמת הגדירה ימי עבודה, ולא דורס
// תאריך שהצלמת קבעה ידנית. best-effort - שגיאה כאן לא מפילה את הסיום.
export async function setAutomaticReadyBy(galleryId: string, photographerId: string, now = new Date()): Promise<void> {
  const existing = await fetchReadyBy(galleryId);
  if (existing?.manual) return;
  const days = await fetchReadyDays(photographerId);
  if (days === null) return;
  await saveReadyBy(galleryId, { date: computeReadyByDate(now, days), manual: false });
}
