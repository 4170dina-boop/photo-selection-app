// "🧹 לפני שליחה" (משימה 25) - המערכת מציעה לצלמת תמונות שכדאי אולי להסתיר
// מהלקוחה: רצפים של תמונות כמעט זהות (lib/bursts.ts) ותמונות עם ציון חדות
// נמוך (lib/sharpness.ts). רק הצעה: שום דבר לא מוסתר ולא נמחק לבד.
//
// פונקציות טהורות - בשימוש ב-app/api/galleries/[id]/before-send ובטסטים.

import { groupBursts } from './bursts';
import { orderForTimeline } from './chapters';

export interface BeforeSendPhoto {
  id: string;
  // המספר שהלקוחה רואה ("תמונה 7") - ראו clientPhotoNumbers
  number: number;
  sharpness: number | null;
  phash: string | null;
  // ISO או null
  takenAt: string | null;
}

export interface SimilarGroup {
  // בסדר ציר הזמן
  ids: string[];
  // התמונה עם ציון החדות הגבוה ביותר; בלי ציונים - הראשונה ברצף
  bestId: string;
}

export interface BlurryPhoto {
  id: string;
  // "low" מתחת לסף, "veryLow" מתחת לחצי הסף - לתצוגה בלבד
  level: 'low' | 'veryLow';
}

export interface BeforeSendReport {
  similarGroups: SimilarGroup[];
  blurry: BlurryPhoto[];
}

// התמונה החדה ביותר ברצף. ציון חסר נחשב הכי נמוך; בתיקו - הראשונה.
export function pickSharpest(ids: string[], sharpnessById: Map<string, number | null>): string {
  let best = ids[0];
  let bestScore = sharpnessById.get(best) ?? -Infinity;
  for (const id of ids.slice(1)) {
    const score = sharpnessById.get(id) ?? -Infinity;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

// photos בסדר ההעלאה (כמו אצל הלקוחה). מטושטשות - מהנמוכה לגבוהה.
export function buildBeforeSendReport(photos: BeforeSendPhoto[], blurThreshold: number): BeforeSendReport {
  const sharpnessById = new Map(photos.map((p) => [p.id, p.sharpness]));

  const timeline = orderForTimeline(photos);
  const bursts = groupBursts(
    timeline.ordered.map((o) => ({
      id: o.photo.id,
      phash: o.photo.phash,
      takenAt: o.hasOwnTime ? o.photo.takenAt : null,
    }))
  );
  const similarGroups = bursts.map((ids) => ({ ids, bestId: pickSharpest(ids, sharpnessById) }));

  const blurry = photos
    .filter((p): p is BeforeSendPhoto & { sharpness: number } => typeof p.sharpness === 'number' && p.sharpness < blurThreshold)
    .sort((a, b) => a.sharpness - b.sharpness)
    .map((p) => ({ id: p.id, level: p.sharpness < blurThreshold / 2 ? ('veryLow' as const) : ('low' as const) }));

  return { similarGroups, blurry };
}

// מספרי התמונות של הלקוחה: המיקום ברשימת התמונות המעובדות (סדר ההעלאה),
// כולל המוסתרות. בכוונה לא מדלגים על מוסתרות: אחרת הסתרה אחרי שנשלח מייל
// בחירה (משימה 21) הייתה מזיזה את המספרים, והלקוחה הייתה מקבלת תמונות אחרות
// ממה שכתבה. אצל הלקוחה פשוט יהיה "חור" במספור (5, 6, 8).
export function clientPhotoNumbers(processedIdsInOrder: string[]): Map<string, number> {
  return new Map(processedIdsInOrder.map((id, i) => [id, i + 1]));
}
