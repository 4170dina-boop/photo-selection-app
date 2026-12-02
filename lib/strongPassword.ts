// יצירת סיסמה חזקה אקראית (components/StrongPasswordSuggest.tsx) - בהרשמה,
// באיפוס סיסמה ובשינוי סיסמה בהגדרות. משתמש ב-crypto.getRandomValues (אקראיות
// קריפטוגרפית, לא Math.random), עם דחייה של ערכים חורגים כדי שכל תו יהיה
// בהסתברות שווה. בלי תווים שקל לבלבל (O/0, l/1/I) - כדי שאפשר יהיה גם להקליד.

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%*?-_';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

export const STRONG_PASSWORD_LENGTH = 16;

type RandomSource = (array: Uint32Array) => Uint32Array;

function defaultRandom(array: Uint32Array): Uint32Array {
  return globalThis.crypto.getRandomValues(array);
}

// מספר אקראי אחיד ב-[0, max)
function randomInt(max: number, random: RandomSource): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    random(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

function pick(chars: string, random: RandomSource): string {
  return chars[randomInt(chars.length, random)];
}

export function generateStrongPassword(length = STRONG_PASSWORD_LENGTH, random: RandomSource = defaultRandom): string {
  const size = Math.max(length, 8);
  // לפחות תו אחד מכל סוג, והשאר מכל התווים
  const chars = [pick(LOWER, random), pick(UPPER, random), pick(DIGITS, random), pick(SYMBOLS, random)];
  while (chars.length < size) chars.push(pick(ALL, random));
  // ערבוב Fisher-Yates, כדי שהתווים המחייבים לא יהיו תמיד בהתחלה
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, random);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
