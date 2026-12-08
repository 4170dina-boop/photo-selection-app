'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { theme, inputStyle, goldButtonStyle, outlineButtonStyle } from '@/lib/theme';
import PriceInput from '@/components/PriceInput';
import { toHebrewDateString } from '@/lib/hebrewDate';
import { israelEndOfDayIso } from '@/lib/israelTime';
import { canDeliverFinals } from '@/lib/galleryLifecycle';
import { createClient } from '@/lib/supabase/client';
import MagicButton from '@/components/MagicButton';
import LightroomNamesCopy from '@/components/LightroomNamesCopy';
import DeliveryMatchPanel from '@/components/DeliveryMatchPanel';
import StageMessagesMenu from '@/components/StageMessagesMenu';
import InviteSanityWarnings, { useGalleryPhotoCounts } from '@/components/InviteSanityWarnings';
import { inviteSanityWarnings } from '@/lib/inviteSanity';
import GalleryPaymentsSection from '@/components/GalleryPaymentsSection';
import EmailInput from '@/components/EmailInput';
import ClientInviteMessageCopy from '@/components/ClientInviteMessageCopy';
import ClientGenderField from '@/components/ClientGenderField';
import GalleryLanguageField from '@/components/GalleryLanguageField';
import { normalizeLang, type Lang } from '@/lib/i18n/types';
import { normalizeGender, type Gender } from '@/lib/gender';
import ExtensionRequestsPanel from '@/components/ExtensionRequestsPanel';
import EmailSelectionPanel from '@/components/EmailSelectionPanel';
import ReadyBySection from '@/components/ReadyBySection';
import { MANUAL_EMAIL_COOLDOWN_SECONDS, formatCooldownLeft } from '@/lib/manualEmailCooldown';
import { FREE_DELIVERED_PHOTO_LIMIT } from '@/lib/deliveredPhotoLimit';
import { escapeHtml } from '@/lib/htmlEscape';

// סוגי המיילים הידניים בדף הזה - לכל אחד מגבלת קצב נפרדת בשרת (429)
type ManualEmailKind = 'invite' | 'reminder' | 'review' | 'delivery';

interface DeliveredPhoto {
  id: string;
  path: string;
  filename: string;
  url: string | null;
}

interface EditGalleryPageProps {
  params: { id: string };
}

