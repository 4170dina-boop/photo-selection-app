import { describe, it, expect } from 'vitest';
import { buildBeforeSendReport, clientPhotoNumbers, pickSharpest, type BeforeSendPhoto } from './beforeSend';

const H0 = '0000000000000000';
const H3 = '0000000000000007'; // 3 ביטים שונים מ-H0
const HFAR = 'ffffffffffffffff';

const t = (s: number) => new Date(Date.UTC(2024, 5, 1, 18, 0, s)).toISOString();

function photo(id: string, number: number, extra: Partial<BeforeSendPhoto> = {}): BeforeSendPhoto {
  return { id, number, sharpness: null, phash: null, takenAt: null, ...extra };
}

describe('pickSharpest', () => {
  it('picks the highest score', () => {
    const scores = new Map<string, number | null>([['a', 50], ['b', 300], ['c', 120]]);
    expect(pickSharpest(['a', 'b', 'c'], scores)).toBe('b');
  });
  it('treats missing scores as lowest and keeps the first on ties', () => {
    expect(pickSharpest(['a', 'b'], new Map([['a', null], ['b', 10]]))).toBe('b');
    expect(pickSharpest(['a', 'b'], new Map([['a', null], ['b', null]]))).toBe('a');
    expect(pickSharpest(['a', 'b'], new Map([['a', 10], ['b', 10]]))).toBe('a');
  });
});

describe('buildBeforeSendReport', () => {
  it('groups near-identical bursts and marks the sharpest', () => {
    const report = buildBeforeSendReport(
      [
        photo('1', 1, { phash: H0, takenAt: t(0), sharpness: 150 }),
        photo('2', 2, { phash: H3, takenAt: t(1), sharpness: 400 }),
        photo('3', 3, { phash: H0, takenAt: t(2), sharpness: 200 }),
        photo('4', 4, { phash: HFAR, takenAt: t(3), sharpness: 500 }),
      ],
      100
    );
    expect(report.similarGroups).toEqual([{ ids: ['1', '2', '3'], bestId: '2' }]);
    expect(report.blurry).toEqual([]);
  });

  it('lists blurry photos from lowest score, with a level', () => {
    const report = buildBeforeSendReport(
      [
        photo('a', 1, { sharpness: 80 }),
        photo('b', 2, { sharpness: 20 }),
        photo('c', 3, { sharpness: 100 }), // בדיוק על הסף - לא מטושטשת
        photo('d', 4, { sharpness: null }), // אין ציון - לא מציעים
      ],
      100
    );
    expect(report.blurry).toEqual([
      { id: 'b', level: 'veryLow' },
      { id: 'a', level: 'low' },
    ]);
  });

  it('returns nothing for photos without hashes or scores', () => {
    const report = buildBeforeSendReport([photo('a', 1), photo('b', 2)], 100);
    expect(report).toEqual({ similarGroups: [], blurry: [] });
  });
});

describe('clientPhotoNumbers', () => {
  it('numbers by upload order, hidden photos included (stable numbers)', () => {
    const numbers = clientPhotoNumbers(['x', 'y', 'z']);
    expect(numbers.get('x')).toBe(1);
    expect(numbers.get('z')).toBe(3);
  });
});
