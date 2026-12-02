// חילוץ טקסט מקובץ חוזה שהצלמת מעלה (Word / PDF / טקסט) לתבנית החוזה
// (components/ContractFileImport.tsx). כאן רק הלוגיקה הטהורה - בדיקת סוג
// הקובץ והמרת XML של Word לטקסט - כדי שאפשר יהיה לבדוק ב-vitest.
// נשמר רק הטקסט, לא העיצוב (גופנים, טבלאות, תמונות).

export const CONTRACT_FILE_MAX_BYTES = 15 * 1024 * 1024;

export type ContractFileKind = 'docx' | 'pdf' | 'text' | 'doc' | 'unsupported';

export function contractFileKind(name: string, mimeType = ''): ContractFileKind {
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx') || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (lower.endsWith('.txt') || mimeType === 'text/plain') return 'text';
  // Word ישן (97-2003) - פורמט בינארי שאי אפשר לקרוא בדפדפן בקלות
  if (lower.endsWith('.doc') || mimeType === 'application/msword') return 'doc';
  return 'unsupported';
}

export const CONTRACT_FILE_ACCEPT = '.docx,.pdf,.txt,.doc';

function decodeXmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    const code = ent.startsWith('#x') ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
}

// word/document.xml -> טקסט: פסקה (<w:p>) = שורה, <w:tab/> = טאב,
// <w:br/> = ירידת שורה, טקסט מתוך <w:t>. פסקאות ריקות נשמרות (רווח בין סעיפים).
// עוברים על התגיות לפי הסדר עם מחסנית, ולא עם regex של פסקה שלמה: פסקה ריקה
// עם מאפיינים (<w:p w:rsidR=".."/>) ופסקה בתוך פסקה (תיבת טקסט) לא מאבדות טקסט.
export function docxXmlToText(xml: string): string {
  const body = xml.match(/<w:body[\s>][\s\S]*<\/w:body>/)?.[0] ?? xml;
  const tokenRe = /<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>|<\/w:p>|<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:t(?:\s[^>]*)?\/>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>/g;
  const lines: string[] = [];
  const stack: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(body))) {
    const token = m[0];
    if (token === '</w:p>') {
      if (stack.length) lines.push(stack.pop()!.replace(/[ \t]+$/g, ''));
    } else if (/^<w:p[\s>/]/.test(token)) {
      if (token.endsWith('/>')) lines.push('');
      else stack.push('');
    } else if (stack.length) {
      const i = stack.length - 1;
      if (token === '<w:tab/>') stack[i] += '\t';
      else if (token.startsWith('<w:br') || token === '<w:cr/>') stack[i] += '\n';
      else if (!token.endsWith('/>')) stack[i] += decodeXmlEntities(token.replace(/^<w:t(?:\s[^>]*)?>/, '').replace(/<\/w:t>$/, ''));
    }
  }
  // פסקה שלא נסגרה (קובץ פגום) - לא מאבדים את הטקסט שלה
  while (stack.length) lines.push(stack.shift()!.replace(/[ \t]+$/g, ''));
  return normalizeExtractedText(lines.join('\n'));
}

// ניקוי משותף: סופי שורה אחידים, בלי יותר משורה ריקה אחת ברצף, בלי רווחים בקצוות
export function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
