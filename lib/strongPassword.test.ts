import { describe, expect, it } from 'vitest';
import { STRONG_PASSWORD_LENGTH, generateStrongPassword } from './strongPassword';

describe('generateStrongPassword', () => {
  it('באורך הנכון, עם אות קטנה, גדולה, ספרה וסימן', () => {
    for (let i = 0; i < 200; i++) {
      const pw = generateStrongPassword();
      expect(pw).toHaveLength(STRONG_PASSWORD_LENGTH);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[2-9]/);
      expect(pw).toMatch(/[!@#$%*?\-_]/);
    }
  });

  it('בלי תווים שקל לבלבל', () => {
    for (let i = 0; i < 200; i++) expect(generateStrongPassword()).not.toMatch(/[O0lI1]/);
  });

  it('כל פעם סיסמה אחרת', () => {
    const set = new Set(Array.from({ length: 100 }, () => generateStrongPassword()));
    expect(set.size).toBe(100);
  });

  it('לפחות 8 תווים גם אם מבקשים פחות', () => {
    expect(generateStrongPassword(4)).toHaveLength(8);
  });
});
