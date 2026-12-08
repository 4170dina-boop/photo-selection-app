import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages } from './fetchAllPages';
import { isMissingColumnError } from './gender';
import { hasWatermarkedThumbnail } from './uploadPolicy';
import { clientPhotoNumbers } from './beforeSend';

// "🙈 הסתרה מהלקוחה" (photos.hidden_from_client, משימה 25) - תמונות שהצלמת
// הסתירה בלי למחוק. כל נתיב שמגיש תמונות ללקוחה מסנן לפיהן בשרת.
// כמו fetchPickedPhotoIds (lib/pickQueries.ts): אם המיגרציה עוד לא רצה - אין
// תמונות מוסתרות, ו-available=false מסתיר את הכפתורים בדשבורד.
// failed=true = שגיאה אחרת (תקלה רגעית). נתיבי הלקוחה חייבים לעצור (500) ולא
// להמשיך עם רשימה ריקה - אחרת תמונה מוסתרת הייתה נחשפת. מסכי הצלמת יכולים להמשיך.
export async function fetchHiddenPhotoIds(
  client: SupabaseClient,
  galleryId: string
): Promise<{ available: boolean; ids: Set<string>; failed: boolean }> {
  try {
    const rows = await fetchAllPages<{ id: string }>((from, to) =>
      client
        .from('photos')
        .select('id')
        .eq('gallery_id', galleryId)
        .eq('hidden_from_client', true)
        .order('id', { ascending: true })
        .range(from, to)
    );
    return { available: true, ids: new Set(rows.map((r) => r.id)), failed: false };
  } catch (error) {
    if (isMissingColumnError(error as { code?: string; message?: string })) {
      console.warn('[hidden] photos.hidden_from_client חסרה - אין תמונות מוסתרות עד שהמיגרציה תרוץ');
      return { available: false, ids: new Set(), failed: false };
    }
    console.error('[hidden] טעינת התמונות המוסתרות נכשלה:', error);
    return { available: false, ids: new Set(), failed: true };
  }
}

// בדיקה לתמונה אחת (סימון בחירה). עמודה חסרה = לא מוסתרת.
// שגיאה אחרת = מוסתרת (fail closed), כדי שתקלה רגעית לא תחשוף תמונה שהוסתרה.
export async function isPhotoHiddenFromClient(
  client: SupabaseClient,
  galleryId: string,
  photoId: string
): Promise<boolean> {
  const { data, error } = await client
    .from('photos')
    .select('hidden_from_client')
    .eq('id', photoId)
    .eq('gallery_id', galleryId)
    .maybeSingle();
  if (error) return !isMissingColumnError(error);
  return !!(data as { hidden_from_client?: boolean } | null)?.hidden_from_client;
}

// המספרים שהלקוחה רואה ("תמונה 7") -> מזהה תמונה, רק לתמונות שהיא באמת רואה.
// אותו סדר, אותו סינון ואותו מספור כמו app/api/gallery/[id]/route.ts ומייל
// הבחירה - בשביל הזנת בחירה לפי מספרים (תשובה במייל, משימה 21). מספר של תמונה
// מוסתרת פשוט לא קיים במפה. זורק שגיאה אם משהו נכשל (לא מנחשים בבחירה = חיוב).
export async function fetchClientPhotoNumbering(
  client: SupabaseClient,
  galleryId: string
): Promise<{ idByNumber: Map<number, string>; maxNumber: number }> {
  const rows = await fetchAllPages<{ id: string; file_path: string; thumbnail_path: string | null }>((from, to) =>
    client
      .from('photos')
      .select('id, file_path, thumbnail_path')
      .eq('gallery_id', galleryId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
  const hidden = await fetchHiddenPhotoIds(client, galleryId);
  if (hidden.failed) throw new Error('טעינת התמונות המוסתרות נכשלה');

  const processed = rows.filter(hasWatermarkedThumbnail);
  const numbers = clientPhotoNumbers(processed.map((p) => p.id));
  const idByNumber = new Map<number, string>();
  for (const p of processed) {
    if (!hidden.ids.has(p.id)) idByNumber.set(numbers.get(p.id)!, p.id);
  }
  return { idByNumber, maxNumber: processed.length };
}
