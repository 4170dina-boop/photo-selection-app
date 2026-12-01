# אפליקציית בחירת תמונות

אפליקציה שבה צלמת מעלה גלריות, והלקוחות בוחרות תמונות (עם סימני מים) ומקבלות קבצים סופיים.

## סביבה
- האתר החי: photo-selection-app-three.vercel.app. Vercel פורס אוטומטית מכל push ל-main.
- Next.js 14 (App Router), React 18, TypeScript.
- Supabase (PostgreSQL, Auth, RLS), פרויקט dina-schwartz-gallery.
- Cloudflare R2 לאחסון תמונות, Resend למיילים, Anthropic API לפיצ'רי AI (אופציונלי).
- הממשק בעברית (RTL), עם תרגומים ל-5 שפות.

## מבנה
- `app/`: דפים ו-API. `app/dashboard` הוא צד הצלמת, `app/gallery` הוא צד הלקוחה.
- `components/`: רכיבי React.
- `lib/`: לוגיקה. לרוב יש `*.test.ts` לצד כל קובץ.
- `lib/i18n/`: תרגומים. כל מפתח חדש חייב להיכנס לכל השפות, אחרת tsc נכשל.
- `lib/theme.ts`: צבעים וסגנונות. משתמשים בו ולא ממציאים צבעים חדשים.
- `supabase/schema.sql`: מבנה מסד הנתונים.
- `vercel.json`: משימת cron (פעמיים ביום). הלוגיקה ב-`lib/cronTick.ts`.
- `previews/`: תצוגות מקדימות ב-HTML. לא נכנס לאתר.
- `.github/copilot-instructions.md`: הוראות ורשימת משימות פתוחות לקופיילוט.

## כללים
1. **שינוי במסד הנתונים:** מוסיפים בלוק SQL חדש בסוף `supabase/schema.sql`, שאפשר להריץ שוב בלי נזק (`if not exists` וכו'). ההרצה ידנית ב-Supabase SQL Editor, לכן לתת את ה-SQL המדויק להעתקה, עם הסברים רק כהערות `--`.
2. הקוד צריך לעבוד גם לפני שה-SQL הורץ (ראו `isMissingColumnError`).
3. לא לשנות את הטריגר `protect_internal_gallery_columns` או את מדיניות ה-RLS בלי הסבר מפורש ואישור.
4. בלי מפתחות או סודות בקוד. הם רק במשתני סביבה ב-Vercel וב-`.env.local`.
5. מיילים ללקוחות: לנטרל HTML עם `lib/htmlEscape.ts`.
6. לשמור על סגנון הקוד הקיים: inline styles עם `theme`, הערות בעברית.

## תצוגה מקדימה
לשינויים גדולים בלבד (פיצ'ר חדש, דף חדש, שינוי מראה משמעותי): לפני כתיבת קוד להכין קובץ HTML עצמאי ב-`previews/` עם נתוני דוגמה, בעברית, בצבעי האתר ובגודל טלפון, ולחכות לאישור. תיקונים קטנים הולכים ישר לקוד.

## לפני push
```
npm test
npx tsc --noEmit
```
שניהם חייבים לעבור. לשינויים גדולים גם `npm run build`.
**אין push בלי אישור מפורש**, גם לפיצ'רים שהתבקשו. קודם להראות מה השתנה.
