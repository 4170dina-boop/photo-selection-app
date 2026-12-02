import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMail = vi.fn();
const createTransport = vi.fn(() => ({ sendMail }));
vi.mock('nodemailer', () => ({ default: { createTransport } }));

const ENV_KEYS = ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'RESEND_API_KEY'] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  sendMail.mockReset();
  createTransport.mockClear();
  vi.resetModules();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

describe('gmailConfig', () => {
  it('דורש גם כתובת וגם סיסמת אפליקציה, ומסיר רווחים מהסיסמה', async () => {
    const { gmailConfig } = await import('./gmailTransport');
    delete process.env.GMAIL_USER;
    process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
    expect(gmailConfig()).toBeNull();
    process.env.GMAIL_USER = ' studio@gmail.com ';
    expect(gmailConfig()).toEqual({ user: 'studio@gmail.com', pass: 'abcdefghijklmnop' });
  });
});

describe('sendEmail דרך Gmail', () => {
  it('כשמוגדר Gmail - שולח דרכו ולא דרך Resend, עם שם תצוגה, reply-to וקבצים', async () => {
    process.env.GMAIL_USER = 'studio@gmail.com';
    process.env.GMAIL_APP_PASSWORD = 'abcdefghijklmnop';
    process.env.RESEND_API_KEY = 're_test_key';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    sendMail.mockResolvedValue({ messageId: 'x' });

    const { sendShootConfirmationEmail } = await import('./email');
    const result = await sendShootConfirmationEmail({
      to: 'client@example.com',
      clientName: 'רחל',
      businessName: 'סטודיו "אור"',
      shootDate: '2026-12-15',
      startTime: '10:00',
      location: 'פארק',
      replyTo: 'me@example.com',
    });

    expect(result).toEqual({ sent: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'studio@gmail.com', pass: 'abcdefghijklmnop' } }));
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('client@example.com');
    expect(mail.from).toBe('"סטודיו אור" <studio@gmail.com>');
    expect(mail.replyTo).toBe('me@example.com');
    expect(mail.html).toContain('רחל');
  });

  it('כישלון SMTP חוזר כ-{ sent: false } ולא זורק', async () => {
    process.env.GMAIL_USER = 'studio@gmail.com';
    process.env.GMAIL_APP_PASSWORD = 'abcdefghijklmnop';
    sendMail.mockRejectedValue(new Error('Invalid login'));
    const { sendViaGmail } = await import('./gmailTransport');
    const res = await sendViaGmail({ user: 'studio@gmail.com', pass: 'x' }, { to: 'a@b.co', subject: 's', html: 'h', from: 'studio@gmail.com' });
    expect(res).toEqual({ sent: false, error: 'Invalid login' });
  });

  it('קבצים מצורפים עוברים כ-base64 עם cid', async () => {
    sendMail.mockResolvedValue({});
    const { sendViaGmail } = await import('./gmailTransport');
    await sendViaGmail(
      { user: 'studio@gmail.com', pass: 'x' },
      { to: 'a@b.co', subject: 's', html: 'h', from: 'studio@gmail.com', attachments: [{ filename: '001.jpg', content: 'QUJD', contentType: 'image/jpeg', cid: 'p1' }] }
    );
    expect(sendMail.mock.calls[0][0].attachments).toEqual([{ filename: '001.jpg', content: 'QUJD', encoding: 'base64', contentType: 'image/jpeg', cid: 'p1' }]);
  });
});
