import { describe, expect, it } from 'vitest';
import {
  addWorkingDays,
  computeReadyByDate,
  formatReadyByHe,
  isValidDateString,
  isWorkingDayIsrael,
  parseReadyDays,
  parseStoredReadyBy,
  readyByClientText,
} from './readyBy';

describe('isWorkingDayIsrael', () => {
  it('ראשון-חמישי הם ימי עבודה, שישי ושבת לא', () => {
    expect(isWorkingDayIsrael('2026-12-06')).toBe(true); // ראשון
    expect(isWorkingDayIsrael('2026-12-10')).toBe(true); // חמישי
    expect(isWorkingDayIsrael('2026-12-11')).toBe(false); // שישי
    expect(isWorkingDayIsrael('2026-12-12')).toBe(false); // שבת
  });

  it('יום טוב אינו יום עבודה', () => {
    expect(isWorkingDayIsrael('2027-04-22')).toBe(false); // פסח, ט״ו ניסן תשפ״ז (חמישי)
  });
});

describe('addWorkingDays', () => {
  it('לא סופר את היום עצמו', () => {
    expect(addWorkingDays('2026-12-06', 1)).toBe('2026-12-07');
  });

  it('מדלג על שישי ושבת', () => {
    // חמישי + 1 יום עבודה = ראשון
    expect(addWorkingDays('2026-12-10', 1)).toBe('2026-12-13');
    // רביעי + 5 = רביעי הבא
    expect(addWorkingDays('2026-12-02', 5)).toBe('2026-12-09');
  });

  it('בחירה שנשלחה בשבת נספרת מראשון', () => {
    expect(addWorkingDays('2026-12-12', 1)).toBe('2026-12-13');
  });

  it('מדלג על יום טוב', () => {
    // רביעי 21.4.2027 + 1: חמישי פסח, שישי, שבת -> ראשון 25.4
    expect(addWorkingDays('2027-04-21', 1)).toBe('2027-04-25');
  });

  it('0 ימים = אותו יום', () => {
    expect(addWorkingDays('2026-12-06', 0)).toBe('2026-12-06');
  });
});

describe('computeReadyByDate', () => {
  it('לפי התאריך בישראל ולא לפי UTC', () => {
    // 22:30 UTC ברביעי = כבר חמישי בישראל -> +1 יום עבודה = ראשון
    expect(computeReadyByDate(new Date('2026-12-09T22:30:00Z'), 1)).toBe('2026-12-13');
  });
});

describe('parseReadyDays', () => {
  it('מקבל מספר שלם חיובי עד התקרה', () => {
    expect(parseReadyDays(14)).toBe(14);
    expect(parseReadyDays('7')).toBe(7);
  });

  it('ריק/0/שלילי/שבר/גדול מדי = כבוי', () => {
    expect(parseReadyDays('')).toBeNull();
    expect(parseReadyDays(0)).toBeNull();
    expect(parseReadyDays(-3)).toBeNull();
    expect(parseReadyDays(2.5)).toBeNull();
    expect(parseReadyDays(1000)).toBeNull();
    expect(parseReadyDays(null)).toBeNull();
  });
});

describe('isValidDateString', () => {
  it('רק תאריך אמיתי בפורמט YYYY-MM-DD', () => {
    expect(isValidDateString('2026-12-15')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('15.12.2026')).toBe(false);
    expect(isValidDateString(null)).toBe(false);
  });
});

describe('parseStoredReadyBy', () => {
  it('קורא JSON תקין ומתעלם מערך פגום', () => {
    expect(parseStoredReadyBy('{"date":"2026-12-15","manual":true}')).toEqual({ date: '2026-12-15', manual: true });
    expect(parseStoredReadyBy('{"date":"2026-12-15"}')).toEqual({ date: '2026-12-15', manual: false });
    expect(parseStoredReadyBy('not json')).toBeNull();
    expect(parseStoredReadyBy('{"date":"bad"}')).toBeNull();
    expect(parseStoredReadyBy(null)).toBeNull();
  });
});

describe('formatReadyByHe / readyByClientText', () => {
  it('כולל יום בשבוע, תאריך עברי ותאריך לועזי', () => {
    const text = formatReadyByHe('2026-12-15');
    expect(text.startsWith('יום שלישי, ')).toBe(true);
    expect(text).toContain('ה׳ בטבת תשפ״ז');
    expect(text.endsWith('(15.12.2026)')).toBe(true);
  });

  it('הטקסט ללקוחה כולל בעז״ה בלנ״ד', () => {
    expect(readyByClientText('2026-12-15')).toContain('בעז״ה בלנ״ד');
  });
});
