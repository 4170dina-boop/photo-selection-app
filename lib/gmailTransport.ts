// שליחת מייל דרך Gmail (SMTP עם "סיסמת אפליקציה"), חלופה ל-Resend למי שאין
// לה עדיין דומיין מאומת. מופעל אוטומטית כשמוגדרים ב-Vercel שני משתני הסביבה
// GMAIL_USER (כתובת ה-Gmail) ו-GMAIL_APP_PASSWORD (סיסמת אפליקציה בת 16 תווים
// מ-myaccount.google.com/apppasswords - לא הסיסמה הרגילה). כשהם מוגדרים,
// lib/email.ts שולח דרכם במקום דרך Resend.
//
// מגבלות Gmail: כ-500 נמענים ביום לחשבון רגיל, עד 25MB למייל. כתובת השולח
// תמיד כתובת ה-Gmail עצמה (Gmail דורס From אחר), רק שם התצוגה משתנה.
import nodemailer from 'nodemailer';
import type Mail from 'nodemailer/lib/mailer';

export interface GmailConfig {
  user: string;
  pass: string;
}

// נקרא בכל שליחה (לא בטעינת המודול) - כדי ששינוי משתני סביבה בטסטים ייקלט
export function gmailConfig(): GmailConfig | null {
  const user = process.env.GMAIL_USER?.trim();
  // Google מציגה את הסיסמה בקבוצות של 4 עם רווחים - מסירים אותם
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!user || !pass) return null;
  return { user, pass };
}

export function isGmailConfigured(): boolean {
  return gmailConfig() !== null;
}

export interface GmailMessage {
  to: string;
  subject: string;
  html: string;
  from: string; // כותרת From מוכנה ('"שם" <user@gmail.com>')
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType?: string; cid?: string }[];
  timeoutMs?: number;
}

let cached: { key: string; transport: Mail } | null = null;

function transportFor(config: GmailConfig, timeoutMs: number): Mail {
  const key = `${config.user}:${config.pass}:${timeoutMs}`;
  if (cached?.key === key) return cached.transport;
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  });
  cached = { key, transport };
  return transport;
}

// לעולם לא זורקת - כמו sendEmail ב-lib/email.ts, כל כישלון חוזר כ-{ sent: false }
export async function sendViaGmail(config: GmailConfig, message: GmailMessage): Promise<{ sent: boolean; error?: string }> {
  try {
    const transport = transportFor(config, message.timeoutMs ?? 15_000);
    await transport.sendMail({
      from: message.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      replyTo: message.replyTo,
      attachments: message.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
        encoding: 'base64',
        ...(a.contentType ? { contentType: a.contentType } : {}),
        ...(a.cid ? { cid: a.cid } : {}),
      })),
    });
    return { sent: true };
  } catch (err) {
    const message_ = err instanceof Error ? err.message : String(err);
    console.error(`[email/gmail] שליחת מייל ל-${message.to} נכשלה: ${message_}`);
    return { sent: false, error: message_ };
  }
}
