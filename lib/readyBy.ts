// "מוכן עד" - התאריך שבו התמונות הערוכות אמורות להיות מוכנות, שהלקוחה רואה
// בפאנל "מה הבא?" (components/ClientProgressTracker.tsx) אחרי "סיימתי לבחור".
//
// איך זה עובד:
// - בהגדרות הצלמת קובעת כמה ימי עבודה לוקחת העריכה (0/ריק = הפיצ'ר כבוי).
// - כשהלקוחה לוחצת "סיימתי" (app/api/gallery/[id]/finish) מחושב תאריך:
//   היום + N ימי עבודה, בלי שישי, שבת וימים טובים (lib/jewishCalendar.ts).
// - הצלמת יכולה לשנות או למחוק את התאריך בדף עריכת הגלריה. תאריך שנקבע ידנית
//   (manual) לא נדרס כשהלקוחה מסיימת שוב אחרי פתיחה מחדש.
//
// כאן רק לוגיקה טהורה (משותפת לשרת ולדפדפן). האחסון ב-lib/readyByStore.ts.
import { addDaysToDateString, israelDateString } from './israelTime';
import { isShabbatOrYomTovIsrael } from './jewishCalendar';
import { toHebrewDateString } from './hebrewDate';

export const MAX_READY_DAYS = 120;

export interface ReadyBy {
  date: string; // YYYY-MM-DD לפי הלוח בישראל
  manual: boolean; // true = הצלמת קבעה ידנית בדף העריכה
}

// ---------- לוגיקה טהורה ----------

function isFriday(dateStr: string): boolean {
  return new Date(`${dateStr}T12:00:00Z`).getUTCDay() === 5;
}

export function isWorkingDayIsrael(dateStr: string): boolean {
  return !isFriday(dateStr) && !isShabbatOrYomTovIsrael(dateStr);
}

// startDate + workingDays ימי עבודה (א׳-ה׳, בלי חגים). היום עצמו לא נספר -
// בחירה שנשלחה היום עם 3 ימי עבודה מוכנה ביום העבודה השלישי אחרי היום.
export function addWorkingDays(startDate: string, workingDays: number): string {
  let date = startDate;
  let left = Math.max(0, Math.floor(workingDays));
  // תקרה כרשת ביטחון מלולאה אינסופית
  for (let guard = 0; left > 0 && guard < 1000; guard++) {
    date = addDaysToDateString(date, 1);
    if (isWorkingDayIsrael(date)) left--;
  }
  return date;
}

export function computeReadyByDate(now: Date, workingDays: number): string {
  return addWorkingDays(israelDateString(now), workingDays);
}

// ימי עבודה מהגדרות: מספר שלם 1..MAX_READY_DAYS, אחרת null (= כבוי)
export function parseReadyDays(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_READY_DAYS) return null;
  return n;
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseStoredReadyBy(raw: string | null | undefined): ReadyBy | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && isValidDateString(parsed.date)) return { date: parsed.date, manual: !!parsed.manual };
  } catch {
    // ערך פגום - מתעלמים
  }
  return null;
}

const WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// "יום שלישי, ה׳ בטבת תשפ״ז (15.12.2026)"
export function formatReadyByHe(dateStr: string): string {
  const noon = new Date(`${dateStr}T12:00:00Z`);
  const weekday = WEEKDAYS_HE[noon.getUTCDay()];
  const [y, m, d] = dateStr.split('-').map(Number);
  return `יום ${weekday}, ${toHebrewDateString(noon)} (${d}.${m}.${y})`;
}

export function readyByClientText(dateStr: string): string {
  return `📅 התמונות שלך יהיו מוכנות בעז״ה בלנ״ד עד ${formatReadyByHe(dateStr)}`;
}
