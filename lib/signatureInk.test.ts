import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { signatureHasInk } from './signatureInk';

async function pngDataUrl(width: number, height: number, draw: boolean): Promise<string> {
  const pixels = Buffer.alloc(width * height * 4, 0);
  if (draw) {
    for (let x = 10; x < width - 10; x++) {
      const i = (Math.floor(height / 2) * width + x) * 4;
      pixels[i] = 29; pixels[i + 1] = 42; pixels[i + 2] = 74; pixels[i + 3] = 255;
    }
  }
  const png = await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

describe('signatureHasInk', () => {
  it('קנבס ריק בגודל אמיתי - אין חתימה (גם כשה-PNG ארוך מ-1000 תווים)', async () => {
    const blank = await pngDataUrl(1400, 340, false);
    expect(await signatureHasInk(blank)).toBe(false);
  });

  it('קנבס עם קו - יש חתימה', async () => {
    expect(await signatureHasInk(await pngDataUrl(1400, 340, true))).toBe(true);
  });

  it('לא PNG תקין - אין חתימה', async () => {
    expect(await signatureHasInk('data:image/png;base64,AAAA')).toBe(false);
  });
});
