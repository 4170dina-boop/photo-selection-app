// חוזה דיגיטלי - לוגיקה טהורה (בלי DB/רשת), משותפת לשרת ולדפדפן.
// טבלאות: contract_templates, contracts (בלוק "חוזה דיגיטלי" בסוף supabase/schema.sql).
// זרימה: הצלמת כותבת תבנית ב-/dashboard/contracts -> מצילום ביומן לוחצת
// "שליחת חוזה" -> המשתנים ({שם_הלקוחה} וכו') מתמלאים -> הלקוחה מקבלת קישור
// /contract/<token>, קוראת, כותבת שם, חותמת באצבע -> נשמר עותק קפוא + חתימה.

export const CONTRACT_TITLE_MAX = 120;
export const CONTRACT_BODY_MAX = 30000;
export const SIGNER_NAME_MAX = 120;
// חתימה ממוצעת בקנבס היא 5-40KB כ-PNG; התקרה רק מונעת העלאת קבצים גדולים
export const SIGNATURE_MAX_CHARS = 400_000;

export type ContractStatus = 'sent' | 'signed' | 'cancelled';

export interface ContractPlaceholderValues {
  clientName: string;
  businessName: string;
  shootDate?: string | null; // טקסט מוכן לתצוגה
  shootTime?: string | null;
  location?: string | null;
  today: string;
}

export const CONTRACT_PLACEHOLDERS: { token: string; label: string }[] = [
  { token: '{שם_הלקוחה}', label: 'שם הלקוחה' },
  { token: '{שם_העסק}', label: 'שם העסק שלך' },
  { token: '{תאריך_הצילום}', label: 'תאריך הצילום' },
  { token: '{שעת_הצילום}', label: 'שעת הצילום' },
  { token: '{מיקום}', label: 'מיקום הצילום' },
  { token: '{תאריך_היום}', label: 'התאריך היום' },
];

export const DEFAULT_CONTRACT_TITLE = 'הסכם צילום';

export const DEFAULT_CONTRACT_BODY = `הסכם זה נערך בין {שם_העסק} (להלן: "הצלמת") לבין {שם_הלקוחה} (להלן: "הלקוחה"), בתאריך {תאריך_היום}.

1. פרטי הצילום
מועד: {תאריך_הצילום} בשעה {שעת_הצילום}
מיקום: {מיקום}

2. מקדמה ותשלום
לשריון התאריך תשולם מקדמה של ___ ₪. יתרת התשלום, ___ ₪, תשולם עד יום הצילום.
המקדמה אינה מוחזרת במקרה של ביטול מצד הלקוחה פחות מ-___ ימים לפני הצילום.

3. בחירת תמונות ומסירה
לאחר הצילום תישלח ללקוחה גלריה לבחירת התמונות. החבילה כוללת ___ תמונות ערוכות.
תמונות נוספות מעבר לחבילה: ___ ₪ לתמונה.
התמונות הערוכות יימסרו תוך ___ ימי עבודה מיום שליחת הבחירה.

4. שינוי מועד
ניתן לשנות את מועד הצילום בתיאום מראש, בכפוף לזמינות.

5. זכויות בתמונות
זכויות היוצרים בתמונות שייכות לצלמת. הצלמת לא תפרסם תמונות של הלקוחה ללא אישורה.

על החתום:`;

export function fillContractPlaceholders(template: string, values: ContractPlaceholderValues): string {
  const map: Record<string, string> = {
    '{שם_הלקוחה}': values.clientName,
    '{שם_העסק}': values.businessName,
    '{תאריך_הצילום}': values.shootDate ?? '___',
    '{שעת_הצילום}': values.shootTime ?? '___',
    '{מיקום}': values.location?.trim() || '___',
    '{תאריך_היום}': values.today,
  };
  let out = template;
  for (const [token, value] of Object.entries(map)) out = out.split(token).join(value);
  return out;
}

export function validateContractText(title: unknown, body: unknown): { ok: true; title: string; body: string } | { ok: false; error: string } {
  const t = typeof title === 'string' ? title.trim() : '';
  const b = typeof body === 'string' ? body.replace(/\r\n/g, '\n').trim() : '';
  if (!t) return { ok: false, error: 'חסרה כותרת לחוזה' };
  if (t.length > CONTRACT_TITLE_MAX) return { ok: false, error: `הכותרת ארוכה מדי (עד ${CONTRACT_TITLE_MAX} תווים)` };
  if (!b) return { ok: false, error: 'נוסח החוזה ריק' };
  if (b.length > CONTRACT_BODY_MAX) return { ok: false, error: 'נוסח החוזה ארוך מדי' };
  return { ok: true, title: t, body: b };
}

export function validateSignature(input: { signerName?: unknown; signature?: unknown; agreed?: unknown }):
  | { ok: true; signerName: string; signature: string }
  | { ok: false; error: string } {
  const name = typeof input.signerName === 'string' ? input.signerName.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2) return { ok: false, error: 'יש לכתוב שם מלא' };
  if (name.length > SIGNER_NAME_MAX) return { ok: false, error: 'השם ארוך מדי' };
  if (input.agreed !== true) return { ok: false, error: 'יש לאשר שקראת את החוזה ואת מסכימה לתנאיו' };
  const sig = typeof input.signature === 'string' ? input.signature : '';
  if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(sig)) return { ok: false, error: 'יש לחתום בתיבת החתימה' };
  // סינון ראשוני בלבד. קנבס ריק בגודל אמיתי הוא עדיין PNG ארוך מ-1000 תווים,
  // לכן הבדיקה שיש בו קו בפועל נעשית בשרת לפי הפיקסלים (signatureHasInk).
  if (sig.length < 200) return { ok: false, error: 'יש לחתום בתיבת החתימה' };
  if (sig.length > SIGNATURE_MAX_CHARS) return { ok: false, error: 'החתימה גדולה מדי - נסי לחתום שוב' };
  return { ok: true, signerName: name, signature: sig };
}

// שגיאת "הטבלה לא קיימת" - המיגרציה (בלוק "חוזה דיגיטלי" בסוף supabase/schema.sql) עוד לא הורצה
export function isMissingTableError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const message = error.message ?? '';
  return /relation .* does not exist/i.test(message) || /could not find the table/i.test(message);
}

export const MISSING_CONTRACTS_TABLE_MESSAGE =
  'צריך להריץ פעם אחת את קובץ ה-SQL של החוזים (בלוק "חוזה דיגיטלי" בסוף supabase/schema.sql) ב-Supabase כדי להפעיל את הפיצ׳ר.';

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  sent: '⏳ ממתין לחתימה',
  signed: '✅ נחתם',
  cancelled: '✖ בוטל',
};