export default function EditGalleryPage({ params }: EditGalleryPageProps) {
  const galleryId = params.id;
  const router = useRouter();

  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [includedPhotos, setIncludedPhotos] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [extraPhotoPrice, setExtraPhotoPrice] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  // expires_at המלא כפי שנטען מהשרת - נשלח ב-PATCH (expectedExpiresAt) כדי
  // שטאב ישן לא ידרוס הארכה שאושרה בינתיים (השרת מחזיר 409)
  const [loadedExpiresAt, setLoadedExpiresAt] = useState<string | null>(null);
  const [photographerNotes, setPhotographerNotes] = useState('');
  const [personalNote, setPersonalNote] = useState('');
  const [reminderDays, setReminderDays] = useState('');
  // כתובות מייל נוספות (למשל בני משפחה) שמקבלות את אותו מייל הזמנה/תזכורת -
  // ראו additional_invite_emails ב-supabase/schema.sql, בדיוק כמו ב"גלריה חדשה".
  const [additionalEmails, setAdditionalEmails] = useState<string[]>([]);
  // לשון פנייה ללקוח/ה בגלריה ובמיילים (galleries.client_gender)
  const [clientGender, setClientGender] = useState<Gender>('f');
  // שפת הגלריה והמיילים ללקוח/ה (galleries.language) - עמודה חסרה = עברית
  const [language, setLanguage] = useState<Lang>('he');
  // הערכים השמורים בשרת (מ-loadGallery) - ההודעות המוכנות להעתקה נבנות מהם
  // ולא מערכי הטופס, כדי שלא יישלח ללקוחה שם/שפה/תוקף שעוד לא נשמרו
  const [savedInvite, setSavedInvite] = useState<{ clientName: string; clientGender: Gender; language: Lang; expiresAt: string }>({
    clientName: '',
    clientGender: 'f',
    language: 'he',
    expiresAt: '',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [viewCount, setViewCount] = useState(0);
  const [lastViewedAt, setLastViewedAt] = useState<string | null>(null);
  const [deliveredAt, setDeliveredAt] = useState<string | null>(null);
  const [originalsCleanedUpAt, setOriginalsCleanedUpAt] = useState<string | null>(null);
  const [reviewLink, setReviewLink] = useState('');
  const [sendingReview, setSendingReview] = useState(false);
  const [reviewMessage, setReviewMessage] = useState('');
  const [status, setStatus] = useState<string>('');
  const [reopenedForSelectionAt, setReopenedForSelectionAt] = useState<string | null>(null);
  const [togglingReopen, setTogglingReopen] = useState(false);
  const [reopenMessage, setReopenMessage] = useState('');

  const [supabase] = useState(() => createClient());
  const [deliveredPhotos, setDeliveredPhotos] = useState<DeliveredPhoto[]>([]);
  const [loadingDelivered, setLoadingDelivered] = useState(true);
  const [uploadingFinal, setUploadingFinal] = useState(false);
  const [deletingFinalId, setDeletingFinalId] = useState<string | null>(null);
  const [finalError, setFinalError] = useState('');
  const [notifying, setNotifying] = useState(false);
  const [notifyMessage, setNotifyMessage] = useState('');
  const [deliveryMessageCopied, setDeliveryMessageCopied] = useState(false);
  // עד מתי (ms) כל כפתור שליחה מושבת - נקבע אחרי שליחה מוצלחת (60 שניות)
  // או לפי retryAfterSeconds מתשובת 429 של השרת. השרת הוא האוכף האמיתי;
  // זה רק כדי שהצלמת תראה למה הכפתור לא זמין ומתי יחזור.
  const [cooldownUntil, setCooldownUntil] = useState<Partial<Record<ManualEmailKind, number>>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // בדיקת שפיות לפני העתקה/שליחה של ההזמנה (lib/inviteSanity.ts) - לפי
  // הערכים שבטופס כרגע; אזהרות רכות עם "להעתיק/לשלוח בכל זאת"
  const photoCounts = useGalleryPhotoCounts(galleryId);
  const [showInviteWarnings, setShowInviteWarnings] = useState(false);
  const inviteWarnings = inviteSanityWarnings({
    ...photoCounts,
    includedPhotos: includedPhotos === '' ? null : Number(includedPhotos),
    extraPhotoPrice: extraPhotoPrice === '' ? null : Number(extraPhotoPrice),
    clientEmail,
    expiresAt,
    accessCode,
  });

  const hasActiveCooldown = Object.values(cooldownUntil).some((until) => (until ?? 0) > nowMs);
  useEffect(() => {
    if (!hasActiveCooldown) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActiveCooldown]);

  function cooldownLeft(kind: ManualEmailKind): number {
    const until = cooldownUntil[kind] ?? 0;
    return until > nowMs ? Math.ceil((until - nowMs) / 1000) : 0;
  }

  function startCooldown(kind: ManualEmailKind, seconds: number) {
    const now = Date.now();
    setNowMs(now);
    setCooldownUntil((prev) => ({ ...prev, [kind]: now + seconds * 1000 }));
  }

  // 429 מהשרת = מגבלת קצב; מחזירה true אם טופל (ההודעה עצמה מוצגת ע"י הקורא)
  function handleCooldownResponse(kind: ManualEmailKind, res: Response, data: any): boolean {
    if (res.status !== 429) return false;
    startCooldown(kind, Number(data?.retryAfterSeconds) || MANUAL_EMAIL_COOLDOWN_SECONDS);
    return true;
  }

  function sendButtonLabel(kind: ManualEmailKind, busy: boolean, label: string) {
    if (busy) return 'שולחת...';
    const left = cooldownLeft(kind);
    return left > 0 ? `${label} (שוב בעוד ${formatCooldownLeft(left)})` : label;
  }

  useEffect(() => {
    loadGallery();
    loadDeliveredPhotos();
    // רק למותג בהודעה המוכנה להעתקה (ClientInviteMessageCopy) - לא
    // קריטי לשאר הדף, אז כישלון כאן פשוט משאיר כותרת גנרית ולא חוסם כלום.
    (async () => {
      const res = await fetch('/api/photographer');
      if (!res.ok) return;
      const data = await res.json();
      setBusinessName(data.business_name ?? '');
      setLogoUrl(data.logo_url ?? '');
      setReviewLink(data.review_link ?? '');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [galleryId]);

  // ל-R2 (בשונה מ-Supabase Storage) אין מקבילה ל-RLS שמאפשרת לדפדפן לחתום
  // URL בעצמו, אז זה עובר route ייעודי בצד שרת (בודק בעלות מול ה-session,
  // בדיוק כמו שאר ה-API routes תחת app/api/galleries/*) - ראו
  // app/api/galleries/[id]/final-photos/route.ts.
  async function loadDeliveredPhotos() {
    setLoadingDelivered(true);

    const res = await fetch(`/api/galleries/${galleryId}/final-photos`);
    setDeliveredPhotos(res.ok ? await res.json() : []);
    setLoadingDelivered(false);
  }

  // בלי דחיסה ובלי /process (סימן מים/thumbnail) - זה הקובץ הערוך הסופי בעצמו,
  // לא preview ללקוחה שעדיין בוחרת, אז מעלים כמו שהוא. concurrency פשוט
  // (Promise.all, בלי worker-pool כמו UploadProvider) - כמות קבצים כאן קטנה
  // בהרבה מהעלאת גלריה שלמה. בחשבון חינמי יש מגבלה נפרדת לתמונות סופיות
  // (lib/deliveredPhotoLimit.ts + enforce_delivered_photo_limit ב-DB).
  //
  // כמו ב-UploadProvider.tsx: route ייעודי חותם URL להעלאה (R2 אין לו RLS),
  // ואז ה-insert ל-delivered_photos נשאר כאן עם ה-session client - route
  // ה-presign עצמו רק חותם, לא נוגע ב-DB (ראו .../final-photos/presign-upload/route.ts).
  async function handleUploadFinalPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // מאפשר לבחור שוב את אותם קבצים בהעלאה נוספת
    if (files.length === 0) return;

    setFinalError('');
    setUploadingFinal(true);

    // 'unsaved' = הקובץ כבר עלה ל-R2 אבל שורת ה-DB לא נשמרה - הלקוחה לא תראה
    // אותו. אין כאן שורה שאפשר למחוק דרך route המחיקה (הוא מחפש לפי id של
    // delivered_photos), אז רק מודיעים במפורש; הקובץ היתום נמחק עם הגלריה
    // (מחיקה לפי prefix ב-app/api/galleries/[id]/route.ts).
    const results = await Promise.all(
      files.map(async (file): Promise<'ok' | 'failed' | 'unsaved' | 'limit'> => {
        try {
          const presignRes = await fetch(`/api/galleries/${galleryId}/final-photos/presign-upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // סוג וגודל נחתמים לתוך ה-URL (ראו lib/r2.ts) - השרת דוחה סוג לא נתמך או קובץ מעל 50MB
            body: JSON.stringify({ contentType: file.type, size: file.size }),
          });
          if (!presignRes.ok) {
            const err = await presignRes.json().catch(() => ({}));
            return String(err?.error ?? '').includes('LIMIT_DELIVERED_PHOTOS') ? 'limit' : 'failed';
          }
          const { path, uploadUrl, contentType } = await presignRes.json();

          const putRes = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': contentType } });
          if (!putRes.ok) return 'failed';

          const { error: dbError } = await supabase
            .from('delivered_photos')
            .insert({ gallery_id: galleryId, file_path: path, original_filename: file.name });
          if (dbError?.message?.includes('LIMIT_DELIVERED_PHOTOS')) return 'limit';
          return dbError ? 'unsaved' : 'ok';
        } catch {
          return 'failed';
        }
      })
    );

    setUploadingFinal(false);
    if (results.includes('limit')) {
      setFinalError(`חשבון חינמי מוגבל ל-${FREE_DELIVERED_PHOTO_LIMIT} תמונות סופיות בגלריה - חלק מהתמונות לא נשמרו`);
    } else if (results.includes('unsaved')) {
      setFinalError('חלק מהתמונות הועלו אבל לא נשמרו בגלריה (הלקוחה לא תראה אותן) - העלי אותן שוב');
    } else if (results.includes('failed')) {
      setFinalError('חלק מהתמונות לא הועלו בהצלחה - נסי שוב (נתמכים JPEG, PNG, WebP, AVIF, TIFF עד 50MB)');
    }
    await loadDeliveredPhotos().catch(() => setLoadingDelivered(false));
  }

  async function handleDeleteFinalPhoto(photo: DeliveredPhoto) {
    if (!window.confirm('למחוק את התמונה הזו? הלקוחה כבר לא תוכל לראות או להוריד אותה.')) return;

    setFinalError('');
    setDeletingFinalId(photo.id);

    // ה-route עצמו מוחק גם את הקובץ מ-R2 וגם את שורת ה-DB (ראו
    // .../final-photos/[photoId]/route.ts) - אין צורך במחיקת DB נפרדת כאן.
    const res = await fetch(`/api/galleries/${galleryId}/final-photos/${photo.id}`, { method: 'DELETE' });

    setDeletingFinalId(null);
    if (!res.ok) {
      setFinalError('מחיקת התמונה נכשלה - נסי שוב');
      return;
    }
    setDeliveredPhotos((prev) => prev.filter((p) => p.id !== photo.id));
  }

  async function handleSendDeliveryNotification() {
    setNotifyMessage('');
    setFinalError('');
    setNotifying(true);

    const res = await fetch(`/api/galleries/${galleryId}/send-delivery-notification`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setNotifying(false);

    if (!res.ok) {
      handleCooldownResponse('delivery', res, data);
      setFinalError(data.error ?? 'שליחת ההתראה נכשלה');
      return;
    }

    if (data.emailSent) startCooldown('delivery', MANUAL_EMAIL_COOLDOWN_SECONDS);
    setNotifyMessage(data.emailSent ? 'ההתראה נשלחה בהצלחה' : 'שליחת המייל נכשלה - ודאו ששירות המייל מוגדר');
  }

  async function loadGallery() {
    setLoading(true);
    const res = await fetch(`/api/galleries/${galleryId}`);

    if (!res.ok) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    const data = await res.json();
    setClientName(data.clients?.full_name ?? '');
    setClientEmail(data.clients?.email ?? '');
    setAccessCode(data.clients?.access_code ?? '');
    setIncludedPhotos(String(data.packages?.included_photos ?? 0));
    setBasePrice(String(data.packages?.base_price ?? 0));
    setExtraPhotoPrice(String(data.packages?.extra_photo_price ?? 0));
    setExpiresAt(data.expires_at ? data.expires_at.slice(0, 10) : '');
    setLoadedExpiresAt(data.expires_at ?? null);
    setPhotographerNotes(data.photographer_notes ?? '');
    setPersonalNote(data.personal_note ?? '');
    setReminderDays(data.reminder_days != null ? String(data.reminder_days) : '');
    setAdditionalEmails(data.additional_invite_emails ?? []);
    setClientGender(normalizeGender(data.client_gender) ?? 'f');
    setLanguage(normalizeLang(data.language) ?? 'he');
    setViewCount(data.view_count ?? 0);
    setLastViewedAt(data.last_viewed_at ?? null);
    setDeliveredAt(data.delivered_at ?? null);
    setOriginalsCleanedUpAt(data.originals_cleaned_up_at ?? null);
    setStatus(data.status ?? '');
    setReopenedForSelectionAt(data.reopened_for_selection_at ?? null);
    setSavedInvite({
      clientName: data.clients?.full_name ?? '',
      clientGender: normalizeGender(data.client_gender) ?? 'f',
      language: normalizeLang(data.language) ?? 'he',
      expiresAt: data.expires_at ? data.expires_at.slice(0, 10) : '',
    });
    setLoading(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);

    try {
      const res = await fetch(`/api/galleries/${galleryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName,
          clientEmail,
          includedPhotos: Number(includedPhotos),
          basePrice: Number(basePrice),
          extraPhotoPrice: Number(extraPhotoPrice),
          expiresAt: expiresAt ? israelEndOfDayIso(expiresAt) : null,
          expectedExpiresAt: loadedExpiresAt,
          photographerNotes,
          personalNote,
          reminderDays: reminderDays ? Number(reminderDays) : null,
          additionalInviteEmails: additionalEmails.map((email) => email.trim()).filter((email) => email.length > 0),
          clientGender,
          language,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? 'עדכון הגלריה נכשל');
        return;
      }

      setSavedInvite({ clientName, clientGender, language, expiresAt });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch {
      setError('שגיאת רשת - בדקי את החיבור ונסי שוב');
    } finally {
      setSaving(false);
    }
  }

  async function handleResendInvite() {
    setResendMessage('');
    setError('');
    setResending(true);

    const res = await fetch(`/api/galleries/${galleryId}/resend-invite`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setResending(false);

    if (!res.ok) {
      handleCooldownResponse('invite', res, data);
      setError(data.error ?? 'שליחת ההזמנה נכשלה');
      return;
    }

    const anySent = Array.isArray(data.results) ? data.results.some((r: { sent?: boolean }) => r.sent) : data.emailSent;
    if (anySent) startCooldown('invite', MANUAL_EMAIL_COOLDOWN_SECONDS);

    const failedAdditional: string[] = Array.isArray(data.failedAdditional) ? data.failedAdditional : [];
    const additionalNote = failedAdditional.length > 0 ? ` (לא נשלח לכתובות הנוספות: ${failedAdditional.join(', ')})` : '';
    setResendMessage(
      (data.emailSent
        ? 'ההזמנה נשלחה שוב בהצלחה'
        : 'שליחת המייל האוטומטי נכשלה - אפשר להעתיק הודעה מוכנה למעלה ולשלוח בעצמך (וואטסאפ/מייל)') + additionalNote
    );
  }

  // אותו רעיון בדיוק כמו buildInviteMessageHtml (lib/clientInviteMessage.ts), לשלב "התמונות הסופיות
  // מוכנות" - בלי תג קוד גישה (הלקוחה כבר בפנים, לא נכנסת בפעם הראשונה),
  // עם ספירת התמונות שנמסרו במקום זה.
  function buildDeliveryEmailHtml(galleryUrl: string, count: number) {
    return `
      <div dir="rtl" style="font-family: sans-serif; background: #f4f1ec; padding: 32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e7e0d5;">
          <tr>
            <td style="background: #0f1626; padding: 20px 28px; text-align: center;">
              ${
                logoUrl
                  ? `<img src="${logoUrl}" alt="${businessName || 'הגלריה שלך'}" width="44" height="44" style="width: 44px; height: 44px; border-radius: 50%; object-fit: cover; border: 2px solid #e3b3ac; display: block; margin: 0 auto 8px;" />`
                  : ''
              }
              <span style="font-family: sans-serif; font-size: 18px; font-weight: 700; color: #e3b3ac;">${logoUrl ? '' : '✨ '}${businessName || 'הגלריה שלך'}</span>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px; text-align: center; color: #2a2420; font-size: 15px; line-height: 1.7;">
              <p style="margin: 0 0 8px;">היי ${clientName || ''}! 💛</p>
              ${personalNote ? `<p style="margin: 4px 0 8px; font-style: italic; color: #5a4f44;">${escapeHtml(personalNote)}</p>` : ''}
              <p style="margin: 0 0 8px;">התמונות הסופיות שלך אצל <b>${businessName || 'הגלריה שלך'}</b> מוכנות - ${count} תמונות מחכות בגלריה.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 24px auto 0;">
                <tr>
                  <td style="border-radius: 8px; background: linear-gradient(135deg, #e3b3ac, #c98f89);">
                    <a href="${galleryUrl}" style="display: inline-block; padding: 14px 32px; font-family: sans-serif; font-size: 15px; font-weight: 700; color: #20120f; text-decoration: none;">
                      צפייה והורדה
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  // אותו דפוס בדיוק כמו ClientInviteMessageCopy - גיבוי ידני (וואטסאפ/
  // מייל) למקרה שהשליחה האוטומטית (handleSendDeliveryNotification) נכשלת,
  // בלי לגרום לצלמת להקליד הודעה מאפס.
  async function handleCopyDeliveryMessage() {
    const galleryUrl = `${window.location.origin}/gallery/${galleryId}`;
    const notePart = personalNote ? `\n${personalNote}` : '';
    const message = `היי ${clientName || ''}! 💛${notePart}\n\nהתמונות הסופיות שלך אצל ${businessName || 'הגלריה שלך'} מוכנות - ${deliveredPhotos.length} תמונות מחכות בגלריה.\n\nקישור: ${galleryUrl}`;

    try {
      const html = buildDeliveryEmailHtml(galleryUrl, deliveredPhotos.length);
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([message], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
    } catch {
      await navigator.clipboard.writeText(message);
    }

    setDeliveryMessageCopied(true);
    setTimeout(() => setDeliveryMessageCopied(false), 2000);
  }

  async function handleSendReminder() {
    setReminderMessage('');
    setError('');
    setSendingReminder(true);

    const res = await fetch(`/api/galleries/${galleryId}/send-reminder`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setSendingReminder(false);

    if (!res.ok) {
      handleCooldownResponse('reminder', res, data);
      setError(data.error ?? 'שליחת התזכורת נכשלה');
      return;
    }

    if (data.emailSent) startCooldown('reminder', MANUAL_EMAIL_COOLDOWN_SECONDS);
    setReminderMessage(data.emailSent ? 'התזכורת נשלחה בהצלחה' : 'שליחת המייל נכשלה - ודאו ששירות המייל מוגדר');
  }

  async function handleSendReviewRequest() {
    setReviewMessage('');
    setError('');
    setSendingReview(true);

    const res = await fetch(`/api/galleries/${galleryId}/send-review-request`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setSendingReview(false);

    if (!res.ok) {
      handleCooldownResponse('review', res, data);
      setError(data.error ?? 'שליחת בקשת הביקורת נכשלה');
      return;
    }

    if (data.emailSent) startCooldown('review', MANUAL_EMAIL_COOLDOWN_SECONDS);
    setReviewMessage(data.emailSent ? 'בקשת הביקורת נשלחה בהצלחה' : 'שליחת המייל נכשלה - ודאו ששירות המייל מוגדר');
  }

  // toggle - פותח ללקוחה עריכה חוזרת של הבחירה בלי לשנות status (עדיין
  // 'completed') - ראו ההערה המלאה ב-supabase/schema.sql על
  // reopened_for_selection_at. בחשבון חינמי גלריה שנפתחה מחדש נספרת כפעילה,
  // אז השרת מחזיר שגיאה ברורה אם יש כבר גלריה פעילה אחרת. אותה קריאה גם
  // נועלת בחזרה אם כבר פתוחה.
  async function handleToggleReopenSelection() {
    setReopenMessage('');
    setError('');
    setTogglingReopen(true);

    const res = await fetch(`/api/galleries/${galleryId}/reopen-selection`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setTogglingReopen(false);

    if (!res.ok) {
      setError(data.error ?? 'עדכון מצב הבחירה נכשל');
      return;
    }

    setReopenedForSelectionAt(data.reopenedForSelectionAt ?? null);
    // פתיחה מחדש מאפסת את סימון "נמסר" (ספירת 30 הימים למחיקת המקור מתחילה מחדש)
    if ('deliveredAt' in data) setDeliveredAt(data.deliveredAt ?? null);
    setReopenMessage(data.reopenedForSelectionAt ? 'הלקוחה יכולה כעת לבחור שוב' : 'הבחירה ננעלה בחזרה');
  }

  async function handleDelete() {
    if (!window.confirm('למחוק את הגלריה הזו? כל התמונות, הבחירות והיסטוריית התשלומים יימחקו לצמיתות - אי אפשר לבטל את זה.')) return;

    setError('');
    setDeleting(true);
    try {
      const res = await fetch(`/api/galleries/${galleryId}`, { method: 'DELETE' });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? 'מחיקת הגלריה נכשלה');
        return;
      }

      router.push('/dashboard/galleries');
      router.refresh();
    } catch {
      setError('שגיאת רשת - בדקי את החיבור ונסי שוב');
    } finally {
      setDeleting(false);
    }
  }

  // קישור עם #payments (ממסך "היום"): הדפדפן מנסה לגלול לפני שהטופס נטען
  // (בזמן "טוען..." אין עדיין אלמנט כזה) - גוללים שוב אחרי הטעינה.
  useEffect(() => {
    if (loading || window.location.hash !== '#payments') return;
    const timer = setTimeout(() => document.getElementById('payments')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    return () => clearTimeout(timer);
  }, [loading]);

  if (loading) return <p style={{ color: theme.textMuted }}>טוען...</p>;

  if (notFound) {
    return (
      <div>
        <p style={{ color: theme.errorText, marginBottom: '1rem' }}>הגלריה לא נמצאה.</p>
        <Link href="/dashboard/galleries" style={{ color: theme.textMuted }}>
          חזרה לרשימת הגלריות
        </Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 420 }}>
      <h1 style={{ fontSize: 20, marginBottom: '1.5rem' }}>עריכת גלריה</h1>

      {accessCode && (
        <div style={{ background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 10, padding: '1rem 1.25rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <div style={{ fontSize: 12, color: theme.textMuted, marginBottom: '0.25rem' }}>קוד גישה</div>
              <div style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: 'bold', color: theme.gold, letterSpacing: 1 }}>{accessCode}</div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={async () => {
                  const galleryUrl = `${window.location.origin}/gallery/${galleryId}`;
                  await navigator.clipboard.writeText(`${galleryUrl}\nקוד גישה: ${accessCode}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                style={{ ...outlineButtonStyle, padding: '0.5rem 1rem' }}
              >
                {copied ? 'הועתק!' : 'העתקת קישור וקוד'}
              </button>
              <ClientInviteMessageCopy
                galleryId={galleryId}
                accessCode={accessCode}
                clientName={savedInvite.clientName}
                clientGender={savedInvite.clientGender}
                language={savedInvite.language}
                expiresAt={savedInvite.expiresAt || null}
                personalNote={personalNote || null}
                businessName={businessName}
                logoUrl={logoUrl}
                warnings={inviteWarnings}
              />
              <StageMessagesMenu
                galleryId={galleryId}
                accessCode={accessCode}
                clientName={savedInvite.clientName}
                clientGender={savedInvite.clientGender}
                language={savedInvite.language}
                expiresAt={savedInvite.expiresAt || null}
                businessName={businessName}
                logoUrl={logoUrl}
                deliveredCount={deliveredPhotos.length}
              />
            </div>
          </div>

          <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: `1px solid ${theme.border}`, fontSize: 12, color: theme.textMuted }}>
            {viewCount > 0
              ? `👁 הלקוחה פתחה את הגלריה ${viewCount} פעמים${lastViewedAt ? ` - לאחרונה ב-${toHebrewDateString(new Date(lastViewedAt))}` : ''}`
              : '👁 הלקוחה עדיין לא פתחה את הגלריה'}
          </div>
        </div>
      )}

      {/* בחירה במייל ללקוחות עם סינון - components/EmailSelectionPanel.tsx */}
      <EmailSelectionPanel galleryId={galleryId} />

      {/* בקשות הארכה מהלקוחה (אישור/דחייה) - components/ExtensionRequestsPanel.tsx */}
      <ExtensionRequestsPanel
        galleryId={galleryId}
        onApproved={(newExpiresAt, newStatus) => {
          // בלי loadGallery (שמציג "טוען..." ומאפס את הטופס) - רק התוקף והסטטוס
          setExpiresAt(newExpiresAt.slice(0, 10));
          // ההארכה אושרה מהטאב הזה - זה התוקף העדכני שהשמירה הבאה צריכה להשוות אליו
          setLoadedExpiresAt(newExpiresAt);
          if (newStatus) setStatus(newStatus);
        }}
      />

      {/* "מוכן עד" - התאריך שהלקוחה רואה אחרי שליחת הבחירה (lib/readyBy.ts) */}
      <ReadyBySection galleryId={galleryId} completed={status === 'completed' && !reopenedForSelectionAt} />

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          שם הלקוחה
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            style={inputStyle}
            required
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          אימייל הלקוחה
          <EmailInput
            value={clientEmail}
            onValueChange={setClientEmail}
            style={inputStyle}
            required
          />
        </label>

        <ClientGenderField value={clientGender} onChange={setClientGender} />

        <GalleryLanguageField value={language} onChange={setLanguage} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {additionalEmails.map((email, i) => (
            <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <EmailInput
                value={email}
                placeholder="כתובת מייל נוספת (למשל בן/בת משפחה)"
                onValueChange={(next) =>
                  setAdditionalEmails((prev) => prev.map((v, idx) => (idx === i ? next : v)))
                }
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => setAdditionalEmails((prev) => prev.filter((_, idx) => idx !== i))}
                title="הסרת כתובת זו"
                style={{ background: 'transparent', border: 'none', color: theme.textMuted, cursor: 'pointer', fontSize: 16 }}
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setAdditionalEmails((prev) => [...prev, ''])}
            style={{ ...outlineButtonStyle, alignSelf: 'flex-start', padding: '0.4rem 0.8rem', fontSize: 13 }}
          >
            + הוספת כתובת מייל נוספת
          </button>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          תמונות כלולות בחבילה
          <input
            type="number"
            min={0}
            value={includedPhotos}
            onChange={(e) => setIncludedPhotos(e.target.value)}
            style={inputStyle}
            required
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          מחיר החבילה (₪)
          <PriceInput
            value={basePrice}
            onChange={(e) => setBasePrice(e.target.value)}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          מחיר לתמונה נוספת (₪)
          <PriceInput
            value={extraPhotoPrice}
            onChange={(e) => setExtraPhotoPrice(e.target.value)}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          תוקף הגלריה (אופציונלי)
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          ימים לפני תפוגה לשליחת תזכורת (אופציונלי)
          <input
            type="number"
            min={1}
            value={reminderDays}
            onChange={(e) => setReminderDays(e.target.value)}
            placeholder="ברירת המחדל שלך מ-ההגדרות"
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          הקדשה / הערה ללקוחה (מופיעה במייל)
          <textarea
            value={personalNote}
            onChange={(e) => setPersonalNote(e.target.value)}
            placeholder="למשל: היה לי כיף גדול לצלם אתכם, מקווה שתהנו מהתמונות! 💕"
            rows={2}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          הערות פרטיות (רק את רואה, לא הלקוחה)
          <textarea
            value={photographerNotes}
            onChange={(e) => setPhotographerNotes(e.target.value)}
            placeholder="למשל: צולם בגן החורשה, ביקשה הדגשה על התמונות בשחור-לבן"
            rows={3}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </label>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
          <button type="submit" disabled={saving} style={{ ...goldButtonStyle, opacity: saving ? 0.6 : 1 }}>
            {saving ? 'שומרת...' : saveSuccess ? '✓ נשמר בהצלחה' : 'שמירת שינויים'}
          </button>
          <button
            type="button"
            onClick={() => (inviteWarnings.length > 0 ? setShowInviteWarnings(true) : handleResendInvite())}
            disabled={resending || cooldownLeft('invite') > 0}
            style={{ ...outlineButtonStyle, opacity: resending || cooldownLeft('invite') > 0 ? 0.6 : 1 }}
          >
            {sendButtonLabel('invite', resending, 'שליחת הזמנה מחדש')}
          </button>
          {showInviteWarnings && inviteWarnings.length > 0 && (
            <InviteSanityWarnings
              warnings={inviteWarnings}
              confirmLabel="לשלוח בכל זאת"
              onConfirm={() => {
                setShowInviteWarnings(false);
                handleResendInvite();
              }}
              onCancel={() => setShowInviteWarnings(false)}
            />
          )}
          {expiresAt && (
            <button
              type="button"
              onClick={handleSendReminder}
              disabled={sendingReminder || cooldownLeft('reminder') > 0}
              title="שולחת עכשיו את אותה תזכורת תפוגה שנשלחת אוטומטית, בלי לחכות לתזמון היומי"
              style={{ ...outlineButtonStyle, opacity: sendingReminder || cooldownLeft('reminder') > 0 ? 0.6 : 1 }}
            >
              {sendButtonLabel('reminder', sendingReminder, '🔔 שליחת תזכורת עכשיו')}
            </button>
          )}
          {deliveredAt && reviewLink && (
            <button
              type="button"
              onClick={handleSendReviewRequest}
              disabled={sendingReview || cooldownLeft('review') > 0}
              title="שולחת ללקוחה מייל עם בקשה חמה לביקורת, כולל הקישור שהגדרת בהגדרות"
              style={{ ...outlineButtonStyle, borderColor: theme.gold, color: theme.gold, opacity: sendingReview || cooldownLeft('review') > 0 ? 0.6 : 1 }}
            >
              {sendButtonLabel('review', sendingReview, '📝 בקשת ביקורת')}

            </button>
          )}
          {/* אחרי שתמונות המקור נמחקו (originalsCleanedUpAt) אין מה לבחור מתוכו -
              מסתירים את הפתיחה מחדש (השרת גם דוחה), אבל נעילה בחזרה תמיד זמינה. */}
          {status === 'completed' && (reopenedForSelectionAt || !originalsCleanedUpAt) && (
            <button
              type="button"
              onClick={handleToggleReopenSelection}
              disabled={togglingReopen}
              title={
                reopenedForSelectionAt
                  ? 'נועלת את הבחירה בחזרה - הלקוחה לא תוכל לשנות אותה יותר'
                  : 'מאפשרת ללקוחה לערוך את הבחירה שלה שוב, בלי לפתוח גלריה חדשה'
              }
              style={{
                ...outlineButtonStyle, opacity: togglingReopen ? 0.6 : 1,
                borderColor: theme.gold, color: theme.gold,
              }}
            >
              {togglingReopen ? 'מעדכנת...' : reopenedForSelectionAt ? '🔒 נעילת הבחירה בחזרה' : '🔓 לאפשר ללקוחה לבחור שוב'}
            </button>
          )}
          <Link
            href={`/dashboard/galleries/new?fromGallery=${galleryId}`}
            title="פתיחת גלריה חדשה עם אותה חבילה (תמונות כלולות ומחירים) - ללקוחה חדשה"
            style={{ ...outlineButtonStyle, textDecoration: 'none' }}
          >
            שכפול גלריה ללקוחה חדשה
          </Link>
          <Link href="/dashboard/galleries" style={{ ...outlineButtonStyle, textDecoration: 'none' }}>
            ביטול
          </Link>
        </div>

        {deliveredAt && !reviewLink && (
          <p style={{ color: theme.textFaint, fontSize: 12, marginTop: '0.5rem' }}>
            רוצה לבקש ביקורת מהלקוחה? הגדירי קישור לביקורת <Link href="/dashboard/settings" style={{ color: theme.gold }}>בהגדרות</Link>.
          </p>
        )}
      </form>

      {resendMessage && (
        <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          {resendMessage}
        </p>
      )}

      {reminderMessage && (
        <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          {reminderMessage}
        </p>
      )}

      {reviewMessage && (
        <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          {reviewMessage}
        </p>
      )}

      {reopenMessage && (
        <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          {reopenMessage}
        </p>
      )}

      {status === 'completed' && reopenedForSelectionAt && !reopenMessage && (
        <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          הבחירה פתוחה כרגע לעריכה חוזרת ע"י הלקוחה.
        </p>
      )}

      {error && (
        <p style={{ background: theme.errorBg, color: theme.errorText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
          {error}
        </p>
      )}

      {/* id="payments" - יעד הקישור "רישום תשלום" ממסך "היום" (app/dashboard/today) */}
      <div id="payments" style={{ scrollMarginTop: '1rem' }}>
        <GalleryPaymentsSection galleryId={galleryId} />
      </div>

      <div style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: `1px solid ${theme.border}` }}>
        <h2 style={{ fontFamily: theme.fontSerif, fontSize: 17, marginBottom: '0.5rem' }}>תמונות שנבחרו</h2>
        <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: '1rem' }}>
          מיון אוטומטי מול תיקייה מקומית (Chrome/Edge) - מעתיק לתת-תיקיות ביעד: Selected (נבחרו),
          Maybe (אולי), Gift (תמונות מתנה) ו-Extras (לא סומנו בכלל), או הורדת כל התמונות שנבחרו כקובץ ZIP אחד.
          תמונות מתנה נכללות תמיד גם בייצוא וגם ב-ZIP.
        </p>
        <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: '1rem' }}>
          🎁 רוצה להעניק ללקוחה תמונת מתנה (לא נספרת בחבילה ולא בחיוב)?{' '}
          <Link href={`/dashboard/upload/${galleryId}`} style={{ color: theme.gold, textDecoration: 'underline' }}>
            סמני אותה בסקירת התמונות
          </Link>
        </p>
        <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: '1rem' }}>
          🧹 לפני ששולחים ללקוחה - תמונות כמעט כפולות או מטושטשות?{' '}
          <Link href={`/dashboard/galleries/${galleryId}/before-send`} style={{ color: theme.gold, textDecoration: 'underline' }}>
            בדיקה והסתרה מהלקוחה
          </Link>
        </p>
        <MagicButton galleryId={galleryId} />
        <LightroomNamesCopy galleryId={galleryId} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.4rem', marginTop: '0.75rem' }}>
          <a
            href={`/api/galleries/${galleryId}/selections-export`}
            style={{ color: theme.textMuted, fontSize: 13, textDecoration: 'underline' }}
          >
            הורדת רשימת הבחירה כקובץ CSV
          </a>
          <a
            href={`/api/galleries/${galleryId}/lightroom-export`}
            style={{ color: theme.textMuted, fontSize: 13, textDecoration: 'underline' }}
          >
            ייצוא ל-Lightroom/Capture One (CSV)
          </a>
        </div>
      </div>

      <div style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: `1px solid ${theme.border}` }}>
        <h2 style={{ fontFamily: theme.fontSerif, fontSize: 17, marginBottom: '0.5rem' }}>מסירת תמונות סופיות</h2>
        <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: '1rem' }}>
          העלאת התמונות הערוכות הסופיות - הלקוחה תוכל לצפות ולהוריד אותן (בודדת או כ-ZIP) מאותו קישור וקוד גישה.
        </p>

        {/* מחיקת מקור אוטומטית 30 יום אחרי מסירה (app/api/cron/tick/route.ts) -
            רק שקיפות, אין כאן שום כפתור/פעולה - זו עבודת רקע יומית. */}
        {deliveredAt && !originalsCleanedUpAt && canDeliverFinals({ status, reopened_for_selection_at: reopenedForSelectionAt }) && (
          <p style={{ color: theme.textFaint, fontSize: 12, marginBottom: '1rem' }}>
            💡 תמונות המקור (הלא-ערוכות) יימחקו אוטומטית ב-
            {toHebrewDateString(new Date(new Date(deliveredAt).getTime() + 30 * 24 * 60 * 60 * 1000))}
            {' '}כדי לפנות מקום באחסון - התמונות הערוכות שהעלית ללקוחה לא נמחקות.
          </p>
        )}
        {originalsCleanedUpAt && (
          <p style={{ color: theme.textFaint, fontSize: 12, marginBottom: '1rem' }}>
            💡 תמונות המקור (הלא-ערוכות) נמחקו אוטומטית ב-{toHebrewDateString(new Date(originalsCleanedUpAt))} כדי לפנות מקום באחסון.
          </p>
        )}

        {/* מסירה (העלאה ראשונה מסמנת "נמסר") מתחילה את ספירת 30 הימים למחיקת
            המקור - רק אחרי שהלקוחה סיימה לבחור. השרת אוכף גם הוא
            (.../final-photos/presign-upload). */}
        {canDeliverFinals({ status, reopened_for_selection_at: reopenedForSelectionAt }) ? (
          <label
            style={{
              ...outlineButtonStyle,
              display: 'inline-block',
              cursor: uploadingFinal ? 'default' : 'pointer',
              opacity: uploadingFinal ? 0.6 : 1,
            }}
          >
            {uploadingFinal ? 'מעלה...' : '+ העלאת תמונות סופיות'}
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleUploadFinalPhotos}
              disabled={uploadingFinal}
              style={{ display: 'none' }}
            />
          </label>
        ) : (
          <p style={{ background: theme.warningBg, color: theme.warningText, padding: '0.75rem 1rem', borderRadius: 8, fontSize: 13 }}>
            {status === 'completed'
              ? 'הבחירה פתוחה כרגע מחדש ללקוחה - אפשר יהיה להעלות תמונות סופיות אחרי שתסיים לבחור שוב (או אחרי שתנעלי את הבחירה בחזרה).'
              : 'אפשר להעלות תמונות סופיות רק אחרי שהלקוחה מסיימת לבחור - המסירה מתחילה את ספירת 30 הימים עד מחיקת תמונות המקור.'}
          </p>
        )}

        {!loadingDelivered && deliveredPhotos.length > 0 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
              gap: '0.6rem',
              marginTop: '1rem',
            }}
          >
            {deliveredPhotos.map((photo) => (
              <div key={photo.id} style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: `1px solid ${theme.border}` }}>
                {photo.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.url} alt={photo.filename} style={{ width: '100%', height: 110, objectFit: 'cover', display: 'block' }} />
                ) : (
                  <div style={{ width: '100%', height: 110, background: theme.panelInput }} />
                )}
                <button
                  onClick={() => handleDeleteFinalPhoto(photo)}
                  disabled={deletingFinalId === photo.id}
                  title="מחיקת התמונה"
                  style={{
                    position: 'absolute', top: 4, left: 4, width: 26, height: 26, borderRadius: '50%',
                    background: 'rgba(0,0,0,0.65)', color: '#fff', border: 'none', cursor: 'pointer',
                    opacity: deletingFinalId === photo.id ? 0.5 : 1, fontSize: 14, lineHeight: '26px', padding: 0,
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {deliveredPhotos.length > 0 && (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1rem' }}>
            <button
              type="button"
              onClick={handleSendDeliveryNotification}
              disabled={notifying || cooldownLeft('delivery') > 0}
              style={{ ...outlineButtonStyle, opacity: notifying || cooldownLeft('delivery') > 0 ? 0.6 : 1, borderColor: theme.gold, color: theme.gold }}
            >
              {sendButtonLabel('delivery', notifying, '🔔 שליחת התראה - התמונות מוכנות')}
            </button>
            <button
              type="button"
              onClick={handleCopyDeliveryMessage}
              title="גיבוי ידני למקרה שהמייל האוטומטי לא נשלח/הגיע - הודעה מוכנה להדבקה בוואטסאפ או במייל"
              style={outlineButtonStyle}
            >
              {deliveryMessageCopied ? 'הועתק!' : '✎ העתקת הודעה מוכנה לשליחה'}
            </button>
          </div>
        )}

        {/* התאמת הסופיות לבחירה + "מסירה ללקוחה ✓" - components/DeliveryMatchPanel.tsx */}
        {!loadingDelivered && (
          <DeliveryMatchPanel
            galleryId={galleryId}
            finalFilenames={deliveredPhotos.map((p) => p.filename)}
            deliveredAt={deliveredAt}
            cooldownLeft={cooldownLeft('delivery')}
            onDelivered={setDeliveredAt}
            onNotificationResult={({ emailSent, retryAfterSeconds }) => {
              if (emailSent) startCooldown('delivery', MANUAL_EMAIL_COOLDOWN_SECONDS);
              else if (retryAfterSeconds) startCooldown('delivery', retryAfterSeconds);
            }}
          />
        )}

        {notifyMessage && (
          <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
            {notifyMessage}
          </p>
        )}

        {finalError && (
          <p style={{ background: theme.errorBg, color: theme.errorText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1rem' }}>
            {finalError}
          </p>
        )}
      </div>

      <div style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: `1px solid ${theme.border}` }}>
        <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: '0.75rem' }}>
          מחיקת גלריה מוחקת לצמיתות את כל התמונות, הבחירות, ופרטי הלקוחה - אי אפשר לשחזר.
        </p>
        <button
          onClick={handleDelete}
          disabled={deleting}
          style={{
            background: 'transparent',
            border: `1px solid ${theme.errorText}`,
            color: theme.errorText,
            borderRadius: 4,
            padding: '0.6rem 1.1rem',
            cursor: 'pointer',
            opacity: deleting ? 0.6 : 1,
          }}
        >
          {deleting ? 'מוחקת...' : 'מחיקת גלריה'}
        </button>
      </div>
    </div>
  );
}
