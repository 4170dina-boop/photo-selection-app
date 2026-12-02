import sharp from 'sharp';

// בדיקה בשרת שבתמונת החתימה (data URL של PNG מהקנבס) יש קו בפועל.
// קנבס ריק שקוף לגמרי: ערוץ השקיפות (alpha) הוא 0 בכל הפיקסלים.
// קנבס בלי ערוץ שקיפות: בודקים שיש הבדל בין הפיקסל הכהה לבהיר.
export async function signatureHasInk(dataUrl: string): Promise<boolean> {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  try {
    const { channels } = await sharp(Buffer.from(base64, 'base64')).stats();
    if (channels.length === 4 || channels.length === 2) {
      return channels[channels.length - 1].max > 0;
    }
    return channels.some((c) => c.max - c.min > 32);
  } catch {
    // לא PNG תקין
    return false;
  }
}
