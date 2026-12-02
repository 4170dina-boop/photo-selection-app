import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTRACT_BODY,
  fillContractPlaceholders,
  isMissingTableError,
  validateContractText,
  validateSignature,
} from './contracts';

const values = {
  clientName: 'רחל כהן',
  businessName: 'סטודיו אור',
  shootDate: 'יום שלישי, 15.12.2026',
  shootTime: '10:00',
  location: 'פארק הירקון',
  today: '2.12.2026',
};

describe('fillContractPlaceholders', () => {
  it('ממלא את כל המשתנים, גם כשמופיעים כמה פעמים', () => {
    const out = fillContractPlaceholders('{שם_הלקוחה} / {שם_הלקוחה} · {שם_העסק} · {תאריך_הצילום} {שעת_הצילום} · {מיקום} · {תאריך_היום}', values);
    expect(out).toBe('רחל כהן / רחל כהן · סטודיו אור · יום שלישי, 15.12.2026 10:00 · פארק הירקון · 2.12.2026');
  });

  it('בלי צילום - קו ריק למילוי במקום משתנה', () => {
    const out = fillContractPlaceholders('{תאריך_הצילום} {מיקום}', { ...values, shootDate: null, location: '' });
    expect(out).toBe('___ ___');
  });

  it('התבנית ברירת המחדל לא משאירה משתנים לא ממולאים', () => {
    expect(fillContractPlaceholders(DEFAULT_CONTRACT_BODY, values)).not.toMatch(/\{[^}]+\}/);
  });
});

describe('validateContractText', () => {
  it('מנקה רווחים ומאחד סופי שורה', () => {
    expect(validateContractText(' הסכם ', 'שורה\r\nשנייה ')).toEqual({ ok: true, title: 'הסכם', body: 'שורה\nשנייה' });
  });

  it('דוחה כותרת או נוסח ריקים', () => {
    expect(validateContractText('', 'x').ok).toBe(false);
    expect(validateContractText('x', '   ').ok).toBe(false);
  });
});

describe('validateSignature', () => {
  const sig = 'data:image/png;base64,' + 'A'.repeat(2000);

  it('מקבל שם, אישור וחתימה תקינים', () => {
    expect(validateSignature({ signerName: '  רחל   כהן ', agreed: true, signature: sig })).toEqual({ ok: true, signerName: 'רחל כהן', signature: sig });
  });

  it('דורש אישור מפורש', () => {
    expect(validateSignature({ signerName: 'רחל כהן', agreed: 'true', signature: sig }).ok).toBe(false);
  });

  it('דוחה חתימה ריקה, לא PNG או שם קצר', () => {
    expect(validateSignature({ signerName: 'רחל כהן', agreed: true, signature: 'data:image/png;base64,AAAA' }).ok).toBe(false);
    expect(validateSignature({ signerName: 'רחל כהן', agreed: true, signature: 'data:image/svg+xml;base64,' + 'A'.repeat(2000) }).ok).toBe(false);
    expect(validateSignature({ signerName: 'ר', agreed: true, signature: sig }).ok).toBe(false);
  });
});

describe('isMissingTableError', () => {
  it('מזהה טבלה חסרה', () => {
    expect(isMissingTableError({ code: '42P01' })).toBe(true);
    expect(isMissingTableError({ code: 'PGRST205', message: "Could not find the table 'public.contracts'" })).toBe(true);
    expect(isMissingTableError({ code: '23505' })).toBe(false);
    expect(isMissingTableError(null)).toBe(false);
  });
});
